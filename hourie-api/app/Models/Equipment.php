<?php

namespace App\Models;

use Database\Factories\EquipmentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'equipment_category_id',
    'current_location_id',
    'custodian_employee_id',
    'asset_code',
    'brand',
    'model',
    'serial_number',
    'registration_number',
    'manufacture_year',
    'purchase_date',
    'supplier',
    'origin',
    'condition',
    'usage_status',
    'observations',
    'asset_details',
    'is_active',
])]
class Equipment extends Model
{
    /** @use HasFactory<EquipmentFactory> */
    use HasFactory;

    public function category(): BelongsTo
    {
        return $this->belongsTo(EquipmentCategory::class, 'equipment_category_id');
    }

    public function currentLocation(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'current_location_id');
    }

    public function custodian(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'custodian_employee_id');
    }

    public function generatorDetails(): HasOne
    {
        return $this->hasOne(GeneratorDetail::class);
    }

    public function projectAssignments(): HasMany
    {
        return $this->hasMany(EquipmentProjectAssignment::class);
    }

    public function currentProjectAssignment(): HasOne
    {
        return $this->hasOne(EquipmentProjectAssignment::class)
            ->ofMany(['id' => 'max'], fn ($query) => $query->whereNull('ended_at'));
    }

    /** The site the equipment is on now, from its open project assignment. */
    public function currentProjectId(): ?int
    {
        $projectId = $this->currentProjectAssignment?->project_id;

        return $projectId === null ? null : (int) $projectId;
    }

    public function changes(): HasMany
    {
        return $this->hasMany(EquipmentChange::class);
    }

    public function maintenances(): HasMany
    {
        return $this->hasMany(EquipmentMaintenance::class)
            ->latest('maintenance_date')
            ->latest('id');
    }

    public function breakdowns(): HasMany
    {
        return $this->hasMany(EquipmentBreakdown::class);
    }

    public function fuelLogs(): HasMany
    {
        return $this->hasMany(EquipmentFuelLog::class)
            ->orderBy('filled_on')
            ->orderBy('meter_reading')
            ->orderBy('id');
    }

    public function latestMaintenance(): HasOne
    {
        return $this->hasOne(EquipmentMaintenance::class)->ofMany([
            'maintenance_date' => 'max',
            'id' => 'max',
        ]);
    }

    public function images(): HasMany
    {
        return $this->hasMany(EquipmentImage::class)->orderBy('sort_order')->orderBy('id');
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(EquipmentInvoice::class)->latest()->latest('id');
    }

    public function vehicleDocuments(): HasMany
    {
        return $this->hasMany(EquipmentVehicleDocument::class)->latest()->latest('id');
    }

    public function generatorDocuments(): HasMany
    {
        return $this->hasMany(EquipmentGeneratorDocument::class)->latest()->latest('id');
    }

    public function inspectionReminders(): HasMany
    {
        return $this->hasMany(EquipmentInspectionReminder::class);
    }

    public function insurancePolicies(): BelongsToMany
    {
        return $this->belongsToMany(InsurancePolicy::class, 'insurance_policy_equipment');
    }

    public function temporaryAdmissions(): BelongsToMany
    {
        return $this->belongsToMany(TemporaryAdmission::class, 'temporary_admission_equipment');
    }

    protected function casts(): array
    {
        return [
            'manufacture_year' => 'integer',
            'purchase_date' => 'date:Y-m-d',
            'is_active' => 'boolean',
            'asset_details' => 'array',
        ];
    }
}
