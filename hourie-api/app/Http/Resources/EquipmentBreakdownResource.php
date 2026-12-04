<?php

namespace App\Http\Resources;

use App\Models\EquipmentCategory;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EquipmentBreakdownResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $person = fn ($user): ?array => $user === null ? null : ['id' => $user->id, 'name' => $user->name];

        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'status' => $this->status,
            'equipment' => [
                'id' => $this->equipment->id,
                'asset_code' => $this->equipment->asset_code,
                'brand' => $this->equipment->brand,
                'model' => $this->equipment->model,
            ],
            'meter_unit' => EquipmentCategory::maintenanceMeterUnit($this->equipment->category?->code),
            'project' => $this->project === null ? null : ['id' => $this->project->id, 'name' => $this->project->name],
            'reported_on' => $this->reported_on->format('Y-m-d'),
            'reported_by' => $this->reported_by_name ?? $this->reportedBy?->name,
            'description' => $this->description,
            'is_stopped' => $this->is_stopped,
            'days_stopped' => $this->daysStopped(),
            'taken_by' => $person($this->takenBy),
            'taken_on' => $this->taken_on?->format('Y-m-d'),
            'expected_on' => $this->expected_on?->format('Y-m-d'),
            'repaired_on' => $this->repaired_on?->format('Y-m-d'),
            // Who did the repair, and who typed it in.
            'repairer' => $this->repairer?->name ?? $this->repairer_name,
            'closed_by' => $person($this->repairedBy),
            'repair_description' => $this->repair_description,
            'cost' => $this->cost,
            'photos' => $this->photos->map(fn ($photo): array => [
                'id' => $photo->id,
                'stage' => $photo->stage,
                'original_name' => $photo->original_name,
                'url' => "/api/v1/breakdowns/{$this->id}/photos/{$photo->id}/file",
            ])->values(),
        ];
    }
}
