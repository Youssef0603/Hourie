<?php

namespace App\Models;

use Database\Factories\EmployeeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable(['user_id', 'name', 'job_title', 'phone_number', 'email', 'passport_number', 'employment_date', 'birth_date', 'company_location_id', 'is_active'])]
class Employee extends Model
{
    /** @use HasFactory<EmployeeFactory> */
    use HasFactory;

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function equipmentInCustody(): HasMany
    {
        return $this->hasMany(Equipment::class, 'custodian_employee_id');
    }

    public function responsibleProjects(): HasMany
    {
        return $this->hasMany(Project::class, 'responsible_employee_id');
    }

    public function projectAssignments(): HasMany
    {
        return $this->hasMany(EmployeeProjectAssignment::class)->latest('started_on')->latest('id');
    }

    /** Every site the person works on now (an open assignment each); a person may work on several. */
    public function currentProjectAssignments(): HasMany
    {
        return $this->hasMany(EmployeeProjectAssignment::class)
            ->whereNull('ended_on')
            ->orderBy('started_on')
            ->orderBy('id');
    }

    /** The most recent open assignment, for screens that show a single site. */
    public function currentProjectAssignment(): HasOne
    {
        return $this->hasOne(EmployeeProjectAssignment::class)
            ->whereNull('ended_on')
            ->latestOfMany('id');
    }

    public function companyLocation(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'company_location_id');
    }

    public function insurancePolicies(): BelongsToMany
    {
        return $this->belongsToMany(InsurancePolicy::class, 'insurance_policy_employees');
    }

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'employment_date' => 'date',
            'birth_date' => 'date',
        ];
    }
}
