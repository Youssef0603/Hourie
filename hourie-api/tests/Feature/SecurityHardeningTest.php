<?php

use App\Enums\UserRole;
use App\Models\Employee;
use App\Models\EmployeeProjectAssignment;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentProjectAssignment;
use App\Models\InsurancePolicy;
use App\Models\Project;
use App\Models\TemporaryAdmission;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(LazilyRefreshDatabase::class);

function securityAccount(UserRole $role, ?Project $site = null): User
{
    $user = User::factory()->create(['role' => $role, 'must_change_password' => false, 'is_active' => true]);
    $employee = Employee::factory()->create(['user_id' => $user->id]);
    if ($site !== null) {
        EmployeeProjectAssignment::query()->create(['employee_id' => $employee->id, 'project_id' => $site->id, 'project_role' => 'site_manager', 'started_on' => '2026-01-01']);
    }

    return $user;
}

function securityTruckOn(Project $site, string $brand): Equipment
{
    $category = EquipmentCategory::query()->firstWhere('code', 'truck_dumper')
        ?? EquipmentCategory::factory()->create(['code' => 'truck_dumper']);
    $truck = Equipment::factory()->create(['equipment_category_id' => $category->id, 'brand' => $brand]);
    EquipmentProjectAssignment::factory()->for($truck)->for($site)->create(['ended_at' => null]);

    return $truck;
}

it('hides insurance and customs data of a machine from a Chef de chantier', function () {
    $site = Project::factory()->create();
    $truck = securityTruckOn($site, 'SINOTRUK');
    $policy = InsurancePolicy::query()->create(['insurance_type' => 'equipment', 'policy_number' => 'POL-SECRET', 'starts_on' => '2026-01-01', 'ends_on' => '2027-01-01']);
    $truck->insurancePolicies()->attach($policy);

    $this->actingAs(securityAccount(UserRole::SiteManager, $site), 'web')
        ->getJson("/api/v1/equipment/{$truck->id}")
        ->assertOk()
        ->assertJsonMissingPath('data.insurance_policies')
        ->assertJsonMissingPath('data.temporary_admissions')
        ->assertDontSee('POL-SECRET');

    app('auth')->forgetGuards();
    $this->actingAs(securityAccount(UserRole::EquipmentManager), 'web')
        ->getJson("/api/v1/equipment/{$truck->id}")
        ->assertJsonPath('data.insurance_policies.0.policy_number', 'POL-SECRET');
});

it('gives a Chef de chantier only the brands, counts and people of his own sites to filter with', function () {
    $mine = Project::factory()->create();
    $other = Project::factory()->create();
    securityTruckOn($mine, 'SINOTRUK');
    securityTruckOn($other, 'MERCEDES');
    $chef = securityAccount(UserRole::SiteManager, $mine);
    $colleague = Employee::factory()->create(['name' => 'Koffi Site A']);
    EmployeeProjectAssignment::query()->create(['employee_id' => $colleague->id, 'project_id' => $mine->id, 'project_role' => 'driver', 'started_on' => '2026-01-01']);
    $stranger = Employee::factory()->create(['name' => 'Awa Site B']);
    EmployeeProjectAssignment::query()->create(['employee_id' => $stranger->id, 'project_id' => $other->id, 'project_role' => 'driver', 'started_on' => '2026-01-01']);

    $response = $this->actingAs($chef, 'web')->getJson('/api/v1/equipment-filter-options')->assertOk();

    expect(collect($response->json('data.categories'))->firstWhere('code', 'truck_dumper')['equipment_count'])->toBe(1)
        ->and(collect($response->json('data.employees'))->pluck('name'))->toContain('Koffi Site A')->not->toContain('Awa Site B');
    $response->assertDontSee('MERCEDES');
});

it('shows health cover of a person only to those who manage accounts', function () {
    $person = Employee::factory()->create();
    $policy = InsurancePolicy::query()->create(['insurance_type' => 'group_health', 'policy_number' => 'SANTE-1', 'starts_on' => '2026-01-01', 'ends_on' => '2027-01-01']);
    $person->insurancePolicies()->attach($policy);

    $this->actingAs(securityAccount(UserRole::Viewer), 'web')
        ->getJson("/api/v1/employees/{$person->id}")
        ->assertOk()
        ->assertJsonMissingPath('data.health_insurance_policies')
        ->assertDontSee('SANTE-1');

    app('auth')->forgetGuards();
    $this->actingAs(securityAccount(UserRole::Manager), 'web')
        ->getJson("/api/v1/employees/{$person->id}")
        ->assertJsonPath('data.health_insurance_policies.0.policy_number', 'SANTE-1');
});

it('refuses a customs document that is not really a .pdf, and serves it without caching or type guessing', function () {
    Storage::fake((string) config('filesystems.equipment_documents_disk'));
    $manager = securityAccount(UserRole::Manager);
    $admission = TemporaryAdmission::query()->create(['customs_reference' => 'S3000', 'entered_on' => '2026-01-12', 'created_by_user_id' => $manager->id]);
    $this->actingAs($manager, 'web');

    $this->post("/api/v1/temporary-admissions/{$admission->id}/documents", [
        'document' => UploadedFile::fake()->create('page.html', 10, 'application/pdf'),
        'document_type' => 'invoice',
    ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('document');

    $document = $this->post("/api/v1/temporary-admissions/{$admission->id}/documents", [
        'document' => UploadedFile::fake()->create('at.pdf', 10, 'application/pdf'),
        'document_type' => 'invoice',
    ], ['Accept' => 'application/json'])->assertCreated()->json('data.documents.0');

    $this->get("/api/v1/temporary-admissions/{$admission->id}/documents/{$document['id']}/file")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('Cache-Control', 'no-store, private');
});

it('refuses an import that is not a .xlsx file', function () {
    $this->actingAs(securityAccount(UserRole::Manager), 'web')
        ->post('/api/v1/equipment-imports', ['file' => UploadedFile::fake()->create('inventaire.xlsm', 10, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')], ['Accept' => 'application/json'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('file');
});

it('answers a clear validation error instead of a crash for amounts and texts beyond what the database holds', function () {
    $site = Project::factory()->create();
    $truck = securityTruckOn($site, 'SINOTRUK');
    $this->actingAs(securityAccount(UserRole::Manager), 'web');

    $this->postJson("/api/v1/equipment/{$truck->id}/maintenances", [
        'maintenance_date' => '2026-11-20', 'intervention_type' => 'mechanical', 'cost' => 1e15, 'observations' => str_repeat('a', 5001),
    ])->assertUnprocessable()->assertJsonValidationErrors(['cost', 'observations']);

    $this->postJson("/api/v1/equipment/{$truck->id}/fuel-logs", ['filled_on' => '2026-11-20', 'litres' => 50, 'meter_reading' => 1e11, 'unit_price' => 1e11])
        ->assertUnprocessable()->assertJsonValidationErrors(['meter_reading', 'unit_price']);
});

it('caps the password length at login and refuses unknown accounts like wrong passwords', function () {
    $this->postJson('/api/v1/auth/login', ['login' => 'nobody', 'password' => str_repeat('x', 256)])
        ->assertUnprocessable()->assertJsonValidationErrors('password');

    $this->postJson('/api/v1/auth/login', ['login' => 'nobody', 'password' => 'whatever-password'])
        ->assertUnprocessable()->assertJsonValidationErrors('login');
});
