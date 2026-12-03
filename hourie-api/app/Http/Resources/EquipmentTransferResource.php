<?php

namespace App\Http\Resources;

use App\Models\EquipmentCategory;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EquipmentTransferResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $categoryCode = $this->equipment?->category?->code ?? $this->category?->code;

        return [
            'id' => $this->id,
            'reference' => $this->reference(),
            'status' => $this->status,
            'category' => $this->category === null ? null : ['id' => $this->category->id, 'code' => $this->category->code, 'name' => $this->category->name],
            'equipment' => $this->equipment === null ? null : [
                'id' => $this->equipment->id,
                'asset_code' => $this->equipment->asset_code,
                'brand' => $this->equipment->brand,
                'model' => $this->equipment->model,
                'category_code' => $this->equipment->category?->code,
            ],
            // The counter read at departure and arrival: km for vehicles, hours for machines.
            'meter_unit' => EquipmentCategory::fuelMeterUnit($categoryCode),
            'from_project' => $this->fromProject === null ? null : ['id' => $this->fromProject->id, 'name' => $this->fromProject->name],
            'to_project' => $this->toProject === null ? null : ['id' => $this->toProject->id, 'name' => $this->toProject->name],
            'to_location' => $this->toLocation === null ? null : ['id' => $this->toLocation->id, 'name' => $this->toLocation->name],
            'requested_by' => $this->requestedBy?->name ?? $this->requested_by_name,
            'requested_by_employee_id' => $this->requested_by_employee_id,
            'needed_on' => $this->needed_on?->format('Y-m-d'),
            'planned_on' => $this->planned_on?->format('Y-m-d'),
            'departed_on' => $this->departed_on?->format('Y-m-d'),
            'departure_reading' => $this->departure_reading,
            'departure_confirmed' => $this->departure_confirmed,
            'arrived_on' => $this->arrived_on?->format('Y-m-d'),
            'arrival_reading' => $this->arrival_reading,
            'arrival_condition' => $this->arrival_condition,
            'notes' => $this->notes,
            'closing_note' => $this->closing_note,
            'created_by' => $this->createdBy === null ? null : ['id' => $this->createdBy->id, 'name' => $this->createdBy->name],
            'created_at' => $this->created_at?->toISOString(),
            'events' => $this->whenLoaded('events', fn () => $this->events->map(fn ($event) => [
                'id' => $event->id,
                'action' => $event->action,
                'actor' => $event->actor === null ? null : ['id' => $event->actor->id, 'name' => $event->actor->name],
                'details' => $event->details,
                'occurred_at' => $event->occurred_at?->toISOString(),
            ])),
        ];
    }
}
