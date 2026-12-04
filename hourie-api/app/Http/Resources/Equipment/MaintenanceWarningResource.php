<?php

namespace App\Http\Resources\Equipment;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Arr;

/** A machine due for service: wraps ['equipment' => Equipment, 'schedule' => array]. */
class MaintenanceWarningResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'equipment' => (new EquipmentSummaryResource($this->resource['equipment']))->toArray($request),
            ...Arr::except($this->resource['schedule'], 'urgency'),
        ];
    }
}
