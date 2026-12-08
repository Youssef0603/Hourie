<?php

namespace App\Actions\Equipment;

use App\Models\Equipment;
use App\Models\EquipmentFuelLog;

/**
 * A fill-up is also a counter reading: it moves the machine's odometer
 * (vehicles) or engine hours (generators) forward. Removing or correcting
 * that fill-up has to take its reading back.
 */
class FuelCounter
{
    /** Moves the counter forward to this reading, never back. */
    public function advance(Equipment $equipment, EquipmentFuelLog $fuelLog): void
    {
        $current = $this->read($equipment, $fuelLog->meter_unit);
        $reading = (float) $fuelLog->meter_reading;
        $moves = $reading > ($current ?? 0) && $this->write($equipment, $fuelLog->meter_unit, $reading);

        $fuelLog->forceFill(['moved_counter' => $moves, 'counter_before' => $moves ? $current : null])->save();
    }

    /**
     * Undoes what this fill-up did. Call it with the fill-up as it was saved,
     * before changing its reading or after deleting it.
     */
    public function retract(Equipment $equipment, EquipmentFuelLog $fuelLog): void
    {
        if (! $fuelLog->moved_counter) {
            return;
        }

        $reading = (float) $fuelLog->meter_reading;
        $before = $fuelLog->counter_before === null ? null : (float) $fuelLog->counter_before;
        $others = $equipment->fuelLogs()->reorder()
            ->where('meter_unit', $fuelLog->meter_unit)
            ->whereKeyNot($fuelLog->getKey());

        // A later fill-up built on this reading: it now builds on the one before.
        (clone $others)->where('moved_counter', true)->where('counter_before', $fuelLog->meter_reading)
            ->update(['counter_before' => $before]);

        // Someone typed another value since, or a later fill-up went further.
        if ($this->read($equipment, $fuelLog->meter_unit) !== $reading) {
            return;
        }

        $highest = (clone $others)->orderByDesc('meter_reading')->first();
        if ($highest !== null && (float) $highest->meter_reading > ($before ?? 0)) {
            $highest->forceFill(['moved_counter' => true, 'counter_before' => $before])->save();
            $this->write($equipment, $fuelLog->meter_unit, (float) $highest->meter_reading);

            return;
        }

        $this->write($equipment, $fuelLog->meter_unit, $before);
    }

    private function read(Equipment $equipment, ?string $unit): ?float
    {
        $value = $unit === 'km'
            ? ($equipment->asset_details['odometer_km'] ?? null)
            : $equipment->generatorDetails?->current_engine_hours;

        return $value === null ? null : (float) $value;
    }

    /** False when the machine has no place to keep this counter. */
    private function write(Equipment $equipment, ?string $unit, ?float $value): bool
    {
        if ($unit === 'km') {
            return $equipment->update(['asset_details' => [...($equipment->asset_details ?? []), 'odometer_km' => $value]]);
        }

        return (bool) $equipment->generatorDetails?->update(['current_engine_hours' => $value]);
    }
}
