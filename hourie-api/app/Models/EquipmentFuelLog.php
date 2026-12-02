<?php

namespace App\Models;

use Database\Factories\EquipmentFuelLogFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'equipment_id',
    'project_id',
    'operator_employee_id',
    'created_by_user_id',
    'filled_on',
    'litres',
    'unit_price',
    'meter_reading',
    'meter_unit',
    'notes',
])]
class EquipmentFuelLog extends Model
{
    /** @use HasFactory<EquipmentFuelLogFactory> */
    use HasFactory;

    public function equipment(): BelongsTo
    {
        return $this->belongsTo(Equipment::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function operator(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'operator_employee_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    /** Litres times the price per litre, when the price is known. */
    public function totalCost(): ?float
    {
        return $this->unit_price === null ? null : round((float) $this->litres * (float) $this->unit_price, 2);
    }

    protected function casts(): array
    {
        return [
            'filled_on' => 'date:Y-m-d',
            'litres' => 'decimal:2',
            'unit_price' => 'decimal:2',
            'meter_reading' => 'decimal:2',
        ];
    }
}
