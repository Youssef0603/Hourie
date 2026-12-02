<?php

namespace App\Http\Resources\Equipment;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * One fill-up. The controller may attach the interval figures worked out by
 * SummarizeFuelConsumption (work done since the previous fill-up, rate, flag).
 */
class EquipmentFuelLogResource extends JsonResource
{
    /** @var array{usage: float|null, rate: float|null, is_abnormal: bool}|null */
    public ?array $interval = null;

    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'filled_on' => $this->filled_on?->format('Y-m-d'),
            'litres' => $this->litres,
            'unit_price' => $this->unit_price,
            'total_cost' => $this->totalCost(),
            'meter_reading' => $this->meter_reading,
            'meter_unit' => $this->meter_unit,
            'project' => $this->whenLoaded('project', fn () => $this->project === null ? null : [
                'id' => $this->project->id,
                'name' => $this->project->name,
            ]),
            'operator' => $this->whenLoaded('operator', fn () => $this->operator === null ? null : [
                'id' => $this->operator->id,
                'name' => $this->operator->name,
            ]),
            'notes' => $this->notes,
            'usage_since_previous' => $this->interval['usage'] ?? null,
            'rate' => $this->interval['rate'] ?? null,
            'is_abnormal' => $this->interval['is_abnormal'] ?? false,
            'created_by' => $this->whenLoaded('createdBy', fn () => $this->createdBy === null ? null : [
                'id' => $this->createdBy->id,
                'name' => $this->createdBy->name,
            ]),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
