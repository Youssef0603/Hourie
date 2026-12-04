<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Equipment\SyncBreakdownCondition;
use App\Enums\EquipmentChangeSource;
use App\Enums\EquipmentChangeType;
use App\Http\Controllers\Controller;
use App\Http\Resources\EquipmentBreakdownResource;
use App\Models\Equipment;
use App\Models\EquipmentBreakdown;
use App\Models\EquipmentBreakdownPhoto;
use App\Models\EquipmentCategory;
use App\Models\EquipmentChange;
use App\Support\UploadedFileStorage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Breakdowns: anyone who can maintain a machine reports one (a Chef de
 * chantier only on his sites); the workshop takes it and closes it.
 */
class EquipmentBreakdownController extends Controller
{
    private const RELATIONS = ['equipment.category', 'project', 'reportedBy', 'takenBy', 'repairedBy', 'repairer', 'photos'];

    private const PHOTO_RULES = [
        'photos' => ['nullable', 'array', 'max:5'],
        'photos.*' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
    ];

    public function index(Request $request): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in(['open', EquipmentBreakdown::REPORTED, EquipmentBreakdown::IN_PROGRESS, EquipmentBreakdown::REPAIRED])],
            'equipment_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $sites = $request->user()->projectScope();

        $breakdowns = EquipmentBreakdown::query()
            ->with(self::RELATIONS)
            // A Chef de chantier follows the machines that are on his sites now.
            ->when($sites !== null, fn (Builder $query) => $query->whereHas('equipment.currentProjectAssignment', fn (Builder $assignment) => $assignment->whereIn('project_id', $sites)))
            ->when(($filters['status'] ?? null) === 'open', fn (Builder $query) => $query->whereIn('status', EquipmentBreakdown::OPEN_STATUSES))
            ->when(isset($filters['status']) && $filters['status'] !== 'open', fn (Builder $query) => $query->where('status', $filters['status']))
            ->when(isset($filters['equipment_id']), fn (Builder $query) => $query->where('equipment_id', $filters['equipment_id']))
            ->when(isset($filters['project_id']), fn (Builder $query) => $query->where('project_id', $filters['project_id']))
            ->when(filled($filters['search'] ?? null), function (Builder $query) use ($filters): void {
                $like = '%'.trim((string) $filters['search']).'%';
                $query->where(fn (Builder $match) => $match
                    ->where('description', 'like', $like)
                    ->orWhereHas('equipment', fn (Builder $equipment) => $equipment->where('asset_code', 'like', $like)->orWhere('brand', 'like', $like)));
            })
            // Open ones first, the oldest waiting on top; then the latest repairs.
            ->orderByRaw('case when status = ? then 1 else 0 end', [EquipmentBreakdown::REPAIRED])
            ->orderByRaw('case when status = ? then null else reported_on end', [EquipmentBreakdown::REPAIRED])
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 15);

        return EquipmentBreakdownResource::collection($breakdowns);
    }

    /** The machines this account can report a breakdown on. */
    public function equipmentOptions(Request $request): JsonResponse
    {
        $sites = $request->user()->projectScope();
        $equipment = Equipment::query()
            ->where('is_active', true)
            ->when($sites !== null, fn (Builder $query) => $query->whereHas('currentProjectAssignment', fn (Builder $assignment) => $assignment->whereIn('project_id', $sites)))
            ->with('currentProjectAssignment.project:id,name')
            ->orderBy('asset_code')
            ->get(['id', 'asset_code', 'brand', 'model']);

        return response()->json(['data' => $equipment->map(fn (Equipment $item): array => [
            'id' => $item->id,
            'label' => implode(' · ', array_filter([$item->asset_code, trim($item->brand.' '.$item->model), $item->currentProjectAssignment?->project?->name])),
        ])]);
    }

    public function show(EquipmentBreakdown $breakdown): EquipmentBreakdownResource
    {
        Gate::authorize('view', $breakdown->equipment);

        return new EquipmentBreakdownResource($breakdown->load(self::RELATIONS));
    }

    public function store(Request $request, Equipment $equipment): JsonResponse
    {
        Gate::authorize('maintain', $equipment);
        $data = $request->validate([
            'description' => ['required', 'string', 'max:2000'],
            'is_stopped' => ['required', 'boolean'],
            'reported_on' => ['required', 'date', 'before_or_equal:today'],
            'reported_by_name' => ['nullable', 'string', 'max:255'],
            ...self::PHOTO_RULES,
        ]);

        $breakdown = DB::transaction(function () use ($data, $equipment, $request): EquipmentBreakdown {
            $breakdown = EquipmentBreakdown::query()->create([
                ...collect($data)->except('photos')->all(),
                'equipment_id' => $equipment->id,
                'project_id' => $equipment->currentProjectId(),
                'reported_by_user_id' => $request->user()->id,
                'status' => EquipmentBreakdown::REPORTED,
            ]);
            $this->storePhotos($request, $breakdown, 'report');
            app(SyncBreakdownCondition::class)->reported($breakdown, $request->user()->id);

            return $breakdown;
        });

        return $this->show($breakdown->fresh())->response()->setStatusCode(201);
    }

    /** The workshop says it is on it, with the day it expects to finish. */
    public function take(Request $request, EquipmentBreakdown $breakdown): EquipmentBreakdownResource
    {
        $this->ensureCanRepair($request, $breakdown);
        $data = $request->validate([
            'expected_on' => ['nullable', 'date', 'after_or_equal:'.$breakdown->reported_on->format('Y-m-d')],
        ]);
        $breakdown->update([
            'status' => EquipmentBreakdown::IN_PROGRESS,
            'taken_by_user_id' => $request->user()->id,
            'taken_on' => today(),
            'expected_on' => $data['expected_on'] ?? null,
        ]);

        return $this->show($breakdown->fresh());
    }

    /** Closes the breakdown and writes the repair in the machine's maintenance. */
    public function repair(Request $request, EquipmentBreakdown $breakdown): EquipmentBreakdownResource
    {
        $this->ensureCanRepair($request, $breakdown);
        $data = $request->validate([
            'repaired_on' => ['required', 'date', 'after_or_equal:'.$breakdown->reported_on->format('Y-m-d'), 'before_or_equal:today'],
            'repair_description' => ['required', 'string', 'max:2000'],
            'repairer_employee_id' => ['nullable', 'integer', Rule::exists('employees', 'id')->where('is_active', true)],
            'repairer_name' => ['nullable', 'string', 'max:255', 'required_without:repairer_employee_id'],
            'intervention_type' => ['required', Rule::exists('catalog_options', 'code')->where('group', 'maintenance_type')->where('is_active', true)],
            'cost' => ['nullable', 'numeric', 'min:0', 'max:999999999999'],
            'meter_reading' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            ...self::PHOTO_RULES,
        ]);

        DB::transaction(function () use ($breakdown, $data, $request): void {
            $equipment = $breakdown->equipment->loadMissing('category');
            $meterUnit = EquipmentCategory::maintenanceMeterUnit($equipment->category?->code);
            $maintenance = $equipment->maintenances()->make([
                'created_by_user_id' => $request->user()->id,
                'technician_employee_id' => $data['repairer_employee_id'] ?? null,
                'technician_name' => isset($data['repairer_employee_id']) ? null : $data['repairer_name'],
                'maintenance_date' => $data['repaired_on'],
                'intervention_type' => $data['intervention_type'],
                'engine_hours' => $meterUnit === null ? null : ($data['meter_reading'] ?? null),
                'meter_unit' => $meterUnit,
                'cost' => $data['cost'] ?? null,
                'cost_currency' => isset($data['cost']) ? 'XOF' : null,
                'observations' => "Panne {$breakdown->reference()} : {$breakdown->description}\nRéparation : {$data['repair_description']}",
            ]);
            $maintenance->forceFill(['from_breakdown' => true])->save();
            EquipmentChange::query()->create([
                'equipment_id' => $equipment->id,
                'actor_user_id' => $request->user()->id,
                'change_type' => EquipmentChangeType::MaintenanceRecorded,
                'source' => EquipmentChangeSource::Maintenance,
                'new_values' => $maintenance->toArray(),
                'occurred_at' => now(),
            ]);
            $breakdown->update([
                'status' => EquipmentBreakdown::REPAIRED,
                'repaired_on' => $data['repaired_on'],
                'repaired_by_user_id' => $request->user()->id,
                'repairer_employee_id' => $data['repairer_employee_id'] ?? null,
                'repairer_name' => isset($data['repairer_employee_id']) ? null : $data['repairer_name'],
                'repair_description' => $data['repair_description'],
                'cost' => $data['cost'] ?? null,
                'maintenance_id' => $maintenance->id,
            ]);
            $this->storePhotos($request, $breakdown, 'repair');
            app(SyncBreakdownCondition::class)->repaired($breakdown, $request->user()->id);
        });

        return $this->show($breakdown->fresh());
    }

    public function showPhoto(EquipmentBreakdown $breakdown, EquipmentBreakdownPhoto $photo): StreamedResponse
    {
        Gate::authorize('view', $breakdown->equipment);
        abort_unless($photo->equipment_breakdown_id === $breakdown->id, 404);

        return Storage::disk($photo->disk)->response($photo->path, $photo->original_name, [
            'Content-Type' => $photo->mime_type,
            'Cache-Control' => 'private, max-age=3600',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function storePhotos(Request $request, EquipmentBreakdown $breakdown, string $stage): void
    {
        $disk = (string) config('filesystems.equipment_images_disk');

        foreach ($request->file('photos', []) as $file) {
            $breakdown->photos()->create([
                'uploaded_by_user_id' => $request->user()->id,
                'stage' => $stage,
                'disk' => $disk,
                'path' => UploadedFileStorage::store($file, "breakdowns/{$breakdown->id}", $disk),
                'original_name' => $file->getClientOriginalName(),
                'mime_type' => $file->getMimeType() ?? 'application/octet-stream',
                'size_bytes' => $file->getSize(),
            ]);
        }
    }

    private function ensureCanRepair(Request $request, EquipmentBreakdown $breakdown): void
    {
        $role = $request->user()->role;
        abort_unless($role->canManageMaintenance() && ! $role->isSiteScoped(), 403);

        if ($breakdown->status === EquipmentBreakdown::REPAIRED) {
            throw ValidationException::withMessages(['breakdown' => ['Cette panne est déjà réparée.']]);
        }
    }
}
