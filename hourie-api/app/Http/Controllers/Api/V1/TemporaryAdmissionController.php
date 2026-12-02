<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\TemporaryAdmissions\StoreTemporaryAdmissionRequest;
use App\Http\Requests\TemporaryAdmissions\UpdateTemporaryAdmissionRequest;
use App\Http\Resources\TemporaryAdmissionResource;
use App\Models\Equipment;
use App\Models\TemporaryAdmission;
use App\Models\TemporaryAdmissionDocument;
use App\Support\UploadedFileStorage;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TemporaryAdmissionController extends Controller
{
    public function equipmentOptions(Request $request): JsonResponse
    {
        abort_unless($request->user()?->can('viewAny', Equipment::class), 403);

        $equipment = Equipment::query()
            ->where('is_active', true)
            ->orderBy('brand')
            ->orderBy('model')
            ->orderBy('asset_code')
            ->get(['id', 'asset_code', 'brand', 'model', 'serial_number'])
            ->map(fn (Equipment $item) => [
                'id' => $item->id,
                'asset_code' => $item->asset_code,
                'name' => trim(implode(' ', array_filter([$item->brand, $item->model]))) ?: $item->asset_code,
                'serial_number' => $item->serial_number,
            ]);

        return response()->json(['data' => $equipment]);
    }

    public function index(Request $request)
    {
        $perPage = max(1, min(100, $request->integer('per_page', 10)));

        $admissions = TemporaryAdmission::query()
            ->withCount('documents')
            ->with(['documents' => fn ($query) => $query
                ->where('document_type', 'admission')
                ->select(['id', 'temporary_admission_id', 'document_type', 'document_date', 'validity_months'])])
            ->when($request->filled('search'), function ($query) use ($request) {
                $search = '%'.$request->string('search')->toString().'%';
                $query->where(fn ($searchQuery) => $searchQuery
                    ->where('customs_reference', 'like', $search)
                    ->orWhere('supplier_name', 'like', $search));
            })
            ->latest('entered_on')
            ->latest('id')
            ->paginate($perPage);

        $admissions->getCollection()->each(function (TemporaryAdmission $admission): void {
            $admission->setAttribute('calculated_expires_on', $admission->expiresOn()?->toDateString());
            $admission->unsetRelation('documents');
        });

        return TemporaryAdmissionResource::collection($admissions);
    }

    public function store(StoreTemporaryAdmissionRequest $request)
    {
        $item = DB::transaction(function () use ($request) {
            $item = TemporaryAdmission::query()->create([...$request->safe()->except('equipment_ids'), 'validity_months' => 12, 'created_by_user_id' => $request->user()->id]);
            $item->equipment()->sync($request->validated('equipment_ids'));
            $item->changes()->create([
                'actor_user_id' => $request->user()->id,
                'action' => 'created',
                'new_values' => $this->auditValues($item, $request->validated('equipment_ids')),
                'occurred_at' => now(),
            ]);

            return $item;
        });

        return (new TemporaryAdmissionResource($item->load(['equipment', 'documents', 'changes.actor:id,name'])))->response()->setStatusCode(201);
    }

    public function show(TemporaryAdmission $temporaryAdmission)
    {
        return new TemporaryAdmissionResource($temporaryAdmission->load(['equipment', 'documents', 'changes.actor:id,name']));
    }

    public function update(UpdateTemporaryAdmissionRequest $request, TemporaryAdmission $temporaryAdmission)
    {
        DB::transaction(function () use ($request, $temporaryAdmission) {
            $previousValues = $this->auditValues($temporaryAdmission, $temporaryAdmission->equipment()->pluck('equipment.id')->all());
            $temporaryAdmission->update([...$request->safe()->except('equipment_ids'), 'validity_months' => 12]);
            $temporaryAdmission->equipment()->sync($request->validated('equipment_ids'));
            $temporaryAdmission->changes()->create([
                'actor_user_id' => $request->user()->id,
                'action' => 'updated',
                'previous_values' => $previousValues,
                'new_values' => $this->auditValues($temporaryAdmission, $request->validated('equipment_ids')),
                'occurred_at' => now(),
            ]);
        });

        return new TemporaryAdmissionResource($temporaryAdmission->fresh()->load(['equipment', 'documents', 'changes.actor:id,name']));
    }

    public function return(Request $request, TemporaryAdmission $temporaryAdmission)
    {
        abort_unless($request->user()?->role->canManageTemporaryAdmissions(), 403);
        $returnedOnRules = ['required', 'date'];
        if ($temporaryAdmission->entered_on !== null) {
            $returnedOnRules[] = 'after_or_equal:'.$temporaryAdmission->entered_on->format('Y-m-d');
        }
        $request->validate(['returned_on' => $returnedOnRules, 'closure_reason' => ['nullable', 'string', 'max:500']]);
        $temporaryAdmission->update(['status' => 'returned', 'returned_on' => $request->input('returned_on'), 'closure_reason' => $request->input('closure_reason')]);
        $temporaryAdmission->changes()->create(['actor_user_id' => $request->user()->id, 'action' => 'returned', 'new_values' => ['returned_on' => $request->input('returned_on'), 'closure_reason' => $request->input('closure_reason')], 'occurred_at' => now()]);

        return new TemporaryAdmissionResource($temporaryAdmission->fresh()->load(['equipment', 'documents', 'changes.actor:id,name']));
    }

    public function clearCustoms(Request $request, TemporaryAdmission $temporaryAdmission)
    {
        abort_unless($request->user()?->role->canManageTemporaryAdmissions(), 403);
        if (in_array($temporaryAdmission->status, ['returned', 'cleared'], true)) {
            throw ValidationException::withMessages(['cleared_on' => [__('validation.admission_already_cleared')]]);
        }
        $clearedOnRules = ['required', 'date'];
        if ($temporaryAdmission->entered_on !== null) {
            $clearedOnRules[] = 'after_or_equal:'.$temporaryAdmission->entered_on->format('Y-m-d');
        }
        $request->validate([
            'cleared_on' => $clearedOnRules,
            'clearance_reference' => ['nullable', 'string', 'max:255'],
            'customs_duty_amount' => ['required', 'numeric', 'min:0', 'max:9999999999999'],
        ]);
        $temporaryAdmission->update([
            'status' => 'cleared',
            'cleared_on' => $request->input('cleared_on'),
            'clearance_reference' => $request->input('clearance_reference'),
            'customs_duty_amount' => $request->input('customs_duty_amount'),
        ]);
        $temporaryAdmission->changes()->create(['actor_user_id' => $request->user()->id, 'action' => 'customs_cleared', 'new_values' => ['cleared_on' => $request->input('cleared_on'), 'clearance_reference' => $request->input('clearance_reference'), 'customs_duty_amount' => $request->input('customs_duty_amount')], 'occurred_at' => now()]);

        return new TemporaryAdmissionResource($temporaryAdmission->fresh()->load(['equipment', 'documents', 'changes.actor:id,name']));
    }

    public function storeDocument(Request $request, TemporaryAdmission $temporaryAdmission)
    {
        abort_unless($request->user()?->role->canManageTemporaryAdmissions(), 403);
        $validated = $request->validate(['document' => ['required', 'file', 'mimes:pdf', 'extensions:pdf', 'max:10240'], 'document_type' => ['required', Rule::in(TemporaryAdmissionDocument::TYPES)], 'document_date' => ['nullable', 'date', 'required_if:document_type,initial,admission'], 'validity_months' => ['nullable', 'integer', 'min:1', 'max:120', 'required_if:document_type,admission']]);
        if ($validated['document_type'] === 'admission' && in_array($temporaryAdmission->status, ['returned', 'cleared'], true)) {
            throw ValidationException::withMessages(['document' => [__('validation.admission_closed_no_document')]]);
        }
        if (($validated['document_type'] ?? null) === 'admission' && $temporaryAdmission->entered_on !== null && CarbonImmutable::parse($validated['document_date'])->isBefore($temporaryAdmission->entered_on)) {
            throw ValidationException::withMessages(['document_date' => [__('validation.admission_document_before_entry')]]);
        }
        $file = $request->file('document');
        $disk = (string) config('filesystems.equipment_documents_disk');
        $path = UploadedFileStorage::store($file, "temporary-admissions/{$temporaryAdmission->id}", $disk);
        $document = $temporaryAdmission->documents()->create(['uploaded_by_user_id' => $request->user()->id, 'document_type' => $validated['document_type'], 'document_date' => $validated['document_date'] ?? null, 'validity_months' => $validated['validity_months'] ?? null, 'disk' => $disk, 'path' => $path, 'original_name' => $file->getClientOriginalName(), 'mime_type' => $file->getMimeType() ?? 'application/pdf', 'size_bytes' => $file->getSize()]);
        $temporaryAdmission->changes()->create(['actor_user_id' => $request->user()->id, 'action' => 'document_added', 'new_values' => ['document_id' => $document->id, 'document_type' => $document->document_type, 'name' => $document->original_name, 'document_date' => $document->document_date?->format('Y-m-d'), 'validity_months' => $document->validity_months], 'occurred_at' => now()]);

        return response()->json(['data' => (new TemporaryAdmissionResource($temporaryAdmission->fresh()->load(['equipment', 'documents', 'changes.actor:id,name'])))->resolve()], 201);
    }

    public function showDocument(TemporaryAdmission $temporaryAdmission, TemporaryAdmissionDocument $document)
    {
        abort_unless($document->temporary_admission_id === $temporaryAdmission->id, 404);

        return Storage::disk($document->disk)->response($document->path, $document->original_name, [
            'Content-Type' => $document->mime_type,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], 'inline');
    }

    public function destroyDocument(Request $request, TemporaryAdmission $temporaryAdmission, TemporaryAdmissionDocument $document)
    {
        abort_unless($request->user()?->role->canManageTemporaryAdmissions(), 403);
        abort_unless($document->temporary_admission_id === $temporaryAdmission->id, 404);
        $temporaryAdmission->changes()->create(['actor_user_id' => $request->user()->id, 'action' => 'document_deleted', 'previous_values' => ['document_id' => $document->id, 'document_type' => $document->document_type, 'name' => $document->original_name], 'new_values' => [], 'occurred_at' => now()]);
        Storage::disk($document->disk)->delete($document->path);
        $document->delete();

        return response()->noContent();
    }

    public function destroy(Request $request, TemporaryAdmission $temporaryAdmission)
    {
        abort_unless($request->user()?->role->canManageTemporaryAdmissions(), 403);
        $temporaryAdmission->load('documents');
        foreach ($temporaryAdmission->documents as $document) {
            Storage::disk($document->disk)->delete($document->path);
        }
        $temporaryAdmission->delete();

        return response()->noContent();
    }

    /** @param array<int, int|string> $equipmentIds */
    private function auditValues(TemporaryAdmission $temporaryAdmission, array $equipmentIds): array
    {
        return [
            'customs_reference' => $temporaryAdmission->customs_reference,
            'supplier_name' => $temporaryAdmission->supplier_name,
            'entered_on' => $temporaryAdmission->entered_on?->format('Y-m-d'),
            'validity_months' => 12,
            'status' => $temporaryAdmission->status,
            'notes' => $temporaryAdmission->notes,
            'equipment_ids' => array_map('intval', $equipmentIds),
        ];
    }
}
