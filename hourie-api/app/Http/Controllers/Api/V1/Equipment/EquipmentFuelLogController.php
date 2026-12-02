<?php

namespace App\Http\Controllers\Api\V1\Equipment;

use App\Actions\Equipment\SummarizeFuelConsumption;
use App\Enums\EquipmentChangeSource;
use App\Enums\EquipmentChangeType;
use App\Http\Controllers\Controller;
use App\Http\Requests\Equipment\StoreEquipmentFuelLogRequest;
use App\Http\Resources\Equipment\EquipmentFuelLogResource;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentChange;
use App\Models\EquipmentFuelLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/** Fill-ups of one machine, with its consumption worked out from them. */
class EquipmentFuelLogController extends Controller
{
    /** All fill-ups, or those from `from` (Y-m-d) on, with the summary of that period. */
    public function index(Request $request, Equipment $equipment, SummarizeFuelConsumption $summarize): JsonResponse
    {
        Gate::authorize('view', $equipment);
        $request->validate(['from' => ['nullable', 'date_format:Y-m-d']]);
        $from = $request->filled('from') ? Carbon::createFromFormat('Y-m-d', $request->string('from')->toString())->startOfDay() : null;
        $equipment->loadMissing('category');
        $meterUnit = EquipmentCategory::fuelMeterUnit($equipment->category?->code) ?? 'hours';

        $logs = $equipment->fuelLogs()->with(['project', 'operator', 'createdBy'])->get();
        $consumption = $summarize->handle($logs, $meterUnit, $from);

        $data = $logs
            ->filter(fn (EquipmentFuelLog $log): bool => $from === null || $log->filled_on->gte($from))
            ->reverse()->values()->map(function (EquipmentFuelLog $log) use ($consumption): EquipmentFuelLogResource {
                $resource = new EquipmentFuelLogResource($log);
                $resource->interval = $consumption['intervals'][$log->id] ?? null;

                return $resource;
            });

        return response()->json([
            'data' => $data,
            'summary' => $consumption['summary'],
        ]);
    }

    public function store(StoreEquipmentFuelLogRequest $request, Equipment $equipment): EquipmentFuelLogResource
    {
        $fuelLog = DB::transaction(function () use ($equipment, $request): EquipmentFuelLog {
            $fuelLog = $equipment->fuelLogs()->create([
                ...$request->validated(),
                'project_id' => $equipment->currentProjectId(),
                'meter_unit' => EquipmentCategory::fuelMeterUnit($equipment->category?->code),
                'created_by_user_id' => $request->user()->id,
            ]);

            $this->advanceCounter($equipment, $fuelLog);
            $this->recordChange($equipment, $request->user()->id, EquipmentChangeType::FuelRecorded, null, $fuelLog->toArray());

            return $fuelLog;
        });

        return new EquipmentFuelLogResource($fuelLog->load(['project', 'operator', 'createdBy']));
    }

    public function update(StoreEquipmentFuelLogRequest $request, Equipment $equipment, EquipmentFuelLog $fuelLog): EquipmentFuelLogResource
    {
        $this->ensureBelongsToEquipment($equipment, $fuelLog);

        DB::transaction(function () use ($equipment, $fuelLog, $request): void {
            $previousValues = $fuelLog->toArray();
            $fuelLog->update($request->validated());
            $this->advanceCounter($equipment, $fuelLog);
            $this->recordChange($equipment, $request->user()->id, EquipmentChangeType::FuelUpdated, $previousValues, $fuelLog->fresh()->toArray());
        });

        return new EquipmentFuelLogResource($fuelLog->fresh()->load(['project', 'operator', 'createdBy']));
    }

    public function destroy(Equipment $equipment, EquipmentFuelLog $fuelLog): Response
    {
        $this->ensureBelongsToEquipment($equipment, $fuelLog);
        Gate::authorize('view', $equipment);
        abort_unless(request()->user()->role->canDeleteMaintenance(), 403);

        DB::transaction(function () use ($equipment, $fuelLog): void {
            $previousValues = $fuelLog->toArray();
            $fuelLog->delete();
            $this->recordChange($equipment, auth()->id(), EquipmentChangeType::FuelDeleted, $previousValues, ['deleted' => true]);
        });

        return response()->noContent();
    }

    private function ensureBelongsToEquipment(Equipment $equipment, EquipmentFuelLog $fuelLog): void
    {
        abort_unless($fuelLog->equipment_id === $equipment->id, 404);
    }

    /**
     * A fill-up is also a fresh counter reading: it moves the machine's
     * odometer (vehicles) or engine hours (generators) forward, never back.
     */
    private function advanceCounter(Equipment $equipment, EquipmentFuelLog $fuelLog): void
    {
        $reading = (float) $fuelLog->meter_reading;

        if ($fuelLog->meter_unit === 'km') {
            $details = $equipment->asset_details ?? [];
            if ($reading > (float) ($details['odometer_km'] ?? 0)) {
                $equipment->update(['asset_details' => [...$details, 'odometer_km' => $reading]]);
            }

            return;
        }

        $generator = $equipment->generatorDetails;
        if ($generator !== null && $reading > (float) ($generator->current_engine_hours ?? 0)) {
            $generator->update(['current_engine_hours' => $reading]);
        }
    }

    /** @param array<string, mixed>|null $previousValues
     * @param  array<string, mixed>  $newValues
     */
    private function recordChange(
        Equipment $equipment,
        ?int $actorUserId,
        EquipmentChangeType $changeType,
        ?array $previousValues,
        array $newValues,
    ): void {
        EquipmentChange::query()->create([
            'equipment_id' => $equipment->id,
            'actor_user_id' => $actorUserId,
            'change_type' => $changeType,
            'source' => EquipmentChangeSource::Fuel,
            'previous_values' => $previousValues,
            'new_values' => $newValues,
            'occurred_at' => now(),
        ]);
    }
}
