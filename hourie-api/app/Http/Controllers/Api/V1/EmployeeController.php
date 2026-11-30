<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Employees\StoreEmployeeRequest;
use App\Http\Requests\Employees\UpdateEmployeeRequest;
use App\Http\Resources\EmployeeResource;
use App\Models\CatalogOption;
use App\Models\Employee;
use App\Models\Equipment;
use App\Models\Project;
use App\Models\ProjectChange;
use App\Models\User;
use App\Support\PhoneNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class EmployeeController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $perPage = max(1, min(100, $request->integer('per_page', 10)));
        $employees = Employee::query()
            ->when(
                $request->string('activity')->toString() === 'inactive',
                fn ($query) => $query->where('is_active', false),
                fn ($query) => $query->where('is_active', true),
            )
            ->when($request->filled('search'), function ($query) use ($request): void {
                $search = $request->string('search')->toString();
                $term = '%'.$search.'%';
                $phoneDigits = PhoneNumber::digits($search);
                $query->where(fn ($builder) => $builder->where('name', 'like', $term)
                    ->orWhere('job_title', 'like', $term)
                    ->orWhereIn('job_title', CatalogOption::query()
                        ->select('code')
                        ->where('group', 'employee_job_title')
                        ->where(fn ($catalog) => $catalog->where('label_fr', 'like', $term)->orWhere('label_ar', 'like', $term)))
                    ->orWhere('email', 'like', $term)
                    ->orWhere('phone_number', 'like', $term)
                    ->when(strlen($phoneDigits) >= 3, fn ($phone) => $phone->orWhere('phone_number', 'like', '%'.$phoneDigits.'%'))
                    ->when($request->user()?->role->canManageUsers(), fn ($builder) => $builder->orWhere('passport_number', 'like', $term))
                    ->orWhereHas('user', fn ($user) => $user->where('username', 'like', $term)->orWhere('email', 'like', $term)));
            })
            ->when($request->string('access')->toString() === 'with_access', fn ($query) => $query->whereNotNull('user_id'))
            ->when($request->string('access')->toString() === 'without_access', fn ($query) => $query->whereNull('user_id'))
            ->when($request->filled('role'), fn ($query) => $query->whereHas('user', fn ($user) => $user->where('role', $request->string('role')->toString())))
            ->when($request->filled('job_title'), fn ($query) => $query->where('job_title', $request->string('job_title')->toString()))
            ->when($request->filled('project_id'), fn ($query) => $query->whereHas(
                'currentProjectAssignments',
                fn ($assignment) => $assignment->where('project_id', $request->integer('project_id')),
            ))
            ->when($request->filled('company_location_id'), fn ($query) => $query->where(
                'company_location_id',
                $request->integer('company_location_id'),
            ))
            ->with([
                'user:id,username,email,role,is_active',
                'currentProjectAssignment.project:id,name',
                'currentProjectAssignments.project:id,name',
                'companyLocation:id,name',
            ])
            ->orderBy('name')
            ->paginate($perPage, ['id', 'user_id', 'name', 'job_title', 'phone_number', 'email', 'passport_number', 'employment_date', 'birth_date', 'company_location_id', 'is_active']);

        $employeeIds = $employees->getCollection()->modelKeys();

        $responsibilityCounts = Equipment::query()
            ->where('equipment.is_active', true)
            ->whereIn('equipment.custodian_employee_id', $employeeIds)
            ->selectRaw('equipment.custodian_employee_id as responsible_employee_id, COUNT(equipment.id) as aggregate')
            ->groupBy('equipment.custodian_employee_id')
            ->pluck('aggregate', 'responsible_employee_id');

        $employees->getCollection()->each(fn (Employee $employee) => $employee->setAttribute(
            'equipment_in_custody_count',
            (int) ($responsibilityCounts[$employee->id] ?? 0),
        ));

        return EmployeeResource::collection($employees);
    }

    public function store(StoreEmployeeRequest $request): JsonResponse
    {
        $data = $request->validated();

        $employee = DB::transaction(function () use ($data): Employee {
            $user = null;

            if ($data['create_account']) {
                $user = User::query()->create([
                    'name' => $data['name'],
                    'username' => $this->generateUsername($data['name']),
                    'email' => $data['email'] ?? null,
                    'role' => $data['role'],
                    'password' => $data['password'],
                    'must_change_password' => true,
                ]);
            }

            $employee = Employee::query()->create([
                'user_id' => $user?->id,
                'name' => $data['name'],
                'job_title' => $data['job_title'] ?? 'not_specified',
                'phone_number' => $data['phone_number'] ?? null,
                'email' => $data['email'] ?? null,
                'passport_number' => $data['passport_number'] ?? null,
                'employment_date' => $data['employment_date'] ?? null,
                'birth_date' => $data['birth_date'] ?? null,
                'company_location_id' => $data['company_location_id'] ?? null,
                'is_active' => true,
            ]);

            if (array_key_exists('sites', $data)) {
                $this->syncSites($employee, $data['sites']);
            } elseif (filled($data['project_id'] ?? null)) {
                $employee->projectAssignments()->create([
                    'project_id' => $data['project_id'],
                    'project_role' => $data['project_role'],
                    'started_on' => $data['assignment_started_on'] ?? null,
                    'ended_on' => $data['assignment_ended_on'] ?? null,
                ]);
            }

            return $employee;
        });

        $employee->load([
            'user:id,username,email,role,is_active',
            'currentProjectAssignment.project:id,name',
            'currentProjectAssignments.project:id,name',
            'companyLocation:id,name',
            'projectAssignments.project:id,name,is_active',
        ])->loadCount('equipmentInCustody');

        return (new EmployeeResource($employee))->response()->setStatusCode(201);
    }

    public function show(Employee $employee): EmployeeResource
    {
        $employee->load([
            'user:id,username,email,role,is_active',
            'currentProjectAssignment.project:id,name',
            'currentProjectAssignments.project:id,name',
            'companyLocation:id,name',
            'responsibleProjects:id,name,responsible_employee_id,is_active',
            'projectAssignments.project:id,name,is_active',
            'insurancePolicies' => fn ($query) => $query
                ->where('insurance_type', 'group_health')
                ->orderByDesc('ends_on'),
        ]);
        $equipment = Equipment::query()
            ->where('custodian_employee_id', $employee->id)
            ->where('is_active', true)
            ->with([
                'category',
                'currentLocation.parent',
                'currentLocation.project',
                'currentProjectAssignment.project:id,name',
                'custodian',
                'generatorDetails',
            ])
            ->orderBy('asset_code')
            ->get();
        $employee->setRelation('equipmentInCustody', $equipment);
        $employee->setAttribute('equipment_in_custody_count', $equipment->count());

        return new EmployeeResource($employee);
    }

    public function update(UpdateEmployeeRequest $request, Employee $employee): EmployeeResource
    {
        $data = $request->validated();

        $currentSessionId = $request->hasSession() ? $request->session()->getId() : '';

        DB::transaction(function () use ($data, $employee, $currentSessionId): void {
            $employeeData = [
                'name' => $data['name'],
                'job_title' => $data['job_title'] ?? $employee->job_title,
                'phone_number' => $data['phone_number'] ?? null,
                'email' => $data['email'] ?? null,
                'passport_number' => $data['passport_number'] ?? null,
                'employment_date' => $data['employment_date'] ?? null,
                'birth_date' => $data['birth_date'] ?? null,
            ];

            if (array_key_exists('company_location_id', $data)) {
                $employeeData['company_location_id'] = $data['company_location_id'];
            }

            if (filled($data['project_id'] ?? null) || filled($data['sites'] ?? null)) {
                $employeeData['company_location_id'] = null;
            }

            $employee->update($employeeData);

            // Access switched off: the account stays as it is but can no longer
            // log in, and its open sessions end at once.
            if (! ($data['has_access'] ?? true)) {
                if ($employee->user !== null) {
                    $employee->user->update(['is_active' => false]);
                    DB::table('sessions')->where('user_id', $employee->user_id)->delete();
                }
                $this->syncProjectAssignment($employee, $data);

                return;
            }

            // The username is generated from the name when the account is
            // created, and kept as it is afterwards unless one is given.
            $accountData = [
                'name' => $data['name'],
                'username' => $data['username'] ?? $employee->user?->username ?? $this->generateUsername($data['name']),
                'email' => $data['email'] ?? null,
                'role' => $data['role'] ?? UserRole::Viewer,
            ];

            // Access is only turned back on when the switch says so, and never
            // for someone removed from Personnel: an edit that leaves the
            // switch out keeps the account as it is.
            if (($data['has_access'] ?? null) === true && $employee->is_active) {
                $accountData['is_active'] = true;
            }

            if (filled($data['password'] ?? null)) {
                $accountData['password'] = $data['password'];
                $accountData['must_change_password'] = true;
            }

            if ($employee->user_id !== null) {
                $employee->user->update($accountData);

                // A password reset by an admin must lock out whoever still holds
                // the old one: end the person's sessions (except the admin's own
                // when editing themselves) and invalidate "remember me".
                if (filled($data['password'] ?? null)) {
                    DB::table('sessions')
                        ->where('user_id', $employee->user_id)
                        ->where('id', '!=', $currentSessionId)
                        ->delete();
                    $employee->user->forceFill(['remember_token' => Str::random(60)])->save();
                }
            } elseif (filled($data['password'] ?? null)) {
                $accountData['password'] = $data['password'];
                $accountData['must_change_password'] = true;
                $user = User::query()->create($accountData);
                $employee->update(['user_id' => $user->id]);
            }

            $this->syncProjectAssignment($employee, $data);
        });

        return $this->show($employee->fresh());
    }

    public function destroy(Request $request, Employee $employee): Response
    {
        abort_unless($request->user()->role->canManageUsers(), 403);
        abort_if(
            ! $request->user()->role->canManageManagerAccounts()
            && $employee->user?->role === UserRole::Manager,
            403,
        );
        abort_if($employee->user_id === $request->user()->id, 422, __('users.cannot_delete_self'));

        DB::transaction(function () use ($employee, $request): void {
            $projects = Project::query()
                ->where('responsible_employee_id', $employee->id)
                ->get();

            foreach ($projects as $project) {
                $project->update(['responsible_employee_id' => null]);
                ProjectChange::query()->create([
                    'project_id' => $project->id,
                    'actor_user_id' => $request->user()->id,
                    'action' => 'updated',
                    'previous_values' => ['responsible_employee_id' => $employee->id],
                    'new_values' => ['responsible_employee_id' => null],
                    'occurred_at' => now(),
                ]);
            }

            $employee->equipmentInCustody()->update(['custodian_employee_id' => null]);
            $employee->projectAssignments()->whereNull('ended_on')->update(['ended_on' => today()]);
            $employee->update(['is_active' => false]);
            $employee->user?->update(['is_active' => false]);
        });

        return response()->noContent();
    }

    private function generateUsername(string $name): string
    {
        $base = Str::limit(Str::slug($name, '.'), 44, '');
        $base = $base !== '' ? $base : 'utilisateur';
        $username = $base;
        $suffix = 2;

        while (User::query()->where('username', $username)->exists()) {
            $username = Str::limit($base, 50 - strlen((string) $suffix), '').$suffix;
            $suffix++;
        }

        return $username;
    }

    /**
     * Makes the person's open assignments match the given sites: a site no
     * longer listed is ended today (it stays in the history), a new one is
     * opened, and a kept one gets its role and start date updated.
     *
     * @param  list<array{project_id: int, project_role: string, started_on?: string|null}>  $sites
     */
    private function syncSites(Employee $employee, array $sites): void
    {
        $open = $employee->projectAssignments()->whereNull('ended_on')->get()->keyBy('project_id');
        $wanted = collect($sites)->keyBy(fn (array $site): int => (int) $site['project_id']);

        $open->except($wanted->keys()->all())->each->update(['ended_on' => today()]);

        foreach ($wanted as $projectId => $site) {
            $values = ['project_role' => $site['project_role'], 'started_on' => $site['started_on'] ?? null];
            $current = $open->get($projectId);
            $current !== null
                ? $current->update($values)
                : $employee->projectAssignments()->create(['project_id' => $projectId, ...$values]);
        }
    }

    /** @param array<string, mixed> $data */
    private function syncProjectAssignment(Employee $employee, array $data): void
    {
        if (array_key_exists('sites', $data)) {
            $this->syncSites($employee, $data['sites']);

            return;
        }

        if (! array_key_exists('project_id', $data)) {
            return;
        }

        $current = $employee->projectAssignments()->whereNull('ended_on')->latest('id')->first();
        $projectId = $data['project_id'] ?? null;

        if ($projectId === null) {
            $current?->update(['ended_on' => $data['assignment_ended_on'] ?? today()]);

            return;
        }

        $assignment = [
            'project_id' => $projectId,
            'project_role' => $data['project_role'],
            'started_on' => $data['assignment_started_on'] ?? null,
            'ended_on' => $data['assignment_ended_on'] ?? null,
        ];

        if ($current !== null && $current->project_id === (int) $projectId) {
            $current->update($assignment);

            return;
        }

        $current?->update(['ended_on' => $data['assignment_started_on'] ?? today()]);
        $employee->projectAssignments()->create($assignment);
    }
}
