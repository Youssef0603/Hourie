<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Equipment\MoveEquipmentToSite;
use App\Http\Controllers\Controller;
use App\Http\Resources\EquipmentTransferResource;
use App\Models\Equipment;
use App\Models\EquipmentFuelLog;
use App\Models\EquipmentTransfer;
use App\Models\Location;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Transfers between sites, recorded by the logistics side: a site asks for a
 * machine (often by phone), a machine is chosen and planned, it leaves, it
 * arrives. The machine only changes site once it is received.
 */
class EquipmentTransferRequestController extends Controller
{
    private const RELATIONS = ['category', 'equipment.category', 'fromProject', 'toProject', 'toLocation', 'requestedBy', 'createdBy'];

    public function index(Request $request): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in([...EquipmentTransfer::STATUSES, 'open'])],
            'equipment_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $transfers = EquipmentTransfer::query()
            ->with(self::RELATIONS)
            ->when(($filters['status'] ?? null) === 'open', fn ($query) => $query->whereIn('status', EquipmentTransfer::OPEN_STATUSES))
            ->when(isset($filters['status']) && $filters['status'] !== 'open', fn ($query) => $query->where('status', $filters['status']))
            ->when(isset($filters['equipment_id']), fn ($query) => $query->where('equipment_id', $filters['equipment_id']))
            ->when(isset($filters['project_id']), fn ($query) => $query->where(fn ($site) => $site
                ->where('from_project_id', $filters['project_id'])
                ->orWhere('to_project_id', $filters['project_id'])))
            ->when(filled($filters['search'] ?? null), function ($query) use ($filters): void {
                $search = trim((string) $filters['search']);
                $like = '%'.$search.'%';
                $number = (int) preg_replace('/\D/', '', $search);
                $query->where(fn ($match) => $match
                    ->where('requested_by_name', 'like', $like)
                    ->orWhereHas('requestedBy', fn ($employee) => $employee->where('name', 'like', $like))
                    ->orWhereHas('equipment', fn ($equipment) => $equipment->where('asset_code', 'like', $like)->orWhere('brand', 'like', $like))
                    ->when($number > 0, fn ($byId) => $byId->orWhere('id', $number)));
            })
            ->latest('id')
            ->paginate($filters['per_page'] ?? 15);

        return EquipmentTransferResource::collection($transfers);
    }

    public function show(EquipmentTransfer $transfer): EquipmentTransferResource
    {
        return new EquipmentTransferResource($transfer->load([...self::RELATIONS, 'events.actor']));
    }

    /** A site asks for a type of machine, for a date. */
    public function store(Request $request): JsonResponse
    {
        $this->ensureCanManage($request);
        $data = $request->validate([
            'requested_by_employee_id' => ['nullable', 'integer', Rule::exists('employees', 'id')->where('is_active', true)],
            'requested_by_name' => ['nullable', 'string', 'max:255', 'required_without:requested_by_employee_id'],
            'to_project_id' => ['required', 'integer', Rule::exists('projects', 'id')->where('is_active', true)],
            'to_location_id' => ['nullable', 'integer', Rule::exists('locations', 'id')->where('is_active', true)->where('project_id', $request->integer('to_project_id'))],
            'equipment_category_id' => ['required', 'integer', 'exists:equipment_categories,id'],
            'needed_on' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $transfer = DB::transaction(function () use ($data, $request): EquipmentTransfer {
            $transfer = EquipmentTransfer::query()->create([
                ...$data,
                'requested_by_name' => isset($data['requested_by_employee_id']) ? null : $data['requested_by_name'],
                'status' => EquipmentTransfer::REQUESTED,
                'created_by_user_id' => $request->user()->id,
            ]);
            $transfer->record('requested', $request->user()->id);

            return $transfer;
        });

        return $this->show($transfer)->response()->setStatusCode(201);
    }

    /** A machine is chosen for the request, with the day it should leave. */
    public function plan(Request $request, EquipmentTransfer $transfer): EquipmentTransferResource
    {
        $this->ensureCanManage($request);
        $this->ensureStatus($transfer, [EquipmentTransfer::REQUESTED, EquipmentTransfer::PLANNED]);
        $data = $request->validate([
            'equipment_id' => ['required', 'integer', Rule::exists('equipment', 'id')->where('is_active', true)],
            'planned_on' => ['nullable', 'date'],
        ]);

        DB::transaction(function () use ($data, $request, $transfer): void {
            $equipment = Equipment::query()->with(['category', 'currentProjectAssignment'])->lockForUpdate()->findOrFail($data['equipment_id']);
            $busy = EquipmentTransfer::query()
                ->where('equipment_id', $equipment->id)
                ->whereIn('status', EquipmentTransfer::OPEN_STATUSES)
                ->whereKeyNot($transfer->id)
                ->first();
            if ($busy !== null) {
                throw ValidationException::withMessages(['equipment_id' => ["Ce matériel est déjà prévu sur le transfert {$busy->reference()}."]]);
            }
            if ($equipment->breakdowns()->stopping()->exists()) {
                throw ValidationException::withMessages(['equipment_id' => ['Ce matériel est en panne et à l’arrêt.']]);
            }
            $fromProjectId = $equipment->currentProjectId();
            if ($fromProjectId !== null && $fromProjectId === $transfer->to_project_id) {
                throw ValidationException::withMessages(['equipment_id' => ['Ce matériel est déjà sur le chantier de destination.']]);
            }

            $transfer->update([
                'status' => EquipmentTransfer::PLANNED,
                'equipment_id' => $equipment->id,
                'equipment_category_id' => $equipment->equipment_category_id,
                'from_project_id' => $fromProjectId,
                'planned_on' => $data['planned_on'] ?? null,
            ]);
            $transfer->record('planned', $request->user()->id, ['equipment' => $equipment->asset_code, 'planned_on' => $data['planned_on'] ?? null]);
        });

        return $this->show($transfer->fresh());
    }

    /** The machine left the sending site (confirmed by phone or a WhatsApp photo). */
    public function depart(Request $request, EquipmentTransfer $transfer): EquipmentTransferResource
    {
        $this->ensureCanManage($request);
        $this->ensureStatus($transfer, [EquipmentTransfer::PLANNED]);
        $data = $request->validate([
            // Never before the request was made; a later date is fine.
            'departed_on' => ['required', 'date', 'after_or_equal:'.$transfer->created_at->format('Y-m-d')],
            'departure_reading' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);

        DB::transaction(function () use ($data, $request, $transfer): void {
            $transfer->update([
                'status' => EquipmentTransfer::IN_TRANSIT,
                'departed_on' => $data['departed_on'],
                'departure_reading' => $data['departure_reading'] ?? null,
                'departure_confirmed' => true,
            ]);
            $transfer->record('departed', $request->user()->id, array_filter(['note' => $data['note'] ?? null]) ?: null);
        });

        return $this->show($transfer->fresh());
    }

    /**
     * The machine arrived: only now does it change site. An arrival without a
     * recorded departure closes the transfer anyway, the departure marked as
     * not confirmed by the sending site.
     */
    public function receive(Request $request, EquipmentTransfer $transfer, MoveEquipmentToSite $move): EquipmentTransferResource
    {
        $this->ensureCanManage($request);
        $this->ensureStatus($transfer, [EquipmentTransfer::PLANNED, EquipmentTransfer::IN_TRANSIT]);
        $data = $request->validate([
            // Never before the machine left (or, with no departure recorded, before the request); a later date is fine.
            'arrived_on' => ['required', 'date', 'after_or_equal:'.($transfer->departed_on ?? $transfer->created_at)->format('Y-m-d')],
            'arrival_reading' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'arrival_condition' => ['required', Rule::in(['ok', 'damaged'])],
            'note' => ['nullable', 'string', 'max:1000', 'required_if:arrival_condition,damaged'],
        ]);
        if ($transfer->to_project_id === null || $transfer->equipment === null) {
            throw ValidationException::withMessages(['transfer' => ['Le chantier de destination ou le matériel n’existe plus.']]);
        }

        DB::transaction(function () use ($data, $move, $request, $transfer): void {
            if ($transfer->status === EquipmentTransfer::PLANNED) {
                $transfer->update(['departed_on' => $data['arrived_on'], 'departure_confirmed' => false]);
                $transfer->record('departed', $request->user()->id, ['automatic' => true]);
            }
            $transfer->update([
                'status' => EquipmentTransfer::RECEIVED,
                'arrived_on' => $data['arrived_on'],
                'arrival_reading' => $data['arrival_reading'] ?? null,
                'arrival_condition' => $data['arrival_condition'],
            ]);
            $toLocationId = $transfer->to_location_id !== null && Location::query()->whereKey($transfer->to_location_id)->where('is_active', true)->exists()
                ? $transfer->to_location_id
                : null;
            $move->handle($transfer->equipment, $transfer->to_project_id, $toLocationId, $request->user()->id, [
                'transfer_id' => $transfer->id,
                'transfer_reference' => $transfer->reference(),
            ]);
            $transfer->record('received', $request->user()->id, array_filter([
                'condition' => $data['arrival_condition'],
                'note' => $data['note'] ?? null,
            ]));
        });

        return $this->show($transfer->fresh());
    }

    /** Refused (no machine can go) or cancelled (no longer needed), before it leaves. */
    public function close(Request $request, EquipmentTransfer $transfer): EquipmentTransferResource
    {
        $this->ensureCanManage($request);
        $this->ensureStatus($transfer, [EquipmentTransfer::REQUESTED, EquipmentTransfer::PLANNED]);
        $data = $request->validate([
            'status' => ['required', Rule::in([EquipmentTransfer::REFUSED, EquipmentTransfer::CANCELLED])],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        DB::transaction(function () use ($data, $request, $transfer): void {
            $transfer->update(['status' => $data['status'], 'closing_note' => $data['reason']]);
            $transfer->record($data['status'], $request->user()->id, ['reason' => $data['reason']]);
        });

        return $this->show($transfer->fresh());
    }

    /**
     * Where the machines of a type are now: site, use, last fill-up and any
     * transfer already planned, so the logistics side calls the right site.
     */
    public function availability(Request $request): JsonResponse
    {
        $data = $request->validate([
            'equipment_category_id' => ['required', 'integer', 'exists:equipment_categories,id'],
            'transfer_id' => ['nullable', 'integer'],
        ]);

        $equipment = Equipment::query()
            ->where('is_active', true)
            ->where('equipment_category_id', $data['equipment_category_id'])
            ->withExists(['breakdowns as is_broken_down' => fn ($query) => $query->stopping()])
            ->with(['currentProjectAssignment.project:id,name', 'currentLocation:id,name'])
            ->orderBy('asset_code')
            ->get();
        $lastFuel = EquipmentFuelLog::query()
            ->whereIn('equipment_id', $equipment->pluck('id'))
            ->groupBy('equipment_id')
            ->selectRaw('equipment_id, max(filled_on) as last_filled_on')
            ->pluck('last_filled_on', 'equipment_id');
        $openTransfers = EquipmentTransfer::query()
            ->whereIn('equipment_id', $equipment->pluck('id'))
            ->whereIn('status', EquipmentTransfer::OPEN_STATUSES)
            ->when(isset($data['transfer_id']), fn ($query) => $query->whereKeyNot($data['transfer_id']))
            ->get()
            ->keyBy('equipment_id');

        return response()->json(['data' => $equipment->map(fn (Equipment $item): array => [
            'id' => $item->id,
            'asset_code' => $item->asset_code,
            'brand' => $item->brand,
            'model' => $item->model,
            'condition' => $item->condition instanceof \BackedEnum ? $item->condition->value : $item->condition,
            'usage_status' => $item->usage_status,
            'is_broken_down' => (bool) $item->is_broken_down,
            'project' => $item->currentProjectAssignment?->project === null ? null : [
                'id' => $item->currentProjectAssignment->project->id,
                'name' => $item->currentProjectAssignment->project->name,
            ],
            'location' => $item->currentLocation?->name,
            'last_filled_on' => isset($lastFuel[$item->id]) ? substr((string) $lastFuel[$item->id], 0, 10) : null,
            'open_transfer' => isset($openTransfers[$item->id]) ? [
                'id' => $openTransfers[$item->id]->id,
                'reference' => $openTransfers[$item->id]->reference(),
                'status' => $openTransfers[$item->id]->status,
            ] : null,
        ])->values()]);
    }

    private function ensureCanManage(Request $request): void
    {
        abort_unless($request->user()->role->canTransferEquipment(), 403);
    }

    /** @param  list<string>  $allowed */
    private function ensureStatus(EquipmentTransfer $transfer, array $allowed): void
    {
        if (! in_array($transfer->status, $allowed, true)) {
            throw ValidationException::withMessages(['transfer' => ['Ce transfert n’en est plus à cette étape.']]);
        }
    }
}
