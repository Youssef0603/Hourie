<?php

namespace App\Actions\Equipment;

use App\Enums\EquipmentChangeSource;
use App\Enums\EquipmentChangeType;
use App\Enums\EquipmentCondition;
use App\Models\Equipment;
use App\Models\EquipmentBreakdown;
use App\Models\EquipmentChange;

/**
 * A breakdown that stops a machine makes its état "Défectueux"; once the last
 * such breakdown is repaired, the machine gets its former état back. An état
 * chosen by hand in the meantime is left alone. Call inside a transaction.
 */
class SyncBreakdownCondition
{
    /** @var list<string> États that already say the machine can't work. */
    private const UNAVAILABLE = [
        EquipmentCondition::Defective->value,
        EquipmentCondition::OutOfService->value,
        'sold',
    ];

    public function reported(EquipmentBreakdown $breakdown, ?int $actorUserId): void
    {
        $equipment = Equipment::query()->lockForUpdate()->findOrFail($breakdown->equipment_id);

        if (! $breakdown->is_stopped || in_array($equipment->condition, self::UNAVAILABLE, true)) {
            return;
        }

        $breakdown->update(['changed_condition' => true, 'condition_before' => $equipment->condition]);
        $this->change($equipment, EquipmentCondition::Defective->value, $actorUserId, $breakdown);
    }

    public function repaired(EquipmentBreakdown $breakdown, ?int $actorUserId): void
    {
        if (! $breakdown->changed_condition) {
            return;
        }

        $equipment = Equipment::query()->lockForUpdate()->findOrFail($breakdown->equipment_id);
        $stillStopping = EquipmentBreakdown::query()->stopping()
            ->where('equipment_id', $equipment->id)
            ->whereKeyNot($breakdown->id)
            ->oldest('id')
            ->first();

        // The machine is still down: the last breakdown to close gives the état back.
        if ($stillStopping !== null) {
            $stillStopping->update(['changed_condition' => true, 'condition_before' => $breakdown->condition_before]);

            return;
        }

        if ($equipment->condition === EquipmentCondition::Defective->value) {
            $this->change($equipment, $breakdown->condition_before, $actorUserId, $breakdown);
        }
    }

    private function change(Equipment $equipment, ?string $condition, ?int $actorUserId, EquipmentBreakdown $breakdown): void
    {
        $previous = $equipment->condition;
        $equipment->update(['condition' => $condition]);
        EquipmentChange::query()->create([
            'equipment_id' => $equipment->id,
            'actor_user_id' => $actorUserId,
            'change_type' => EquipmentChangeType::ConditionChanged,
            'source' => EquipmentChangeSource::Manual,
            'previous_values' => ['condition' => $previous],
            'new_values' => ['condition' => $condition],
            'reason' => "Panne {$breakdown->reference()}",
            'occurred_at' => now(),
        ]);
    }
}
