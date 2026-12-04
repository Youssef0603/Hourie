<?php

namespace App\Actions\Equipment;

use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentMaintenance;
use App\Models\EquipmentTransfer;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Which machines are due for service, by date or by counter (km for vehicles,
 * engine hours for engines). The current counter is the highest reading the app
 * holds: fill-ups, maintenance, transfers and the machine's own record.
 *
 * A next service stays due until a newer intervention sets a new one, or one of
 * the same type is done when it is due. An unrelated repair doesn't erase it.
 */
class ListMaintenanceWarnings
{
    public const WARNING_DAYS = 14;

    public const WARNING_KILOMETRES = 500;

    public const WARNING_HOURS = 50;

    private const RELATIONS = [
        'category',
        'currentLocation.parent',
        'currentLocation.project',
        'currentProjectAssignment.project:id,name',
        'custodian',
        'generatorDetails',
        'latestMaintenance.technician',
    ];

    /**
     * Machines overdue or due soon, the most urgent first.
     *
     * @param  list<int>|null  $projectIds  only these sites' equipment (a Chef de chantier)
     * @return array{warnings: Collection<int, array{equipment: Equipment, schedule: array<string, mixed>}>, summary: array{overdue: int, due_soon: int, total: int, horizon_days: int, horizon_km: int, horizon_hours: int}}
     */
    public function handle(?array $projectIds = null): array
    {
        $equipment = Equipment::query()
            ->where('is_active', true)
            ->when($projectIds !== null, fn (Builder $query) => $query->whereHas('currentProjectAssignment', fn (Builder $assignment) => $assignment->whereIn('project_id', $projectIds)))
            ->whereHas('maintenances', fn (Builder $query) => $query->whereNotNull('next_maintenance_date')->orWhereNotNull('next_maintenance_engine_hours'))
            ->with([...self::RELATIONS, 'maintenances'])
            ->get();
        $readings = $this->recordedReadings($equipment->modelKeys());

        $warnings = $equipment
            ->map(fn (Equipment $item): array => ['equipment' => $item, 'schedule' => $this->schedule($item, $readings)])
            ->filter(fn (array $row): bool => in_array($row['schedule']['status'] ?? null, ['overdue', 'due_soon'], true))
            ->sortBy([
                fn (array $a, array $b): int => ($a['schedule']['status'] === 'overdue' ? 0 : 1) <=> ($b['schedule']['status'] === 'overdue' ? 0 : 1),
                fn (array $a, array $b): int => $a['schedule']['urgency'] <=> $b['schedule']['urgency'],
                fn (array $a, array $b): int => $a['equipment']->id <=> $b['equipment']->id,
            ])
            ->values();
        $overdue = $warnings->filter(fn (array $row): bool => $row['schedule']['status'] === 'overdue')->count();

        return [
            'warnings' => $warnings,
            'summary' => [
                'overdue' => $overdue,
                'due_soon' => $warnings->count() - $overdue,
                'total' => $warnings->count(),
                'horizon_days' => self::WARNING_DAYS,
                'horizon_km' => self::WARNING_KILOMETRES,
                'horizon_hours' => self::WARNING_HOURS,
            ],
        ];
    }

    /**
     * The next service of one machine, due or not; null when none is planned.
     *
     * @return array<string, mixed>|null
     */
    public function forEquipment(Equipment $equipment): ?array
    {
        $equipment->loadMissing(['category', 'generatorDetails', 'maintenances']);

        return $this->schedule($equipment, $this->recordedReadings([$equipment->id]));
    }

    /**
     * @param  Collection<string, float>  $readings  highest reading per "equipment:unit"
     * @return array<string, mixed>|null
     */
    private function schedule(Equipment $equipment, Collection $readings): ?array
    {
        $unit = EquipmentCategory::maintenanceMeterUnit($equipment->category?->code);
        // Newest first, whatever order the relation came loaded in.
        $history = $equipment->maintenances->sortBy([['maintenance_date', 'desc'], ['id', 'desc']])->values();

        $dated = $this->openSchedule($history, 'next_maintenance_date', fn (EquipmentMaintenance $later, EquipmentMaintenance $planned): bool => $later->maintenance_date->gte($planned->next_maintenance_date->copy()->subDays(self::WARNING_DAYS)));
        $threshold = $unit === 'km' ? self::WARNING_KILOMETRES : self::WARNING_HOURS;
        $counted = $unit === null ? null : $this->openSchedule($history, 'next_maintenance_engine_hours', fn (EquipmentMaintenance $later, EquipmentMaintenance $planned): bool => $later->engine_hours !== null && (float) $later->engine_hours >= (float) $planned->next_maintenance_engine_hours - $threshold);

        if ($dated === null && $counted === null) {
            return null;
        }

        $days = $dated === null ? null : (int) CarbonImmutable::today()->diffInDays($dated->next_maintenance_date, false);
        $own = $unit === 'km' ? ($equipment->asset_details['odometer_km'] ?? null) : $equipment->generatorDetails?->current_engine_hours;
        $current = $unit === null ? null : collect([$readings->get("{$equipment->id}:{$unit}"), is_numeric($own) ? (float) $own : null])->filter(fn ($value): bool => $value !== null)->max();
        $next = $counted === null ? null : (float) $counted->next_maintenance_engine_hours;
        $remaining = $next === null || $current === null ? null : round($next - (float) $current, 2);

        $overdue = ($days !== null && $days < 0) || ($remaining !== null && $remaining <= 0);
        $soon = ($days !== null && $days <= self::WARNING_DAYS) || ($remaining !== null && $remaining <= $threshold);
        // How close it is as a share of the warning window, so days, km and hours compare.
        $urgency = collect([
            $days === null ? null : $days / self::WARNING_DAYS,
            $remaining === null ? null : $remaining / $threshold,
        ])->filter(fn ($value): bool => $value !== null)->min() ?? INF;

        return [
            'status' => $overdue ? 'overdue' : ($soon ? 'due_soon' : 'ok'),
            'urgency' => $urgency,
            'last_maintenance_date' => ($counted ?? $dated)->maintenance_date->format('Y-m-d'),
            'next_maintenance_date' => $dated?->next_maintenance_date->format('Y-m-d'),
            'days_until_due' => $days,
            'meter_unit' => $unit,
            'next_counter' => $next,
            'current_counter' => $current === null ? null : (float) $current,
            'counter_remaining' => $remaining,
        ];
    }

    /**
     * The newest intervention that planned a next service in this column, unless
     * a later one of the same type was done once it was due.
     *
     * @param  Collection<int, EquipmentMaintenance>  $history  newest first
     * @param  callable(EquipmentMaintenance, EquipmentMaintenance): bool  $doneWhenDue
     */
    private function openSchedule(Collection $history, string $column, callable $doneWhenDue): ?EquipmentMaintenance
    {
        $position = $history->search(fn (EquipmentMaintenance $maintenance): bool => $maintenance->{$column} !== null);

        if ($position === false) {
            return null;
        }

        $planned = $history[$position];
        $done = $history->take($position)->contains(fn (EquipmentMaintenance $later): bool => ! $later->from_breakdown && $later->intervention_type === $planned->intervention_type && $doneWhenDue($later, $planned));

        return $done ? null : $planned;
    }

    /**
     * Highest counter reading recorded for each machine, by unit.
     *
     * @param  list<int>  $equipmentIds
     * @return Collection<string, float>
     */
    private function recordedReadings(array $equipmentIds): Collection
    {
        if ($equipmentIds === []) {
            return collect();
        }

        $fills = DB::table('equipment_fuel_logs')->whereIn('equipment_id', $equipmentIds)
            ->groupBy('equipment_id', 'meter_unit')
            ->selectRaw('equipment_id, meter_unit, max(meter_reading) as reading')->get();
        $services = DB::table('equipment_maintenances')->whereIn('equipment_id', $equipmentIds)->whereNotNull('engine_hours')
            ->groupBy('equipment_id', 'meter_unit')
            ->selectRaw('equipment_id, meter_unit, max(engine_hours) as reading')->get();
        $transfers = EquipmentTransfer::query()->whereIn('equipment_id', $equipmentIds)->with('equipment.category')->get()
            ->map(function (EquipmentTransfer $transfer): object {
                return (object) [
                    'equipment_id' => $transfer->equipment_id,
                    'meter_unit' => EquipmentCategory::fuelMeterUnit($transfer->equipment?->category?->code),
                    'reading' => max((float) $transfer->departure_reading, (float) $transfer->arrival_reading) ?: null,
                ];
            });
        $units = Equipment::query()->whereKey($equipmentIds)->with('category:id,code')->get()
            ->mapWithKeys(fn (Equipment $item): array => [$item->id => EquipmentCategory::maintenanceMeterUnit($item->category?->code)]);

        return collect([...$fills, ...$services, ...$transfers])
            ->filter(fn (object $row): bool => $row->reading !== null)
            // Older maintenance rows carry no unit: they are in the machine's own.
            ->groupBy(fn (object $row): string => $row->equipment_id.':'.($row->meter_unit ?? $units->get($row->equipment_id)))
            ->map(fn (Collection $rows): float => (float) $rows->max(fn (object $row): float => (float) $row->reading));
    }
}
