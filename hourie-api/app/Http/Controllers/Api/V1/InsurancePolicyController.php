<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Insurance\SendInsuranceExpiryReminders;
use App\Http\Controllers\Controller;
use App\Http\Requests\Insurance\StoreInsurancePolicyDocumentsRequest;
use App\Http\Requests\Insurance\StoreInsurancePolicyRequest;
use App\Http\Requests\Insurance\UpdateInsurancePolicyRequest;
use App\Http\Resources\InsurancePolicyResource;
use App\Models\Equipment;
use App\Models\InsurancePolicy;
use App\Models\InsurancePolicyDocument;
use App\Support\UploadedFileStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InsurancePolicyController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = InsurancePolicy::query();
        if ($request->filled('project_id')) {
            $query->where('project_id', $request->integer('project_id'));
        }
        if ($request->filled('search')) {
            $term = '%'.$request->string('search')->toString().'%';
            $query->where(fn ($builder) => $builder
                ->where('policy_number', 'like', $term)
                ->orWhere('source', 'like', $term)
                ->orWhere('insured_situation', 'like', $term)
                ->orWhereHas('project', fn ($project) => $project->where('name', 'like', $term))
                ->orWhereHas('employees', fn ($employees) => $employees->where('name', 'like', $term))
                ->orWhereHas('equipment', fn ($equipment) => $equipment
                    ->where('asset_code', 'like', $term)
                    ->orWhere('brand', 'like', $term)
                    ->orWhere('model', 'like', $term)));
        }
        if ($request->filled('status')) {
            $today = now()->startOfDay();
            $status = $request->string('status')->toString();
            if ($status === 'closed') {
                $query->whereNotNull('cancelled_on');
            } else {
                $query->whereNull('cancelled_on')
                    ->when($status === 'expired', fn ($builder) => $builder->whereDate('ends_on', '<', $today))
                    ->when($status === 'soon', fn ($builder) => $builder->whereBetween('ends_on', [$today, $today->copy()->addDays(30)]))
                    ->when($status === 'active', fn ($builder) => $builder->where(fn ($active) => $active->whereNull('ends_on')->orWhereDate('ends_on', '>', $today->copy()->addDays(30))));
            }
        }

        $categoryCounts = (clone $query)
            ->select('insurance_type')
            ->selectRaw('COUNT(*) as aggregate')
            ->groupBy('insurance_type')
            ->pluck('aggregate', 'insurance_type');
        if ($request->filled('insurance_type')) {
            $query->where('insurance_type', $request->string('insurance_type')->toString());
        }

        $query
            ->with(['project:id,name', 'location:id,project_id,name'])
            ->withCount(['employees', 'equipment'])
            ->latest('ends_on')
            ->latest('id');

        $perPage = max(1, min(100, $request->integer('per_page', 10)));

        return InsurancePolicyResource::collection($query->paginate($perPage))
            ->additional(['category_counts' => $categoryCounts]);
    }

    public function equipmentOptions(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role->canManageSites(), 403);

        $equipment = Equipment::query()
            ->where('is_active', true)
            ->with('category:id,code,name')
            ->get(['id', 'equipment_category_id', 'asset_code', 'brand', 'model', 'serial_number'])
            ->filter(fn (Equipment $item) => in_array($item->category?->code, ['car', 'truck_dumper', 'equipment'], true))
            ->map(fn (Equipment $item) => [
                'id' => $item->id,
                'asset_code' => $item->asset_code,
                'name' => trim(implode(' ', array_filter([$item->brand, $item->model]))) ?: $item->asset_code,
                'category_name' => $item->category?->name,
                'serial_number' => $item->serial_number,
            ])
            ->filter(fn (array $item) => filled($item['serial_number']))
            ->sortBy(['category_name', 'name', 'asset_code'])
            ->values();

        return response()->json(['data' => $equipment]);
    }

    public function store(StoreInsurancePolicyRequest $request): JsonResponse
    {
        $policy = $this->save(new InsurancePolicy, $request->validated(), $request->user()->id);

        return (new InsurancePolicyResource($policy))->response()->setStatusCode(201);
    }

    public function show(InsurancePolicy $insurancePolicy): InsurancePolicyResource
    {
        return new InsurancePolicyResource($insurancePolicy->load(['project:id,name', 'location:id,project_id,name', 'employees:id,name,birth_date', 'equipment:id,asset_code,brand,model', 'documents', 'changes.actor:id,name']));
    }

    public function update(UpdateInsurancePolicyRequest $request, InsurancePolicy $insurancePolicy): InsurancePolicyResource
    {
        $policy = $this->save($insurancePolicy, $request->validated(), $request->user()->id);

        return new InsurancePolicyResource($policy);
    }

    /** The policy was cancelled before its end: it stops being followed but keeps its history. */
    public function cancel(Request $request, InsurancePolicy $insurancePolicy): InsurancePolicyResource
    {
        abort_unless($request->user()?->role->canManageSites(), 403);
        if ($insurancePolicy->cancelled_on !== null) {
            throw ValidationException::withMessages(['cancelled_on' => [__('validation.policy_already_cancelled')]]);
        }
        $data = $request->validate([
            'cancelled_on' => ['required', 'date'],
            'closing_note' => ['nullable', 'string', 'max:500'],
        ]);

        DB::transaction(function () use ($request, $insurancePolicy, $data): void {
            $insurancePolicy->update(['cancelled_on' => $data['cancelled_on'], 'closing_note' => $data['closing_note'] ?? null]);
            $insurancePolicy->changes()->create([
                'actor_user_id' => $request->user()->id,
                'action' => 'cancelled',
                'new_values' => ['cancelled_on' => $data['cancelled_on'], 'closing_note' => $data['closing_note'] ?? null],
                'occurred_at' => now(),
            ]);
        });

        return new InsurancePolicyResource($this->detailed($insurancePolicy->fresh()));
    }

    /** Undo a cancellation recorded by mistake. */
    public function reopen(Request $request, InsurancePolicy $insurancePolicy): InsurancePolicyResource
    {
        abort_unless($request->user()?->role->canManageSites(), 403);
        abort_if($insurancePolicy->cancelled_on === null, 422);

        DB::transaction(function () use ($request, $insurancePolicy): void {
            $previous = ['cancelled_on' => $insurancePolicy->cancelled_on?->format('Y-m-d'), 'closing_note' => $insurancePolicy->closing_note];
            $insurancePolicy->update(['cancelled_on' => null, 'closing_note' => null]);
            $insurancePolicy->changes()->create([
                'actor_user_id' => $request->user()->id,
                'action' => 'reopened',
                'previous_values' => $previous,
                'new_values' => ['cancelled_on' => null],
                'occurred_at' => now(),
            ]);
        });

        return new InsurancePolicyResource($this->detailed($insurancePolicy->fresh()));
    }

    private function detailed(InsurancePolicy $policy): InsurancePolicy
    {
        return $policy->load(['project:id,name', 'location:id,project_id,name', 'employees:id,name,birth_date', 'equipment:id,asset_code,brand,model', 'documents', 'changes.actor:id,name']);
    }

    public function sendExpiryReminder(Request $request, InsurancePolicy $insurancePolicy, SendInsuranceExpiryReminders $reminders): JsonResponse
    {
        abort_unless($request->user()?->role->canManageSites(), 403);

        return response()->json([
            'data' => [
                'queued' => $reminders->sendForPolicy($insurancePolicy, withinThirtyDays: true),
            ],
        ]);
    }

    public function destroy(Request $request, InsurancePolicy $insurancePolicy): Response
    {
        abort_unless($request->user()->role->canManageSites(), 403);

        $documents = $insurancePolicy->documents()
            ->get(['disk', 'path']);

        DB::transaction(function () use ($insurancePolicy): void {
            // Reminder history uses a restrictive foreign key so that it cannot
            // become orphaned accidentally. An explicit policy deletion owns and
            // removes those reminders before deleting the policy itself.
            $insurancePolicy->reminders()->delete();
            $insurancePolicy->delete();
        });

        $documents
            ->groupBy('disk')
            ->each(fn ($items, $disk) => Storage::disk($disk)->delete($items->pluck('path')->all()));

        return response()->noContent();
    }

    public function storeDocuments(StoreInsurancePolicyDocumentsRequest $request, InsurancePolicy $insurancePolicy): JsonResponse
    {
        $disk = (string) config('filesystems.equipment_documents_disk');
        $documents = collect($request->file('documents', []))->map(function ($file) use ($insurancePolicy, $request, $disk): InsurancePolicyDocument {
            $path = UploadedFileStorage::store($file, "insurance/{$insurancePolicy->id}/documents", $disk);

            $document = $insurancePolicy->documents()->create([
                'uploaded_by_user_id' => $request->user()->id,
                'disk' => $disk,
                'path' => $path,
                'original_name' => $file->getClientOriginalName(),
                'mime_type' => $file->getMimeType() ?? 'application/pdf',
                'size_bytes' => $file->getSize(),
            ]);

            $insurancePolicy->changes()->create([
                'actor_user_id' => $request->user()->id,
                'action' => 'document_added',
                'new_values' => ['document_id' => $document->id, 'name' => $document->original_name],
                'occurred_at' => now(),
            ]);

            return $document;
        });

        return response()->json(['data' => $documents->map(fn (InsurancePolicyDocument $document) => $this->documentData($insurancePolicy, $document))], 201);
    }

    public function showDocument(Request $request, InsurancePolicy $insurancePolicy, InsurancePolicyDocument $document): StreamedResponse
    {
        abort_unless($document->insurance_policy_id === $insurancePolicy->id, 404);

        return Storage::disk($document->disk)->response($document->path, $document->original_name, [
            'Content-Type' => $document->mime_type,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], 'inline');
    }

    public function destroyDocument(Request $request, InsurancePolicy $insurancePolicy, InsurancePolicyDocument $document): Response
    {
        abort_unless($request->user()?->role->canManageSites(), 403);
        abort_unless($document->insurance_policy_id === $insurancePolicy->id, 404);

        $insurancePolicy->changes()->create([
            'actor_user_id' => $request->user()->id,
            'action' => 'document_deleted',
            'previous_values' => ['document_id' => $document->id, 'name' => $document->original_name],
            'new_values' => [],
            'occurred_at' => now(),
        ]);
        Storage::disk($document->disk)->delete($document->path);
        $document->delete();

        return response()->noContent();
    }

    /** @param array<string, mixed> $data */
    private function save(InsurancePolicy $policy, array $data, int $actorUserId): InsurancePolicy
    {
        return DB::transaction(function () use ($policy, $data, $actorUserId): InsurancePolicy {
            $isCreating = ! $policy->exists;
            $previousValues = $isCreating ? null : $this->auditValues($policy);
            $employeeIds = $data['employee_ids'] ?? null;
            $equipmentIds = $data['equipment_ids'] ?? null;
            unset($data['employee_ids'], $data['equipment_ids']);

            if (($data['insurance_type'] ?? $policy->insurance_type) !== 'trc_rc') {
                $data['project_id'] = null;
                $data['location_id'] = null;
            }

            // A policy total is never typed manually: it is the sum shown on the insurer document.
            $financialFields = ['net_premium', 'accessories_amount', 'tax_amount'];
            $financialValues = [];
            foreach ($financialFields as $field) {
                $financialValues[$field] = array_key_exists($field, $data)
                    ? (float) ($data[$field] ?? 0)
                    : (float) ($policy->{$field} ?? 0);
                if (! $policy->exists || array_key_exists($field, $data)) {
                    $data[$field] = $financialValues[$field];
                }
            }
            $data['total_amount'] = array_sum($financialValues);
            if ($isCreating) {
                $data['created_by_user_id'] = $actorUserId;
            }
            $policy->fill($data)->save();
            if ($employeeIds !== null) {
                $policy->employees()->sync($employeeIds);
            }
            if ($equipmentIds !== null) {
                $policy->equipment()->sync($equipmentIds);
            }

            $policy->changes()->create([
                'actor_user_id' => $actorUserId,
                'action' => $isCreating ? 'created' : 'updated',
                'previous_values' => $previousValues,
                'new_values' => $this->auditValues($policy),
                'occurred_at' => now(),
            ]);

            return $policy->fresh()->load(['project:id,name', 'location:id,project_id,name', 'employees:id,name,birth_date', 'equipment:id,asset_code,brand,model', 'documents', 'changes.actor:id,name']);
        });
    }

    private function documentData(InsurancePolicy $policy, InsurancePolicyDocument $document): array
    {
        return ['id' => $document->id, 'original_name' => $document->original_name, 'mime_type' => $document->mime_type, 'size_bytes' => $document->size_bytes, 'url' => "/api/v1/insurance-policies/{$policy->id}/documents/{$document->id}/file"];
    }

    /** @return array<string, mixed> */
    private function auditValues(InsurancePolicy $policy): array
    {
        return [
            ...$policy->only([
                'insurance_type', 'policy_number', 'starts_on', 'ends_on', 'net_premium',
                'accessories_amount', 'tax_amount', 'total_amount', 'insured_situation',
                'project_id', 'location_id', 'source', 'notes',
            ]),
            'employee_ids' => $policy->employees()->orderBy('employees.id')->pluck('employees.id')->all(),
            'equipment_ids' => $policy->equipment()->orderBy('equipment.id')->pluck('equipment.id')->all(),
        ];
    }
}
