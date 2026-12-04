<?php

use App\Enums\UserRole;
use App\Models\Employee;
use App\Models\EmployeeProjectAssignment;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentMaintenance;
use App\Models\EquipmentProjectAssignment;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(LazilyRefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo('2026-12-04 09:00:00');
    Storage::fake((string) config('filesystems.equipment_images_disk'));
    $this->category = EquipmentCategory::query()->firstWhere('code', 'truck_dumper') ?? EquipmentCategory::factory()->create(['code' => 'truck_dumper']);
    $this->bassam = Project::factory()->create(['name' => 'Bassam']);
    $this->gesco = Project::factory()->create(['name' => 'Gesco']);
    $this->truck = Equipment::factory()->create(['equipment_category_id' => $this->category->id, 'asset_code' => 'A.H-CAM-158']);
    EquipmentProjectAssignment::factory()->for($this->truck)->for($this->bassam)->create(['ended_at' => null]);
});

function breakdownUser(UserRole $role, ?Project $site = null): User
{
    $user = User::factory()->create(['role' => $role, 'must_change_password' => false, 'is_active' => true]);
    $employee = Employee::factory()->create(['user_id' => $user->id]);
    if ($site !== null) {
        EmployeeProjectAssignment::query()->create(['employee_id' => $employee->id, 'project_id' => $site->id, 'project_role' => 'site_manager', 'started_on' => '2026-01-01']);
    }

    return $user;
}

function reportBreakdown($test, array $overrides = [])
{
    return $test->post("/api/v1/equipment/{$test->truck->id}/breakdowns", [
        'description' => 'Fuite hydraulique sur la benne', 'is_stopped' => '1', 'reported_on' => '2026-12-02', ...$overrides,
    ], ['Accept' => 'application/json']);
}

it('lets a Chef de chantier report a breakdown with a photo, and the mechanic take and close it', function () {
    $this->actingAs(breakdownUser(UserRole::SiteManager, $this->bassam), 'web');
    $this->getJson("/api/v1/equipment/{$this->truck->id}")->assertJsonPath('data.has_breakdowns', false)->assertJsonPath('data.has_fuel_logs', false);
    $response = reportBreakdown($this, ['photos' => [UploadedFile::fake()->image('fuite.jpg')]])
        ->assertCreated()
        ->assertJsonPath('data.status', 'reported')
        ->assertJsonPath('data.project.name', 'Bassam')
        ->assertJsonPath('data.days_stopped', 2);
    $id = $response->json('data.id');
    $this->getJson("/api/v1/equipment/{$this->truck->id}")->assertJsonPath('data.has_breakdowns', true);
    $this->get($response->json('data.photos.0.url'))->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
    $this->getJson('/api/v1/breakdowns')->assertJsonCount(1, 'data');
    $this->postJson("/api/v1/breakdowns/{$id}/take")->assertForbidden();
    $this->getJson('/api/v1/equipment')->assertJsonPath('data.0.is_broken_down', true);

    app('auth')->forgetGuards();
    $this->actingAs(breakdownUser(UserRole::Mechanic), 'web');
    $this->postJson("/api/v1/breakdowns/{$id}/take", ['expected_on' => '2026-12-06'])
        ->assertOk()->assertJsonPath('data.status', 'in_progress')->assertJsonPath('data.expected_on', '2026-12-06');
    $this->postJson("/api/v1/breakdowns/{$id}/repair", ['repaired_on' => '2026-12-04', 'repair_description' => 'x', 'intervention_type' => 'mechanical'])
        ->assertUnprocessable()->assertJsonValidationErrors('repairer_name');
    $this->postJson("/api/v1/breakdowns/{$id}/repair", ['repaired_on' => '2026-12-01', 'repair_description' => 'x', 'intervention_type' => 'mechanical'])
        ->assertUnprocessable()->assertJsonValidationErrors('repaired_on');
    $this->postJson("/api/v1/breakdowns/{$id}/repair", ['repaired_on' => '2026-12-04', 'repairer_name' => 'Garage Diallo', 'repair_description' => 'Flexible remplacé', 'intervention_type' => 'mechanical', 'cost' => 75000, 'meter_reading' => 30000])
        ->assertOk()->assertJsonPath('data.status', 'repaired')->assertJsonPath('data.days_stopped', 2)
        ->assertJsonPath('data.repairer', 'Garage Diallo');
    expect(EquipmentMaintenance::query()->sole()->technician_name)->toBe('Garage Diallo');

    $maintenance = EquipmentMaintenance::query()->sole();
    expect($maintenance->from_breakdown)->toBeTrue()
        ->and($maintenance->meter_unit)->toBe('km')
        ->and((float) $maintenance->cost)->toBe(75000.0)
        ->and($maintenance->observations)->toContain('Flexible remplacé');
    $this->postJson("/api/v1/breakdowns/{$id}/take")->assertUnprocessable();
    $this->getJson('/api/v1/equipment')->assertJsonPath('data.0.is_broken_down', false);
});

it('keeps a Chef de chantier to the machines of his own sites', function () {
    $this->actingAs(breakdownUser(UserRole::Manager), 'web');
    $id = reportBreakdown($this)->json('data.id');

    app('auth')->forgetGuards();
    $this->actingAs(breakdownUser(UserRole::SiteManager, $this->gesco), 'web');
    reportBreakdown($this)->assertForbidden();
    $this->getJson('/api/v1/breakdowns')->assertJsonCount(0, 'data');
    $this->getJson("/api/v1/breakdowns/{$id}")->assertForbidden();
    $this->getJson('/api/v1/breakdown-equipment-options')->assertJsonCount(0, 'data');
});

it('refuses reports from a read-only account and files that are not photos', function () {
    $this->actingAs(breakdownUser(UserRole::Viewer), 'web');
    reportBreakdown($this)->assertForbidden();

    app('auth')->forgetGuards();
    $this->actingAs(breakdownUser(UserRole::Mechanic), 'web');
    reportBreakdown($this, ['photos' => [UploadedFile::fake()->create('virus.html', 5, 'text/html')]])->assertUnprocessable()->assertJsonValidationErrors('photos.0');
    reportBreakdown($this, ['reported_on' => '2026-12-09'])->assertUnprocessable()->assertJsonValidationErrors('reported_on');
});

it('does not send a broken-down machine on a transfer, and its repair keeps the planned service', function () {
    EquipmentMaintenance::factory()->for($this->truck)->create(['maintenance_date' => '2026-06-01', 'intervention_type' => 'mechanical', 'next_maintenance_date' => '2026-12-05', 'next_maintenance_engine_hours' => null]);
    $this->actingAs(breakdownUser(UserRole::Manager), 'web');
    $id = reportBreakdown($this)->json('data.id');
    $transfer = $this->postJson('/api/v1/transfers', ['requested_by_name' => 'X', 'to_project_id' => $this->gesco->id, 'equipment_category_id' => $this->category->id])->json('data.id');
    $this->postJson("/api/v1/transfers/{$transfer}/plan", ['equipment_id' => $this->truck->id])->assertUnprocessable()->assertJsonValidationErrors('equipment_id');
    $this->getJson('/api/v1/dashboard')->assertJsonPath('data.priority_actions.0.key', 'breakdowns');

    $this->postJson("/api/v1/breakdowns/{$id}/repair", ['repaired_on' => '2026-12-04', 'repairer_name' => 'Garage Diallo', 'repair_description' => 'Réparé', 'intervention_type' => 'mechanical'])->assertOk();
    $this->getJson('/api/v1/maintenance-warnings')->assertJsonPath('data.0.next_maintenance_date', '2026-12-05');
});

it('makes a stopped machine Défectueux and gives its état back when the last breakdown is repaired', function () {
    $this->actingAs(breakdownUser(UserRole::Manager), 'web');
    $repair = fn (int $id) => $this->postJson("/api/v1/breakdowns/{$id}/repair", ['repaired_on' => '2026-12-04', 'repairer_name' => 'Garage Diallo', 'repair_description' => 'ok', 'intervention_type' => 'mechanical'])->assertOk();

    reportBreakdown($this, ['is_stopped' => '0']);
    expect($this->truck->fresh()->condition)->toBe('good');

    $first = reportBreakdown($this)->json('data.id');
    $second = reportBreakdown($this)->json('data.id');
    expect($this->truck->fresh()->condition)->toBe('defective');

    $repair($first);
    expect($this->truck->fresh()->condition)->toBe('defective');
    $repair($second);
    expect($this->truck->fresh()->condition)->toBe('good');

    // An état chosen by hand meanwhile stays.
    $third = reportBreakdown($this)->json('data.id');
    $this->truck->update(['condition' => 'out_of_service']);
    $repair($third);
    expect($this->truck->fresh()->condition)->toBe('out_of_service');
});
