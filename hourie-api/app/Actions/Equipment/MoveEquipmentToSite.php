<?php

namespace App\Actions\Equipment;

use App\Enums\EquipmentChangeSource;
use App\Enums\EquipmentChangeType;
use App\Models\Equipment;
use App\Models\EquipmentChange;
use App\Models\EquipmentProjectAssignment;
use App\Models\Location;
use App\Models\Project;

/**
 * Moves a machine to another site: closes its current site assignment, opens
 * the new one, sets its location and writes the move in its history. Used by
 * the direct transfer and by a transfer once it is received. Call it inside a
 * transaction.
 */
class MoveEquipmentToSite
{
    /** @param  array<string, mixed>  $extra  kept with the move in the history (e.g. the transfer id) */
    public function handle(Equipment $equipment, int $toProjectId, ?int $toLocationId, ?int $actorUserId, array $extra = []): EquipmentChange
    {
        $previousLocationId = $equipment->current_location_id;
        $previousLocation = $previousLocationId === null ? null : Location::query()->find($previousLocationId);
        $currentAssignment = $equipment->currentProjectAssignment()->with('project')->lockForUpdate()->first();
        $destinationProject = Project::query()->findOrFail($toProjectId);
        $destinationLocation = $toLocationId === null ? null : Location::query()->findOrFail($toLocationId);

        $currentAssignment?->update(['ended_at' => now()]);
        $newAssignment = EquipmentProjectAssignment::query()->create([
            'equipment_id' => $equipment->id,
            'project_id' => $toProjectId,
            'assigned_by_user_id' => $actorUserId,
            'assigned_at' => now(),
        ]);
        $equipment->update(['current_location_id' => $toLocationId]);

        return EquipmentChange::query()->create([
            'equipment_id' => $equipment->id,
            'actor_user_id' => $actorUserId,
            'change_type' => EquipmentChangeType::ProjectAssignmentChanged,
            'source' => EquipmentChangeSource::Transfer,
            'previous_values' => [
                'project_assignment_id' => $currentAssignment?->id,
                'project_id' => $currentAssignment?->project_id,
                'location_id' => $previousLocationId,
                'project_name' => $currentAssignment?->project?->name,
                'location_name' => $previousLocation?->name,
            ],
            'new_values' => [
                'project_assignment_id' => $newAssignment->id,
                'project_id' => $toProjectId,
                'location_id' => $toLocationId,
                'project_name' => $destinationProject->name,
                'location_name' => $destinationLocation?->name,
                ...$extra,
            ],
            'occurred_at' => now(),
        ]);
    }
}
