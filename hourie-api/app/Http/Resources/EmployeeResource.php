<?php

namespace App\Http\Resources;

use App\Http\Resources\Equipment\EquipmentSummaryResource;
use App\Support\PhoneNumber;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EmployeeResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        $canSeePersonalData = (bool) $request->user()?->role->canManageUsers();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'job_title' => $this->job_title,
            'phone_number' => PhoneNumber::format($this->phone_number),
            'email' => $this->email,
            // Personal data, shown only to those who manage accounts.
            'passport_number' => $this->when($canSeePersonalData, $this->passport_number),
            'employment_date' => $this->employment_date?->format('Y-m-d'),
            'birth_date' => $this->when($canSeePersonalData, fn () => $this->birth_date?->format('Y-m-d')),
            'is_active' => $this->is_active,
            'equipment_in_custody_count' => $this->when(
                array_key_exists('equipment_in_custody_count', $this->resource->getAttributes()),
                fn () => (int) $this->equipment_in_custody_count,
            ),
            'user' => $this->whenLoaded('user', fn () => $this->user === null ? null : [
                'id' => $this->user->id,
                'username' => $this->user->username,
                'email' => $this->user->email,
                'role' => $this->user->role->value,
                'is_active' => (bool) $this->user->is_active,
            ]),
            'current_project' => $this->whenLoaded('currentProjectAssignment', fn () => $this->currentProjectAssignment === null ? null : [
                'id' => $this->currentProjectAssignment->project->id,
                'name' => $this->currentProjectAssignment->project->name,
            ]),
            // Every site the person works on now (a person may work on several).
            'current_projects' => $this->whenLoaded('currentProjectAssignments', fn () => $this->currentProjectAssignments->map(fn ($assignment) => [
                'id' => $assignment->project->id,
                'name' => $assignment->project->name,
                'project_role' => $assignment->project_role,
                'started_on' => $assignment->started_on?->format('Y-m-d'),
            ])->values()),
            'current_company_location' => $this->whenLoaded('companyLocation', fn () => $this->companyLocation === null ? null : [
                'id' => $this->companyLocation->id,
                'name' => $this->companyLocation->name,
            ]),
            'equipment_in_custody' => EquipmentSummaryResource::collection(
                $this->whenLoaded('equipmentInCustody'),
            ),
            'assigned_sites' => $this->whenLoaded('responsibleProjects', fn () => $this->responsibleProjects
                ->where('is_active', true)
                ->map(fn ($project) => ['id' => $project->id, 'name' => $project->name])
                ->values()),
            'project_assignments' => $this->whenLoaded('projectAssignments', fn () => $this->projectAssignments->map(fn ($assignment) => [
                'id' => $assignment->id,
                'project' => [
                    'id' => $assignment->project->id,
                    'name' => $assignment->project->name,
                ],
                'project_role' => $assignment->project_role,
                'started_on' => $assignment->started_on?->format('Y-m-d'),
                'ended_on' => $assignment->ended_on?->format('Y-m-d'),
            ])->values()),
            // Health cover is personal data too: same audience as the passport.
            'health_insurance_policies' => $this->when($canSeePersonalData, fn () => $this->whenLoaded('insurancePolicies', fn () => $this->insurancePolicies->map(fn ($policy) => [
                'id' => $policy->id,
                'policy_number' => $policy->policy_number,
                'source' => $policy->source,
                'starts_on' => $policy->starts_on?->format('Y-m-d'),
                'ends_on' => $policy->ends_on?->format('Y-m-d'),
                'cancelled_on' => $policy->cancelled_on?->format('Y-m-d'),
                'total_amount' => $policy->total_amount,
            ]))),
        ];
    }
}
