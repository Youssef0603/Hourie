<?php

namespace App\Models;

use Database\Factories\EquipmentMaintenanceFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'equipment_id',
    'technician_employee_id',
    'created_by_user_id',
    'maintenance_date',
    'engine_hours',
    'meter_unit',
    'maintenance_interval_hours',
    'next_maintenance_engine_hours',
    'intervention_type',
    'oil_changed',
    'oil_quantity_litres',
    'oil_filter_changed',
    'fuel_filter_changed',
    'air_filter_changed',
    'battery_serviced',
    'coolant_serviced',
    'tyres_serviced',
    'brakes_serviced',
    'hydraulic_oil_changed',
    'greasing_done',
    'technician_name',
    'external_technician_phone',
    'next_maintenance_date',
    'cost',
    'cost_currency',
    'observations',
])]
/**
 * A maintenance or repair. engine_hours, maintenance_interval_hours and
 * next_maintenance_engine_hours hold the machine's counter in meter_unit:
 * kilometres for vehicles, engine hours for machines, null without engine.
 */
class EquipmentMaintenance extends Model
{
    /** @use HasFactory<EquipmentMaintenanceFactory> */
    use HasFactory;

    public function equipment(): BelongsTo
    {
        return $this->belongsTo(Equipment::class);
    }

    public function technician(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'technician_employee_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    protected function casts(): array
    {
        return [
            'maintenance_date' => 'date:Y-m-d',
            'engine_hours' => 'decimal:2',
            'maintenance_interval_hours' => 'decimal:2',
            'next_maintenance_engine_hours' => 'decimal:2',
            'oil_changed' => 'boolean',
            'oil_quantity_litres' => 'decimal:2',
            'oil_filter_changed' => 'boolean',
            'fuel_filter_changed' => 'boolean',
            'air_filter_changed' => 'boolean',
            'battery_serviced' => 'boolean',
            'coolant_serviced' => 'boolean',
            'tyres_serviced' => 'boolean',
            'brakes_serviced' => 'boolean',
            'hydraulic_oil_changed' => 'boolean',
            'greasing_done' => 'boolean',
            'next_maintenance_date' => 'date:Y-m-d',
            'from_breakdown' => 'boolean',
            'cost' => 'decimal:2',
        ];
    }
}
