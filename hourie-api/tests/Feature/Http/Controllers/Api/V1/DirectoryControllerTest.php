<?php

use App\Enums\UserRole;
use App\Models\Employee;
use App\Models\EmployeeProjectAssignment;
use App\Models\Equipment;
use App\Models\EquipmentProjectAssignment;
use App\Models\Location;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

uses(LazilyRefreshDatabase::class);

it('lists sites and personnel for authenticated users', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $project = Project::factory()->create(['name' => 'BASSAM']);
    $employee = Employee::factory()->for($viewer)->create(['name' => 'Jean Responsable']);
    $employee->projectAssignments()->create([
        'project_id' => $project->id,
        'project_role' => 'Chef de chantier',
    ]);

    $this->actingAs($viewer, 'web')->getJson('/api/v1/sites')
        ->assertOk()
        ->assertJsonPath('data.0.name', 'BASSAM')
        ->assertJsonPath('meta.total', 1)
        ->assertJsonMissingPath('data.0.equipment')
        ->assertJsonMissingPath('data.0.changes');
    $this->actingAs($viewer, 'web')->getJson('/api/v1/employees')
        ->assertOk()
        ->assertJsonPath('data.0.name', 'Jean Responsable')
        ->assertJsonPath('data.0.user.username', $viewer->username)
        ->assertJsonPath('data.0.user.email', $viewer->email)
        ->assertJsonPath('data.0.current_project.name', 'BASSAM')
        ->assertJsonPath('meta.total', 1)
        ->assertJsonMissingPath('data.0.equipment_in_custody')
        ->assertJsonMissingPath('data.0.assigned_sites')
        ->assertJsonMissingPath('data.0.health_insurance_policies');
});

it('filters personnel by current site or company location', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $project = Project::factory()->create(['name' => 'BASSAM']);
    $bureau = Location::factory()->create([
        'project_id' => null,
        'parent_id' => null,
        'name' => 'BUREAU',
        'location_type' => 'company_location',
        'is_active' => true,
    ]);
    $siteEmployee = Employee::factory()->create(['name' => 'Employé Bassam']);
    $siteEmployee->projectAssignments()->create([
        'project_id' => $project->id,
        'project_role' => 'Chef de chantier',
    ]);
    Employee::factory()->create([
        'name' => 'Employé Bureau',
        'company_location_id' => $bureau->id,
    ]);

    $this->actingAs($viewer, 'web')
        ->getJson('/api/v1/employees?project_id='.$project->id)
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.name', 'Employé Bassam');

    $this->actingAs($viewer, 'web')
        ->getJson('/api/v1/employees?company_location_id='.$bureau->id)
        ->assertOk()
        ->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.name', 'Employé Bureau');
});

it('prevents viewers from adding sites', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);

    $this->actingAs($viewer, 'web')->postJson('/api/v1/sites', ['name' => 'SAN PEDRO'])
        ->assertForbidden();
});

it('allows CMS managers to add sites', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $responsible = Employee::factory()->create();

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/sites', [
        'name' => 'ABIDJAN NORD',
        'code' => '821',
        'status' => 'active',
        'responsible_employee_id' => $responsible->id,
        'locations' => ['BASE'],
    ])->assertCreated()
        ->assertJsonPath('data.code', '821');

    $this->assertDatabaseHas('projects', ['name' => 'ABIDJAN NORD', 'code' => '821']);
});

it('requires unique numeric site cost codes', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    Project::factory()->create(['code' => '815']);

    $payload = [
        'name' => 'NOUVEAU SITE',
        'status' => 'active',
        'locations' => [],
    ];

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/sites', [...$payload, 'code' => '815'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['code']);

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/sites', [...$payload, 'code' => 'BASSAM'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['code']);
});

it('allows CMS managers to add a site without physical locations', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/sites', [
        'name' => 'YOPOUGON',
        'status' => 'active',
        'locations' => [],
    ])->assertCreated()
        ->assertJsonPath('data.name', 'YOPOUGON');

    $site = Project::query()->where('name', 'YOPOUGON')->firstOrFail();
    expect($site->locations()->whereNotNull('parent_id')->count())->toBe(0);
});

it('gives system managers the same account-management permissions as managers', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Awa Koné',
        'phone_number' => '+225 07 08 09 10 11',
        'email' => null,
        'role' => 'viewer',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertCreated()
        ->assertJsonPath('data.user.username', 'awa.kone')
        ->assertJsonPath('data.user.role', 'viewer');

    $this->assertDatabaseHas('users', [
        'username' => 'awa.kone',
        'role' => 'viewer',
    ]);

    $this->actingAs($cmsManager, 'web')->getJson('/api/v1/auth/user')
        ->assertOk()
        ->assertJsonPath('data.permissions.manage_users', true)
        ->assertJsonPath('data.permissions.manage_manager_accounts', true)
        ->assertJsonPath('data.permissions.delete_equipment', true)
        ->assertJsonPath('data.permissions.delete_maintenance', true);
});

it('creates personnel without a system account when requested', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);

    $response = $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Kouamé Adou',
        'phone_number' => '+225 07 00 00 00 00',
        'passport_number' => 'CI-70001',
        'employment_date' => '2024-01-15',
        'create_account' => false,
    ])->assertCreated()
        ->assertJsonPath('data.name', 'Kouamé Adou')
        ->assertJsonPath('data.user', null);

    $this->assertDatabaseHas('employees', [
        'id' => $response->json('data.id'),
        'user_id' => null,
        'passport_number' => 'CI-70001',
    ]);
    expect(User::query()->count())->toBe(1);
});

it('stores and updates personnel passport and employment information', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);

    $response = $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Mariam Kouassi',
        'job_title' => 'accountant',
        'phone_number' => null,
        'passport_number' => ' ci-45879 ',
        'employment_date' => '2026-01-15',
        'email' => null,
        'role' => 'viewer',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertCreated()
        ->assertJsonPath('data.job_title', 'accountant')
        ->assertJsonPath('data.passport_number', 'CI-45879')
        ->assertJsonPath('data.employment_date', '2026-01-15');

    $employeeId = $response->json('data.id');
    $employee = Employee::query()->findOrFail($employeeId);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employeeId}", [
        'name' => 'Mariam Kouassi',
        'job_title' => 'software_engineer',
        'phone_number' => null,
        'passport_number' => 'CI-90001',
        'employment_date' => '2026-02-01',
        'username' => $employee->user->username,
        'email' => null,
        'role' => 'viewer',
        'password' => null,
        'password_confirmation' => null,
    ])->assertOk()
        ->assertJsonPath('data.job_title', 'software_engineer')
        ->assertJsonPath('data.passport_number', 'CI-90001')
        ->assertJsonPath('data.employment_date', '2026-02-01');

    $this->assertDatabaseHas('employees', [
        'id' => $employeeId,
        'job_title' => 'software_engineer',
        'passport_number' => 'CI-90001',
    ]);
    expect($employee->fresh()->employment_date?->toDateString())->toBe('2026-02-01');
});

it('optionally assigns new personnel to a chantier with a project function', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $project = Project::factory()->create(['name' => 'CHANTIER GESCO', 'is_active' => true]);

    $response = $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Jean Kouadio',
        'job_title' => 'civil_engineer',
        'project_id' => $project->id,
        'project_role' => 'Ingénieur de chantier',
        'assignment_started_on' => '2026-10-01',
        'assignment_ended_on' => null,
        'create_account' => false,
    ])->assertCreated()
        ->assertJsonPath('data.job_title', 'civil_engineer')
        ->assertJsonPath('data.project_assignments.0.project.id', $project->id)
        ->assertJsonPath('data.project_assignments.0.project_role', 'Ingénieur de chantier')
        ->assertJsonPath('data.project_assignments.0.started_on', '2026-10-01')
        ->assertJsonPath('data.project_assignments.0.ended_on', null);

    $this->assertDatabaseHas('employee_project_assignments', [
        'employee_id' => $response->json('data.id'),
        'project_id' => $project->id,
        'project_role' => 'Ingénieur de chantier',
        'ended_on' => null,
    ]);

    $nextProject = Project::factory()->create(['name' => 'CHANTIER BASSAM', 'is_active' => true]);
    $this->actingAs($manager, 'web')->patchJson('/api/v1/employees/'.$response->json('data.id'), [
        'name' => 'Jean Kouadio',
        'job_title' => 'civil_engineer',
        'project_id' => $nextProject->id,
        'project_role' => 'Conducteur de travaux',
        'assignment_started_on' => '2026-11-01',
        'assignment_ended_on' => null,
    ])->assertOk()
        ->assertJsonPath('data.project_assignments.0.project.id', $nextProject->id)
        ->assertJsonPath('data.project_assignments.0.project_role', 'Conducteur de travaux');

    $this->assertDatabaseHas('employee_project_assignments', [
        'employee_id' => $response->json('data.id'),
        'project_id' => $project->id,
        'ended_on' => '2026-11-01 00:00:00',
    ]);
});

it('assigns personnel to an internal company location without creating a site assignment', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $garage = Location::factory()->create([
        'project_id' => null,
        'parent_id' => null,
        'name' => 'GARAGE',
        'location_type' => 'company_location',
        'is_active' => true,
    ]);

    $response = $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Responsable Garage',
        'job_title' => 'garage',
        'company_location_id' => $garage->id,
        'create_account' => false,
    ])->assertCreated()
        ->assertJsonPath('data.current_project', null)
        ->assertJsonPath('data.current_company_location.id', $garage->id)
        ->assertJsonPath('data.current_company_location.name', 'GARAGE');

    $employeeId = $response->json('data.id');
    $this->assertDatabaseHas('employees', [
        'id' => $employeeId,
        'company_location_id' => $garage->id,
    ]);
    $this->assertDatabaseMissing('employee_project_assignments', [
        'employee_id' => $employeeId,
    ]);
});

it('rejects duplicate passport numbers and future employment dates', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    Employee::factory()->create(['passport_number' => 'CI-45879']);

    $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Mariam Kouassi',
        'phone_number' => null,
        'passport_number' => 'ci-45879',
        'employment_date' => '2999-01-01',
        'email' => null,
        'role' => 'viewer',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['passport_number', 'employment_date']);
});

it('allows CMS managers to edit and remove non-manager personnel accounts', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $account = User::factory()->create(['role' => UserRole::Viewer]);
    $employee = Employee::factory()->for($account)->create(['name' => 'Ancien nom']);

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/employees/{$employee->id}", [
        'name' => 'Nouveau nom',
        'phone_number' => null,
        'username' => $account->username,
        'email' => $account->email,
        'role' => 'viewer',
        'password' => null,
        'password_confirmation' => null,
    ])->assertOk()
        ->assertJsonPath('data.name', 'Nouveau nom')
        ->assertJsonPath('data.user.role', 'viewer');

    $this->actingAs($cmsManager, 'web')
        ->deleteJson("/api/v1/employees/{$employee->id}")
        ->assertNoContent();

    expect($employee->fresh()->is_active)->toBeFalse();
    expect($account->fresh()->is_active)->toBeFalse();
});

it('allows system managers to create and promote manager accounts', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $viewerAccount = User::factory()->create(['role' => UserRole::Viewer]);
    $viewerEmployee = Employee::factory()->for($viewerAccount)->create();

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Manager autorisé',
        'phone_number' => null,
        'email' => null,
        'role' => 'manager',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertCreated()
        ->assertJsonPath('data.user.role', 'manager');

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/employees/{$viewerEmployee->id}", [
        'name' => $viewerEmployee->name,
        'phone_number' => null,
        'username' => $viewerAccount->username,
        'email' => $viewerAccount->email,
        'role' => 'manager',
        'password' => null,
        'password_confirmation' => null,
    ])->assertOk()
        ->assertJsonPath('data.user.role', 'manager');

    expect($viewerAccount->fresh()->role)->toBe(UserRole::Manager);
    $this->assertDatabaseHas('users', ['name' => 'Manager autorisé', 'role' => 'manager']);
});

it('allows system managers to modify and remove an existing manager', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $managerAccount = User::factory()->create(['role' => UserRole::Manager]);
    $managerEmployee = Employee::factory()->for($managerAccount)->create();

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/employees/{$managerEmployee->id}", [
        'name' => 'Nom modifié',
        'phone_number' => null,
        'username' => $managerAccount->username,
        'email' => $managerAccount->email,
        'role' => 'viewer',
        'password' => null,
        'password_confirmation' => null,
    ])->assertOk()
        ->assertJsonPath('data.name', 'Nom modifié')
        ->assertJsonPath('data.user.role', 'viewer');

    $this->actingAs($cmsManager, 'web')
        ->deleteJson("/api/v1/employees/{$managerEmployee->id}")
        ->assertNoContent();

    expect($managerEmployee->fresh()->is_active)->toBeFalse();
    expect($managerAccount->fresh()->role)->toBe(UserRole::Viewer)
        ->and($managerAccount->fresh()->is_active)->toBeFalse();
});

it('shows a site with its locations and current equipment inventory', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $site = Project::factory()->create(['name' => 'BASSAM']);
    $equipment = Equipment::factory()->create(['asset_code' => 'A.H-001']);
    EquipmentProjectAssignment::factory()->create([
        'project_id' => $site->id,
        'equipment_id' => $equipment->id,
        'ended_at' => null,
    ]);

    $this->actingAs($viewer, 'web')->getJson("/api/v1/sites/{$site->id}")
        ->assertOk()
        ->assertJsonPath('data.name', 'BASSAM')
        ->assertJsonPath('data.equipment.0.asset_code', 'A.H-001');
});

it('shows personnel details with their assigned equipment', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $employee = Employee::factory()->for($viewer)->create([
        'name' => 'Jean Responsable',
        'phone_number' => '+225 01 02 03 04 05',
    ]);
    Equipment::factory()->create([
        'asset_code' => 'A.H-010',
        'custodian_employee_id' => $employee->id,
    ]);

    $this->actingAs($viewer, 'web')->getJson("/api/v1/employees/{$employee->id}")
        ->assertOk()
        ->assertJsonPath('data.name', 'Jean Responsable')
        ->assertJsonPath('data.phone_number', '+225 01 02 03 04 05')
        ->assertJsonPath('data.user.username', $viewer->username)
        ->assertJsonPath('data.user.email', $viewer->email)
        ->assertJsonPath('data.equipment_in_custody_count', 1)
        ->assertJsonPath('data.equipment_in_custody.0.asset_code', 'A.H-010');
});

it('allows managers to update personnel and their login account', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $account = User::factory()->create(['role' => UserRole::Viewer]);
    $employee = Employee::factory()->for($account)->create(['name' => 'Ancien nom']);
    $originalPassword = $account->password;

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", [
        'name' => 'Nouveau nom',
        'phone_number' => '+225 05 06 07 08 09',
        'username' => 'nouveau.nom',
        'email' => 'nouveau@hourie.ci',
        'role' => 'viewer',
        'password' => null,
        'password_confirmation' => null,
    ])->assertOk()
        ->assertJsonPath('data.name', 'Nouveau nom')
        ->assertJsonPath('data.user.username', 'nouveau.nom')
        ->assertJsonPath('data.user.email', 'nouveau@hourie.ci')
        ->assertJsonPath('data.user.role', 'viewer');

    $account->refresh();
    expect($account->password)->toBe($originalPassword);
    $this->assertDatabaseHas('employees', [
        'id' => $employee->id,
        'name' => 'Nouveau nom',
        'phone_number' => '+2250506070809',
    ]);
});

it('hashes passwords changed by a manager from the personnel panel', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $account = User::factory()->create(['role' => UserRole::Viewer]);
    $employee = Employee::factory()->for($account)->create();

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", [
        'name' => $employee->name,
        'username' => $account->username,
        'email' => $account->email,
        'role' => $account->role->value,
        'password' => 'Updated-password-2026',
        'password_confirmation' => 'Updated-password-2026',
    ])->assertOk();

    $account->refresh();

    expect($account->password)
        ->not->toBe('Updated-password-2026')
        ->and(Hash::check('Updated-password-2026', $account->password))->toBeTrue()
        ->and($account->must_change_password)->toBeTrue();
});

it('allows managers to add sites and personnel', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $responsible = Employee::factory()->create(['name' => 'Responsable SAN PEDRO']);
    $this->actingAs($manager, 'web')->postJson('/api/v1/sites', [
        'name' => 'SAN PEDRO',
        'status' => 'active',
        'responsible_employee_id' => $responsible->id,
        'address' => 'Zone industrielle, San Pedro',
        'start_date' => '2026-10-01',
        'expected_end_date' => '2027-09-30',
        'notes' => 'Nouveau chantier portuaire.',
        'locations' => ['BASE', 'CENTRALE'],
    ])->assertCreated()
        ->assertJsonPath('data.address', 'Zone industrielle, San Pedro')
        ->assertJsonPath('data.responsible.id', $responsible->id)
        ->assertJsonPath('data.changes.0.actor.name', $manager->name)
        ->assertJsonPath('data.changes.0.action', 'created')
        ->assertJsonFragment(['name' => 'BASE', 'location_type' => 'project_area'])
        ->assertJsonFragment(['name' => 'CENTRALE', 'location_type' => 'project_area']);

    $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Awa Koné',
        'phone_number' => '+225 07 08 09 10 11',
        'email' => null,
        'role' => 'viewer',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertCreated()
        ->assertJsonPath('data.name', 'Awa Koné')
        ->assertJsonPath('data.phone_number', '+225 07 08 09 10 11')
        ->assertJsonPath('data.user.username', 'awa.kone')
        ->assertJsonPath('data.user.email', null)
        ->assertJsonPath('data.user.role', 'viewer')
        ->assertJsonPath('data.equipment_in_custody_count', 0);

    $account = User::query()->where('username', 'awa.kone')->firstOrFail();

    expect(Hash::check('Temporary-2026', $account->password))->toBeTrue();
    expect($account->must_change_password)->toBeTrue();
    $this->assertDatabaseHas('employees', ['user_id' => $account->id, 'name' => 'Awa Koné']);

    $this->app['auth']->guard('web')->logout();
    $this->app['auth']->forgetGuards();
    $this->withHeader('Origin', 'http://localhost:5173')
        ->postJson('/api/v1/auth/login', [
            'login' => 'awa.kone',
            'password' => 'Temporary-2026',
        ])
        ->assertOk()
        ->assertJsonPath('data.id', $account->id)
        ->assertJsonPath('data.role', 'viewer');
});

it('adds a numeric suffix when the generated username already exists', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    User::factory()->create(['username' => 'awa.kone']);

    $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Awa Koné',
        'phone_number' => null,
        'email' => null,
        'role' => 'viewer',
        'password' => 'Temporary-2026',
        'password_confirmation' => 'Temporary-2026',
    ])->assertCreated()
        ->assertJsonPath('data.user.username', 'awa.kone2');

    $this->assertDatabaseHas('users', [
        'username' => 'awa.kone2',
        'email' => null,
    ]);
});

it('allows managers to remove personnel and disables their login', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $account = User::factory()->create(['role' => UserRole::Viewer]);
    $employee = Employee::factory()->for($account)->create();
    $equipment = Equipment::factory()->create(['custodian_employee_id' => $employee->id]);

    $this->actingAs($manager, 'web')
        ->deleteJson("/api/v1/employees/{$employee->id}")
        ->assertNoContent();

    expect($employee->fresh()->is_active)->toBeFalse();
    expect($account->fresh()->is_active)->toBeFalse();
    expect($equipment->fresh()->custodian_employee_id)->toBeNull();
});

it('returns 422 when a manager tries to remove their own personnel account', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $employee = Employee::factory()->for($manager)->create();

    $this->actingAs($manager, 'web')
        ->deleteJson("/api/v1/employees/{$employee->id}")
        ->assertUnprocessable();

    expect($employee->fresh()->is_active)->toBeTrue();
});

it('allows CMS managers to remove a site without deleting its generators', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $site = Project::factory()->create();
    $location = Location::factory()->for($site)->create();
    $equipment = Equipment::factory()->for($location, 'currentLocation')->create();
    $assignment = EquipmentProjectAssignment::factory()->for($equipment)->for($site)->create(['ended_at' => null]);

    $this->actingAs($cmsManager, 'web')
        ->deleteJson("/api/v1/sites/{$site->id}")
        ->assertNoContent();

    expect($site->fresh()->is_active)->toBeFalse();
    expect($location->fresh()->is_active)->toBeFalse();
    expect($equipment->fresh()->current_location_id)->toBeNull();
    expect($assignment->fresh()->ended_at)->not->toBeNull();
    $this->assertDatabaseHas('equipment', ['id' => $equipment->id]);
    $this->assertDatabaseHas('project_changes', [
        'project_id' => $site->id,
        'actor_user_id' => $cmsManager->id,
        'action' => 'archived',
    ]);
});

it('takes the staff off a site and clears its responsable when the site is removed', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $responsable = Employee::factory()->create();
    $site = Project::factory()->create(['responsible_employee_id' => $responsable->id]);
    $otherSite = Project::factory()->create();
    $worker = Employee::factory()->create();
    $onSite = EmployeeProjectAssignment::query()->create(['employee_id' => $worker->id, 'project_id' => $site->id, 'project_role' => 'Chef de chantier', 'started_on' => '2026-01-05']);
    $elsewhere = EmployeeProjectAssignment::query()->create(['employee_id' => $worker->id, 'project_id' => $otherSite->id, 'project_role' => 'Chef de chantier', 'started_on' => '2026-01-05']);

    $this->actingAs($cmsManager, 'web')
        ->deleteJson("/api/v1/sites/{$site->id}")
        ->assertNoContent();

    expect($site->fresh()->responsible_employee_id)->toBeNull();
    expect($onSite->fresh()->ended_on?->toDateString())->toBe(today()->toDateString());
    expect($elsewhere->fresh()->ended_on)->toBeNull();
});

it('allows a site name to be reused after the prior site was archived', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    Project::factory()->create(['name' => 'Bingerville', 'is_active' => false]);
    $site = Project::factory()->create(['name' => 'Bengerville', 'status' => 'active']);
    $parent = Location::factory()->for($site)->create(['parent_id' => null, 'location_type' => 'project_site']);
    $location = Location::factory()->for($site)->create(['parent_id' => $parent->id, 'name' => 'BASE']);

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/sites/{$site->id}", [
        'name' => 'Bingerville',
        'status' => 'active',
        'locations' => [
            ['id' => $location->id, 'name' => 'BASE'],
        ],
    ])->assertOk()
        ->assertJsonPath('data.name', 'Bingerville');
});

it('allows CMS managers to edit a site, its locations, and records the actor', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $responsible = Employee::factory()->create(['name' => 'Responsable chantier']);
    $site = Project::factory()->create(['name' => 'Ancien site', 'status' => 'active']);
    $parent = Location::factory()->for($site)->create(['parent_id' => null, 'location_type' => 'project_site']);
    $retained = Location::factory()->for($site)->create(['parent_id' => $parent->id, 'name' => 'BASE']);
    $removed = Location::factory()->for($site)->create(['parent_id' => $parent->id, 'name' => 'ATELIER']);
    $equipment = Equipment::factory()->for($removed, 'currentLocation')->create();

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/sites/{$site->id}", [
        'name' => 'Nouveau site',
        'status' => 'on_hold',
        'responsible_employee_id' => $responsible->id,
        'address' => 'Zone 4',
        'start_date' => '2026-09-01',
        'expected_end_date' => '2027-09-01',
        'notes' => 'Planning mis à jour.',
        'locations' => [
            ['id' => $retained->id, 'name' => 'BASE PRINCIPALE'],
            ['id' => null, 'name' => 'CENTRALE'],
        ],
    ])->assertOk()
        ->assertJsonPath('data.name', 'Nouveau site')
        ->assertJsonPath('data.status', 'on_hold')
        ->assertJsonPath('data.responsible.id', $responsible->id)
        ->assertJsonPath('data.changes.0.action', 'updated')
        ->assertJsonPath('data.changes.0.actor.id', $cmsManager->id);

    expect($removed->fresh()->is_active)->toBeFalse();
    expect($equipment->fresh()->current_location_id)->toBeNull();
    $this->assertDatabaseHas('locations', ['id' => $retained->id, 'name' => 'BASE PRINCIPALE', 'is_active' => true]);
    $this->assertDatabaseHas('locations', ['project_id' => $site->id, 'name' => 'CENTRALE', 'is_active' => true]);
});

it('does not count a site manager as equipment custodian', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $responsible = Employee::factory()->create(['name' => 'Responsable BASSAM']);
    $site = Project::factory()->create(['responsible_employee_id' => $responsible->id]);
    $equipment = Equipment::factory()->create(['asset_code' => 'GEN-SITE', 'custodian_employee_id' => null]);
    EquipmentProjectAssignment::factory()->for($equipment)->for($site)->create(['ended_at' => null]);

    $this->actingAs($viewer, 'web')->getJson('/api/v1/employees')
        ->assertOk()
        ->assertJsonFragment([
            'id' => $responsible->id,
            'equipment_in_custody_count' => 0,
        ]);

    $this->actingAs($viewer, 'web')->getJson("/api/v1/employees/{$responsible->id}")
        ->assertOk()
        ->assertJsonPath('data.equipment_in_custody_count', 0)
        ->assertJsonCount(0, 'data.equipment_in_custody')
        ->assertJsonPath('data.assigned_sites.0.id', $site->id)
        ->assertJsonPath('data.assigned_sites.0.name', $site->name);
});

it('requires an active employee as the site responsible', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $inactiveEmployee = Employee::factory()->create(['is_active' => false]);

    $this->actingAs($cmsManager, 'web')->postJson('/api/v1/sites', [
        'name' => 'SITE SANS RESPONSABLE',
        'status' => 'active',
        'responsible_employee_id' => $inactiveEmployee->id,
        'locations' => ['BASE'],
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['responsible_employee_id'])
        ->assertJsonPath('errors.responsible_employee_id.0', 'La valeur sélectionnée pour responsable du chantier est invalide.');
});

it('cuts a person’s access from the edit form and restores it, logging them out at once', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $user = User::factory()->create(['role' => UserRole::Viewer, 'username' => 'awa.kone', 'is_active' => true]);
    $employee = Employee::factory()->for($user)->create(['name' => 'Awa Koné']);
    DB::table('sessions')->insert(['id' => 'open-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Awa Koné', 'has_access' => false])
        ->assertOk()
        ->assertJsonPath('data.user.is_active', false)
        ->assertJsonPath('data.user.username', 'awa.kone');

    expect($user->fresh()->is_active)->toBeFalse()
        ->and(DB::table('sessions')->where('user_id', $user->id)->exists())->toBeFalse();

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Awa Koné', 'has_access' => true, 'username' => 'awa.kone', 'role' => 'viewer'])
        ->assertOk()
        ->assertJsonPath('data.user.is_active', true);
    expect($user->fresh()->is_active)->toBeTrue();
});

it('refuses to cut one’s own access', function () {
    $cmsManager = User::factory()->create(['role' => UserRole::CmsManager]);
    $self = Employee::factory()->for($cmsManager)->create(['name' => 'Moi']);

    $this->actingAs($cmsManager, 'web')->patchJson("/api/v1/employees/{$self->id}", ['name' => 'Moi', 'has_access' => false])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('has_access');
    expect($cmsManager->fresh()->is_active)->toBeTrue();
});

it('blocks an account whose access was cut', function () {
    $user = User::factory()->create(['role' => UserRole::Viewer, 'is_active' => false]);

    $this->actingAs($user, 'web')->getJson('/api/v1/employees')->assertUnauthorized();
});

it('generates the username when access is turned on from the edit form', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $employee = Employee::factory()->create(['name' => 'Awa Koné', 'user_id' => null]);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Awa Koné', 'has_access' => true, 'role' => 'viewer'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('password');

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", [
        'name' => 'Awa Koné',
        'has_access' => true,
        'role' => 'viewer',
        'password' => 'Very-Secure-Pass-2026',
        'password_confirmation' => 'Very-Secure-Pass-2026',
    ])
        ->assertOk()
        ->assertJsonPath('data.user.username', 'awa.kone')
        ->assertJsonPath('data.user.is_active', true);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Awa Koné Traoré', 'has_access' => true, 'role' => 'viewer'])
        ->assertOk()
        ->assertJsonPath('data.user.username', 'awa.kone');
});

it('no longer accepts the generator manager role for an account', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);

    $this->actingAs($manager, 'web')->postJson('/api/v1/employees', [
        'name' => 'Jean Groupes',
        'job_title' => 'not_specified',
        'create_account' => true,
        'role' => 'generator_manager',
        'password' => 'Very-Secure-Pass-2026',
        'password_confirmation' => 'Very-Secure-Pass-2026',
    ])->assertUnprocessable()->assertJsonValidationErrors('role');
});

it('leaves a cut access off when an edit does not send the switch', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $user = User::factory()->create(['role' => UserRole::Viewer, 'username' => 'cut.user', 'is_active' => false]);
    $employee = Employee::factory()->for($user)->create(['name' => 'Cut User']);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Cut User Renamed', 'username' => 'cut.user', 'role' => 'viewer'])
        ->assertOk();

    expect($user->fresh()->is_active)->toBeFalse();
});

it('never turns access back on for someone removed from Personnel', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $user = User::factory()->create(['role' => UserRole::Viewer, 'username' => 'gone.user', 'is_active' => false]);
    $employee = Employee::factory()->for($user)->create(['name' => 'Gone User', 'is_active' => false]);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", ['name' => 'Gone User', 'has_access' => true, 'username' => 'gone.user', 'role' => 'viewer'])
        ->assertOk();

    expect($user->fresh()->is_active)->toBeFalse();
});

it('logs a person out everywhere when an admin resets their password', function () {
    $manager = User::factory()->create(['role' => UserRole::Manager]);
    $user = User::factory()->create(['role' => UserRole::Viewer, 'username' => 'reset.user', 'remember_token' => 'old-remember-token']);
    $employee = Employee::factory()->for($user)->create(['name' => 'Reset User']);
    DB::table('sessions')->insert(['id' => 'stolen-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);

    $this->actingAs($manager, 'web')->patchJson("/api/v1/employees/{$employee->id}", [
        'name' => 'Reset User',
        'has_access' => true,
        'username' => 'reset.user',
        'role' => 'viewer',
        'password' => 'Brand-New-Password-2026',
        'password_confirmation' => 'Brand-New-Password-2026',
    ])->assertOk();

    expect(DB::table('sessions')->where('user_id', $user->id)->exists())->toBeFalse()
        ->and($user->fresh()->remember_token)->not->toBe('old-remember-token');
});

it('hides passport numbers and birth dates from viewers', function () {
    $employee = Employee::factory()->create(['name' => 'Private Person', 'passport_number' => 'P1234567', 'birth_date' => '1990-05-01']);

    $this->actingAs(User::factory()->create(['role' => UserRole::Viewer]), 'web')
        ->getJson("/api/v1/employees/{$employee->id}")
        ->assertOk()
        ->assertJsonMissingPath('data.passport_number')
        ->assertJsonMissingPath('data.birth_date');

    $this->getJson('/api/v1/employees?search=P1234567')->assertOk()->assertJsonCount(0, 'data');
});

it('shows passport numbers and birth dates to account managers', function () {
    $employee = Employee::factory()->create(['name' => 'Private Person', 'passport_number' => 'P1234567', 'birth_date' => '1990-05-01']);

    $this->actingAs(User::factory()->create(['role' => UserRole::Manager]), 'web')
        ->getJson("/api/v1/employees/{$employee->id}")
        ->assertOk()
        ->assertJsonPath('data.passport_number', 'P1234567')
        ->assertJsonPath('data.birth_date', '1990-05-01');
});
