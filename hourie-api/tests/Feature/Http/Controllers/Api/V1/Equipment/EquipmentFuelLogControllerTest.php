<?php

use App\Enums\EquipmentChangeType;
use App\Enums\UserRole;
use App\Models\Employee;
use App\Models\EmployeeProjectAssignment;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentFuelLog;
use App\Models\EquipmentProjectAssignment;
use App\Models\GeneratorDetail;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

function fuelEquipmentOf(string $categoryCode, array $attributes = []): Equipment
{
    $category = EquipmentCategory::query()->firstWhere('code', $categoryCode)
        ?? EquipmentCategory::factory()->create(['code' => $categoryCode]);

    return Equipment::factory()->create(['equipment_category_id' => $category->id, ...$attributes]);
}

function fuelManager(UserRole $role = UserRole::EquipmentManager): User
{
    return User::factory()->create(['role' => $role]);
}

it('records a truck fill-up on its current site, counts in km and moves the odometer forward', function () {
    $site = Project::factory()->create(['name' => 'Bassam']);
    $truck = fuelEquipmentOf('truck_dumper', ['asset_details' => ['odometer_km' => 1000]]);
    EquipmentProjectAssignment::factory()->for($truck)->for($site)->create(['ended_at' => null]);
    $driver = Employee::factory()->create();
    $user = fuelManager();

    $this->actingAs($user, 'web')
        ->postJson("/api/v1/equipment/{$truck->id}/fuel-logs", [
            'filled_on' => '2026-11-30',
            'litres' => 120,
            'unit_price' => 875,
            'meter_reading' => 15230,
            'operator_employee_id' => $driver->id,
            'notes' => 'Plein complet',
        ])
        ->assertCreated()
        ->assertJsonPath('data.meter_unit', 'km')
        ->assertJsonPath('data.total_cost', 105000)
        ->assertJsonPath('data.project.name', 'Bassam')
        ->assertJsonPath('data.operator.id', $driver->id)
        ->assertJsonPath('data.created_by.id', $user->id);

    expect($truck->fresh()->asset_details['odometer_km'])->toEqual(15230)
        ->and($truck->changes()->where('change_type', EquipmentChangeType::FuelRecorded)->exists())->toBeTrue();
});

it('works out km per litre, L/100 km, cost per km and flags a fill-up far above the average', function () {
    $truck = fuelEquipmentOf('truck_dumper');
    $logs = collect([
        ['2026-11-01', 10000, 100],
        ['2026-11-05', 10400, 100],  // 400 km on 100 L: 4 km/L
        ['2026-11-09', 10800, 100],  // 4 km/L
        ['2026-11-13', 11000, 100],  // 200 km on 100 L: 2 km/L, abnormal
    ])->map(fn (array $row) => EquipmentFuelLog::factory()->for($truck)->create([
        'filled_on' => $row[0], 'meter_reading' => $row[1], 'litres' => $row[2], 'unit_price' => 800, 'meter_unit' => 'km',
    ]));

    $response = $this->actingAs(fuelManager(UserRole::Viewer), 'web')
        ->getJson("/api/v1/equipment/{$truck->id}/fuel-logs")
        ->assertOk()
        ->assertJsonPath('summary.meter_unit', 'km')
        ->assertJsonPath('summary.fill_count', 4)
        ->assertJsonPath('summary.total_litres', 400)
        ->assertJsonPath('summary.total_cost', 320000)
        ->assertJsonPath('summary.usage', 1000)
        // 1000 km on the 300 L burnt after the first fill-up.
        ->assertJsonPath('summary.average_rate', 3.33)
        ->assertJsonPath('summary.litres_per_100_km', 30)
        ->assertJsonPath('summary.cost_per_unit', 240)
        ->assertJsonPath('summary.last_reading', 11000);

    // Newest first; the first fill-up only sets the starting counter.
    $response->assertJsonPath('data.0.id', $logs[3]->id)
        ->assertJsonPath('data.0.usage_since_previous', 200)
        ->assertJsonPath('data.0.rate', 2)
        ->assertJsonPath('data.0.is_abnormal', true)
        ->assertJsonPath('data.1.rate', 4)
        ->assertJsonPath('data.1.is_abnormal', false)
        ->assertJsonPath('data.3.usage_since_previous', null);
});

it('summarises a period only, counting its first fill-up from the reading before it', function () {
    $truck = fuelEquipmentOf('truck_dumper');
    collect([
        ['2026-10-20', 10000, 100],
        ['2026-11-05', 10400, 100],
        ['2026-11-20', 10800, 50],
    ])->each(fn (array $row) => EquipmentFuelLog::factory()->for($truck)->create([
        'filled_on' => $row[0], 'meter_reading' => $row[1], 'litres' => $row[2], 'unit_price' => 800, 'meter_unit' => 'km',
    ]));

    $this->actingAs(fuelManager(UserRole::Viewer), 'web')
        ->getJson("/api/v1/equipment/{$truck->id}/fuel-logs?from=2026-11-01")
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('summary.fill_count', 2)
        ->assertJsonPath('summary.total_litres', 150)
        ->assertJsonPath('summary.usage', 800)
        ->assertJsonPath('summary.total_cost', 120000)
        ->assertJsonPath('data.1.usage_since_previous', 400);
});

it('counts engine hours and litres per hour for a generator and moves its hour counter forward', function () {
    $generator = fuelEquipmentOf('generator');
    GeneratorDetail::factory()->for($generator)->create(['current_engine_hours' => 100, 'tank_capacity_litres' => 300]);
    EquipmentFuelLog::factory()->for($generator)->create(['filled_on' => '2026-11-01', 'meter_reading' => 100, 'litres' => 200]);

    $this->actingAs(fuelManager(), 'web')
        ->postJson("/api/v1/equipment/{$generator->id}/fuel-logs", ['filled_on' => '2026-11-03', 'litres' => 150, 'meter_reading' => 110])
        ->assertCreated()
        ->assertJsonPath('data.meter_unit', 'hours');

    $this->getJson("/api/v1/equipment/{$generator->id}/fuel-logs")
        ->assertJsonPath('summary.average_rate', 15)
        ->assertJsonPath('summary.litres_per_100_km', null);
    expect((float) $generator->generatorDetails->fresh()->current_engine_hours)->toBe(110.0);
});

it('refuses a counter that goes backwards, a fill-up bigger than the tank and fuel for a container', function () {
    $generator = fuelEquipmentOf('generator');
    GeneratorDetail::factory()->for($generator)->create(['tank_capacity_litres' => 300]);
    EquipmentFuelLog::factory()->for($generator)->create(['filled_on' => '2026-11-10', 'meter_reading' => 500]);
    EquipmentFuelLog::factory()->for($generator)->create(['filled_on' => '2026-11-20', 'meter_reading' => 700]);
    $this->actingAs(fuelManager(), 'web');

    $this->postJson("/api/v1/equipment/{$generator->id}/fuel-logs", ['filled_on' => '2026-11-25', 'litres' => 50, 'meter_reading' => 650])
        ->assertUnprocessable()->assertJsonValidationErrors('meter_reading');
    $this->postJson("/api/v1/equipment/{$generator->id}/fuel-logs", ['filled_on' => '2026-11-15', 'litres' => 50, 'meter_reading' => 800])
        ->assertUnprocessable()->assertJsonValidationErrors('meter_reading');
    $this->postJson("/api/v1/equipment/{$generator->id}/fuel-logs", ['filled_on' => '2026-11-15', 'litres' => 50, 'meter_reading' => 600])
        ->assertCreated();
    $this->postJson("/api/v1/equipment/{$generator->id}/fuel-logs", ['filled_on' => '2026-11-26', 'litres' => 400, 'meter_reading' => 800])
        ->assertUnprocessable()->assertJsonValidationErrors('litres');

    $container = fuelEquipmentOf('portacabin');
    $this->postJson("/api/v1/equipment/{$container->id}/fuel-logs", ['filled_on' => '2026-11-26', 'litres' => 10, 'meter_reading' => 1])
        ->assertUnprocessable()->assertJsonValidationErrors('litres');
});

it('lets the record be corrected without tripping over its own counter, and audits it', function () {
    $generator = fuelEquipmentOf('generator');
    $log = EquipmentFuelLog::factory()->for($generator)->create(['filled_on' => '2026-11-10', 'meter_reading' => 500, 'litres' => 80]);

    $this->actingAs(fuelManager(), 'web')
        ->patchJson("/api/v1/equipment/{$generator->id}/fuel-logs/{$log->id}", ['filled_on' => '2026-11-10', 'litres' => 90, 'meter_reading' => 500])
        ->assertOk()
        ->assertJsonPath('data.litres', '90.00');

    expect($generator->changes()->where('change_type', EquipmentChangeType::FuelUpdated)->exists())->toBeTrue();
});

it('lets a Chef de chantier fill up his own site machines only, and keeps deleting to the fleet managers', function () {
    $bassam = Project::factory()->create();
    $abidjan = Project::factory()->create();
    $onBassam = fuelEquipmentOf('generator');
    $onAbidjan = fuelEquipmentOf('generator');
    EquipmentProjectAssignment::factory()->for($onBassam)->for($bassam)->create(['ended_at' => null]);
    EquipmentProjectAssignment::factory()->for($onAbidjan)->for($abidjan)->create(['ended_at' => null]);
    $chef = fuelManager(UserRole::SiteManager);
    $employee = Employee::factory()->create(['user_id' => $chef->id]);
    EmployeeProjectAssignment::query()->create(['employee_id' => $employee->id, 'project_id' => $bassam->id, 'project_role' => 'site_manager', 'started_on' => '2026-01-01']);
    $payload = ['filled_on' => '2026-11-20', 'litres' => 40, 'meter_reading' => 12];

    $this->actingAs($chef, 'web');
    $this->postJson("/api/v1/equipment/{$onBassam->id}/fuel-logs", $payload)->assertCreated();
    $this->postJson("/api/v1/equipment/{$onAbidjan->id}/fuel-logs", $payload)->assertForbidden();
    $this->getJson("/api/v1/equipment/{$onAbidjan->id}/fuel-logs")->assertForbidden();

    $log = $onBassam->fuelLogs()->first();
    $this->deleteJson("/api/v1/equipment/{$onBassam->id}/fuel-logs/{$log->id}")->assertForbidden();
    app('auth')->forgetGuards();
    $this->actingAs(fuelManager(UserRole::Viewer), 'web')
        ->postJson("/api/v1/equipment/{$onBassam->id}/fuel-logs", $payload)->assertForbidden();

    app('auth')->forgetGuards();
    $this->actingAs(fuelManager(), 'web')
        ->deleteJson("/api/v1/equipment/{$onBassam->id}/fuel-logs/{$log->id}")->assertNoContent();
    expect($onBassam->changes()->where('change_type', EquipmentChangeType::FuelDeleted)->exists())->toBeTrue();
});

function fillUp(Equipment $truck, float $reading, string $date = '2026-11-30'): int
{
    return test()->actingAs(fuelManager(UserRole::Manager), 'web')
        ->postJson("/api/v1/equipment/{$truck->id}/fuel-logs", ['filled_on' => $date, 'litres' => 30, 'meter_reading' => $reading])
        ->assertCreated()->json('data.id');
}

function removeFillUp(Equipment $truck, int $id): void
{
    test()->deleteJson("/api/v1/equipment/{$truck->id}/fuel-logs/{$id}")->assertNoContent();
}

function odometerOf(Equipment $truck): ?float
{
    $value = $truck->fresh()->asset_details['odometer_km'] ?? null;

    return $value === null ? null : (float) $value;
}

it('puts the odometer back when fill-ups are deleted, in any order', function (array $order) {
    $truck = fuelEquipmentOf('truck_dumper');
    $ids = [fillUp($truck, 25000, '2026-11-28'), fillUp($truck, 25080, '2026-11-29')];

    removeFillUp($truck, $ids[$order[0]]);
    removeFillUp($truck, $ids[$order[1]]);

    expect(odometerOf($truck))->toBeNull();
})->with(['newest first' => [[1, 0]], 'oldest first' => [[0, 1]]]);

it('goes back to the value typed by hand, or to the next best fill-up', function () {
    $truck = fuelEquipmentOf('truck_dumper', ['asset_details' => ['odometer_km' => 20000]]);
    $high = fillUp($truck, 250000, '2026-11-29');
    $older = fillUp($truck, 24000, '2026-11-20');

    removeFillUp($truck, $high);
    expect(odometerOf($truck))->toBe(24000.0);

    removeFillUp($truck, $older);
    expect(odometerOf($truck))->toBe(20000.0);
});

it('follows a corrected reading down', function () {
    $truck = fuelEquipmentOf('truck_dumper', ['asset_details' => ['odometer_km' => 20000]]);
    $id = fillUp($truck, 250000);

    $this->patchJson("/api/v1/equipment/{$truck->id}/fuel-logs/{$id}", ['filled_on' => '2026-11-30', 'litres' => 30, 'meter_reading' => 25000])
        ->assertOk();

    expect(odometerOf($truck))->toBe(25000.0);
});

it('leaves a value changed by hand after the fill-up', function () {
    $truck = fuelEquipmentOf('truck_dumper');
    $id = fillUp($truck, 25000);
    $truck->update(['asset_details' => ['odometer_km' => 26000]]);

    removeFillUp($truck, $id);

    expect(odometerOf($truck))->toBe(26000.0);
});
