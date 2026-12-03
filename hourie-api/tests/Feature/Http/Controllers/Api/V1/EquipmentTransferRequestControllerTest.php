<?php

use App\Enums\UserRole;
use App\Models\Employee;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentFuelLog;
use App\Models\EquipmentProjectAssignment;
use App\Models\Location;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo('2026-12-01 09:00:00');
    $this->crane = EquipmentCategory::query()->firstWhere('code', 'tower_crane') ?? EquipmentCategory::factory()->create(['code' => 'tower_crane', 'name' => 'Grues']);
    $this->gesco = Project::factory()->create(['name' => 'Gesco']);
    $this->bassam = Project::factory()->create(['name' => 'Bassam']);
    $this->machine = Equipment::factory()->create(['equipment_category_id' => $this->crane->id, 'asset_code' => 'A.H-GR-007']);
    EquipmentProjectAssignment::factory()->for($this->machine)->for($this->gesco)->create(['ended_at' => null]);
    $this->logistics = User::factory()->create(['role' => UserRole::EquipmentManager, 'must_change_password' => false, 'is_active' => true]);
});

function requestCrane($test, array $overrides = []): int
{
    return $test->actingAs($test->logistics, 'web')->postJson('/api/v1/transfers', [
        'requested_by_name' => 'Ing. Kouassi',
        'to_project_id' => $test->bassam->id,
        'equipment_category_id' => $test->crane->id,
        'needed_on' => '2026-12-10',
        ...$overrides,
    ])->assertCreated()->json('data.id');
}

it('records a phone request, plans a machine, follows it out and moves it only on arrival', function () {
    $location = Location::factory()->create(['project_id' => $this->bassam->id, 'name' => 'Zone nord']);
    $id = requestCrane($this, ['to_location_id' => $location->id]);
    $this->getJson("/api/v1/transfers/{$id}")
        ->assertJsonPath('data.status', 'requested')
        ->assertJsonPath('data.reference', sprintf('TR-%04d', $id))
        ->assertJsonPath('data.requested_by', 'Ing. Kouassi');

    $this->postJson("/api/v1/transfers/{$id}/plan", ['equipment_id' => $this->machine->id, 'planned_on' => '2026-12-09'])
        ->assertOk()
        ->assertJsonPath('data.status', 'planned')
        ->assertJsonPath('data.from_project.name', 'Gesco')
        ->assertJsonPath('data.equipment.asset_code', 'A.H-GR-007')
        ->assertJsonPath('data.meter_unit', 'hours');

    $this->postJson("/api/v1/transfers/{$id}/depart", ['departed_on' => '2026-12-02', 'departure_reading' => 1520])
        ->assertOk()
        ->assertJsonPath('data.status', 'in_transit');
    expect($this->machine->fresh()->currentProjectId())->toBe($this->gesco->id);

    $this->postJson("/api/v1/transfers/{$id}/receive", ['arrived_on' => '2026-12-03', 'arrival_condition' => 'ok', 'arrival_reading' => 1521])
        ->assertOk()
        ->assertJsonPath('data.status', 'received')
        ->assertJsonPath('data.departure_confirmed', true);

    $machine = $this->machine->fresh();
    expect($machine->currentProjectId())->toBe($this->bassam->id)
        ->and($machine->current_location_id)->toBe($location->id);

    $history = $this->getJson("/api/v1/equipment/{$this->machine->id}")->json('data.changes');
    expect(collect($history)->firstWhere('source', 'transfer'))
        ->toMatchArray(['transfer_id' => $id, 'can_remove' => false]);
    $this->getJson("/api/v1/transfers/{$id}")->assertJsonCount(4, 'data.events');
});

it('closes the transfer on arrival even when nobody confirmed the departure', function () {
    $id = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$id}/plan", ['equipment_id' => $this->machine->id]);

    $this->postJson("/api/v1/transfers/{$id}/receive", ['arrived_on' => '2026-12-03', 'arrival_condition' => 'damaged'])
        ->assertUnprocessable()->assertJsonValidationErrors('note');
    $this->postJson("/api/v1/transfers/{$id}/receive", ['arrived_on' => '2026-12-03', 'arrival_condition' => 'damaged', 'note' => 'Rétroviseur cassé'])
        ->assertOk()
        ->assertJsonPath('data.status', 'received')
        ->assertJsonPath('data.departed_on', '2026-12-03')
        ->assertJsonPath('data.departure_confirmed', false)
        ->assertJsonPath('data.arrival_condition', 'damaged');
});

it('never accepts an arrival before the departure, but accepts a later date', function () {
    $id = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$id}/plan", ['equipment_id' => $this->machine->id]);
    $this->postJson("/api/v1/transfers/{$id}/depart", ['departed_on' => '2026-11-30'])
        ->assertUnprocessable()->assertJsonValidationErrors('departed_on');
    $this->postJson("/api/v1/transfers/{$id}/depart", ['departed_on' => '2026-12-02'])->assertOk();

    $this->postJson("/api/v1/transfers/{$id}/receive", ['arrived_on' => '2026-12-01', 'arrival_condition' => 'ok'])
        ->assertUnprocessable()->assertJsonValidationErrors('arrived_on');
    $this->postJson("/api/v1/transfers/{$id}/receive", ['arrived_on' => now()->addDays(2)->toDateString(), 'arrival_condition' => 'ok'])
        ->assertOk()->assertJsonPath('data.status', 'received');
});

it('refuses a machine already planned elsewhere or already on the destination site', function () {
    $first = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$first}/plan", ['equipment_id' => $this->machine->id])->assertOk();

    $second = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$second}/plan", ['equipment_id' => $this->machine->id])
        ->assertUnprocessable()->assertJsonValidationErrors('equipment_id');

    $onBassam = Equipment::factory()->create(['equipment_category_id' => $this->crane->id]);
    EquipmentProjectAssignment::factory()->for($onBassam)->for($this->bassam)->create(['ended_at' => null]);
    $this->postJson("/api/v1/transfers/{$second}/plan", ['equipment_id' => $onBassam->id])
        ->assertUnprocessable()->assertJsonValidationErrors('equipment_id');
});

it('refuses or cancels with a reason, and then nothing more can happen', function () {
    $id = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$id}/close", ['status' => 'refused'])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->postJson("/api/v1/transfers/{$id}/close", ['status' => 'refused', 'reason' => 'Aucune grue libre avant janvier'])
        ->assertOk()->assertJsonPath('data.status', 'refused')->assertJsonPath('data.closing_note', 'Aucune grue libre avant janvier');
    $this->postJson("/api/v1/transfers/{$id}/plan", ['equipment_id' => $this->machine->id])
        ->assertUnprocessable()->assertJsonValidationErrors('transfer');
});

it('shows where the machines of a type are, their last use and any planned transfer', function () {
    EquipmentFuelLog::factory()->for($this->machine)->create(['filled_on' => '2026-11-28', 'meter_reading' => 10]);
    $id = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$id}/plan", ['equipment_id' => $this->machine->id]);

    $this->getJson("/api/v1/transfer-availability?equipment_category_id={$this->crane->id}")
        ->assertOk()
        ->assertJsonPath('data.0.asset_code', 'A.H-GR-007')
        ->assertJsonPath('data.0.project.name', 'Gesco')
        ->assertJsonPath('data.0.last_filled_on', '2026-11-28')
        ->assertJsonPath('data.0.open_transfer.id', $id);
});

it('filters the list by machine, site and status', function () {
    $planned = requestCrane($this);
    $this->postJson("/api/v1/transfers/{$planned}/plan", ['equipment_id' => $this->machine->id]);
    requestCrane($this, ['to_project_id' => $this->gesco->id]);

    $this->getJson("/api/v1/transfers?equipment_id={$this->machine->id}")->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $planned);
    $this->getJson("/api/v1/transfers?project_id={$this->gesco->id}")->assertJsonCount(2, 'data');
    $this->getJson('/api/v1/transfers?status=requested')->assertJsonCount(1, 'data');
    $this->getJson('/api/v1/transfers?search=GR-007')->assertJsonCount(1, 'data');
});

it('lets everyone but a Chef de chantier read transfers, and only the fleet managers record them', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer, 'must_change_password' => false, 'is_active' => true]);
    $this->actingAs($viewer, 'web')->getJson('/api/v1/transfers')->assertOk();
    $this->postJson('/api/v1/transfers', ['requested_by_name' => 'X', 'to_project_id' => $this->bassam->id, 'equipment_category_id' => $this->crane->id])->assertForbidden();

    app('auth')->forgetGuards();
    $chef = User::factory()->create(['role' => UserRole::SiteManager, 'must_change_password' => false, 'is_active' => true]);
    Employee::factory()->create(['user_id' => $chef->id]);
    $this->actingAs($chef, 'web')->getJson('/api/v1/transfers')->assertForbidden();
});
