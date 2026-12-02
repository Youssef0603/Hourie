<?php

namespace App\Actions\Equipment;

use App\Models\EquipmentFuelLog;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Works out a machine's consumption from its fill-ups, read in counter order.
 *
 * The fuel put in at a fill-up is what the machine burnt since the previous
 * one, so each fill-up after the first gives the work done (km or hours) for
 * those litres. The very first fill-up only sets the starting counter.
 *
 * With a start date, the summary covers only the fill-ups from that day on,
 * while the work of the first one still counts from the reading before it.
 * The "abnormal" flag always compares with the machine's whole history.
 */
class SummarizeFuelConsumption
{
    /** A fill-up burning this much more than the machine's average is flagged. */
    public const ABNORMAL_RATIO = 1.25;

    /**
     * @param  Collection<int, EquipmentFuelLog>  $logs
     * @return array{
     *     summary: array{meter_unit: string, fill_count: int, total_litres: float, total_cost: float|null, usage: float|null, average_rate: float|null, litres_per_100_km: float|null, average_unit_price: float|null, cost_per_unit: float|null, last_reading: float|null},
     *     intervals: array<int, array{usage: float|null, rate: float|null, is_abnormal: bool}>
     * }
     */
    public function handle(Collection $logs, string $meterUnit, ?CarbonInterface $from = null): array
    {
        $ordered = $logs->sortBy([
            fn (EquipmentFuelLog $a, EquipmentFuelLog $b): int => $a->filled_on <=> $b->filled_on,
            fn (EquipmentFuelLog $a, EquipmentFuelLog $b): int => (float) $a->meter_reading <=> (float) $b->meter_reading,
            fn (EquipmentFuelLog $a, EquipmentFuelLog $b): int => $a->id <=> $b->id,
        ])->values();

        $intervals = [];
        $allLitres = 0.0;
        $allUsage = 0.0;
        $consumedLitres = 0.0;
        $usage = 0.0;
        $previous = null;
        $inPeriod = $ordered->filter(fn (EquipmentFuelLog $log): bool => $from === null || $log->filled_on->gte($from->copy()->startOfDay()))->values();
        $inPeriodIds = $inPeriod->pluck('id')->flip();

        foreach ($ordered as $log) {
            $intervalUsage = $previous === null ? null : round((float) $log->meter_reading - (float) $previous->meter_reading, 2);
            $litresPerUnit = $intervalUsage !== null && $intervalUsage > 0 ? (float) $log->litres / $intervalUsage : null;

            if ($litresPerUnit !== null) {
                $allLitres += (float) $log->litres;
                $allUsage += $intervalUsage;

                if ($inPeriodIds->has($log->id)) {
                    $consumedLitres += (float) $log->litres;
                    $usage += $intervalUsage;
                }
            }

            $intervals[$log->id] = ['usage' => $intervalUsage, 'litres_per_unit' => $litresPerUnit];
            $previous = $log;
        }

        $machineAverage = $allUsage > 0 ? $allLitres / $allUsage : null;
        $averageLitresPerUnit = $usage > 0 ? $consumedLitres / $usage : null;
        $pricedLogs = $inPeriod->filter(fn (EquipmentFuelLog $log): bool => $log->unit_price !== null);
        $pricedLitres = (float) $pricedLogs->sum(fn (EquipmentFuelLog $log): float => (float) $log->litres);
        $totalCost = $pricedLogs->isEmpty() ? null : round((float) $pricedLogs->sum(fn (EquipmentFuelLog $log): float => (float) $log->totalCost()), 2);
        $averageUnitPrice = $pricedLitres > 0 ? (float) $totalCost / $pricedLitres : null;

        return [
            'summary' => [
                'meter_unit' => $meterUnit,
                'fill_count' => $inPeriod->count(),
                'total_litres' => round((float) $inPeriod->sum(fn (EquipmentFuelLog $log): float => (float) $log->litres), 2),
                'total_cost' => $totalCost,
                'usage' => $usage > 0 ? round($usage, 2) : null,
                'average_rate' => $this->rate($averageLitresPerUnit, $meterUnit),
                'litres_per_100_km' => $meterUnit === 'km' && $averageLitresPerUnit !== null ? round($averageLitresPerUnit * 100, 2) : null,
                'average_unit_price' => $averageUnitPrice === null ? null : round($averageUnitPrice, 2),
                'cost_per_unit' => $averageLitresPerUnit !== null && $averageUnitPrice !== null ? round($averageLitresPerUnit * $averageUnitPrice, 2) : null,
                'last_reading' => $ordered->isEmpty() ? null : round((float) $ordered->max(fn (EquipmentFuelLog $log): float => (float) $log->meter_reading), 2),
            ],
            'intervals' => array_map(fn (array $interval): array => [
                'usage' => $interval['usage'],
                'rate' => $this->rate($interval['litres_per_unit'], $meterUnit),
                'is_abnormal' => $interval['litres_per_unit'] !== null
                    && $machineAverage !== null
                    && $interval['litres_per_unit'] > $machineAverage * self::ABNORMAL_RATIO,
            ], $intervals),
        ];
    }

    /**
     * The figure people read: kilometres per litre for vehicles, litres per
     * hour for machines.
     */
    private function rate(?float $litresPerUnit, string $meterUnit): ?float
    {
        if ($litresPerUnit === null || $litresPerUnit <= 0) {
            return null;
        }

        return round($meterUnit === 'km' ? 1 / $litresPerUnit : $litresPerUnit, 2);
    }
}
