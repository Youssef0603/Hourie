<?php

use App\Enums\UserRole;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentFuelLog;
use App\Models\EquipmentMaintenance;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

it('requires authentication to view maintenance warnings', function () {
    $this->getJson('/api/v1/maintenance-warnings')->assertUnauthorized();
});

it('lists overdue and upcoming maintenance from each active generators latest intervention', function () {
    $this->travelTo('2026-09-21 08:00:00');
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);
    $overdueEquipment = Equipment::factory()->create();
    $dueTodayEquipment = Equipment::factory()->create();
    $upcomingEquipment = Equipment::factory()->create();
    $outsideWindowEquipment = Equipment::factory()->create();
    $supersededScheduleEquipment = Equipment::factory()->create();
    $inactiveEquipment = Equipment::factory()->create(['is_active' => false]);

    EquipmentMaintenance::factory()->for($overdueEquipment)->create([
        'maintenance_date' => '2026-06-01',
        'next_maintenance_date' => '2026-09-10',
    ]);
    EquipmentMaintenance::factory()->for($dueTodayEquipment)->create([
        'maintenance_date' => '2026-06-02',
        'next_maintenance_date' => '2026-09-21',
    ]);
    EquipmentMaintenance::factory()->for($upcomingEquipment)->create([
        'maintenance_date' => '2026-06-03',
        'next_maintenance_date' => '2026-10-05',
    ]);
    EquipmentMaintenance::factory()->for($outsideWindowEquipment)->create([
        'maintenance_date' => '2026-06-04',
        'next_maintenance_date' => '2026-10-22',
    ]);
    EquipmentMaintenance::factory()->for($supersededScheduleEquipment)->create([
        'maintenance_date' => '2026-05-01',
        'next_maintenance_date' => '2026-09-01',
    ]);
    EquipmentMaintenance::factory()->for($supersededScheduleEquipment)->create([
        'maintenance_date' => '2026-09-15',
        'next_maintenance_date' => null,
    ]);
    EquipmentMaintenance::factory()->for($inactiveEquipment)->create([
        'maintenance_date' => '2026-06-05',
        'next_maintenance_date' => '2026-09-05',
    ]);

    $response = $this
        ->actingAs($viewer, 'web')
        ->getJson('/api/v1/maintenance-warnings');

    $response
        ->assertOk()
        ->assertJsonPath('summary.overdue', 1)
        ->assertJsonPath('summary.due_soon', 2)
        ->assertJsonPath('summary.total', 3)
        ->assertJsonPath('summary.horizon_days', 14)
        ->assertJsonPath('data.0.equipment.id', $overdueEquipment->id)
        ->assertJsonPath('data.0.status', 'overdue')
        ->assertJsonPath('data.0.days_until_due', -11)
        ->assertJsonPath('data.1.equipment.id', $dueTodayEquipment->id)
        ->assertJsonPath('data.1.status', 'due_soon')
        ->assertJsonPath('data.1.days_until_due', 0)
        ->assertJsonPath('data.2.equipment.id', $upcomingEquipment->id)
        ->assertJsonPath('data.2.next_maintenance_date', '2026-10-05')
        ->assertJsonCount(3, 'data');
});

it('warns by kilometres from the latest fill-up, before and after the service is due', function () {
    $this->travelTo('2026-12-01 08:00:00');
    $category = EquipmentCategory::query()->firstWhere('code', 'truck_dumper')
        ?? EquipmentCategory::factory()->create(['code' => 'truck_dumper']);
    $truck = Equipment::factory()->create(['equipment_category_id' => $category->id]);
    EquipmentMaintenance::factory()->for($truck)->create([
        'maintenance_date' => '2026-09-15', 'meter_unit' => 'km', 'engine_hours' => 24800, 'maintenance_interval_hours' => 10000,
        'next_maintenance_engine_hours' => 34800, 'next_maintenance_date' => null,
    ]);
    // An unrelated repair later on doesn't erase the planned service.
    EquipmentMaintenance::factory()->for($truck)->create([
        'maintenance_date' => '2026-10-28', 'intervention_type' => 'electrical', 'meter_unit' => 'km', 'engine_hours' => 28000,
        'maintenance_interval_hours' => null, 'next_maintenance_engine_hours' => null, 'next_maintenance_date' => null,
    ]);
    $fill = fn (float $km) => EquipmentFuelLog::factory()->for($truck)->create(['filled_on' => '2026-11-30', 'meter_reading' => $km, 'meter_unit' => 'km']);
    $this->actingAs(User::factory()->create(['role' => UserRole::Viewer]), 'web');

    $fill(33000);
    $this->getJson('/api/v1/maintenance-warnings')->assertJsonCount(0, 'data');
    $this->getJson("/api/v1/equipment/{$truck->id}")
        ->assertJsonPath('data.maintenance_schedule.status', 'ok')
        ->assertJsonPath('data.maintenance_schedule.counter_remaining', 1800);

    $fill(34500);
    $this->getJson('/api/v1/maintenance-warnings')
        ->assertJsonPath('data.0.status', 'due_soon')
        ->assertJsonPath('data.0.meter_unit', 'km')
        ->assertJsonPath('data.0.next_counter', 34800)
        ->assertJsonPath('data.0.current_counter', 34500)
        ->assertJsonPath('data.0.counter_remaining', 300);

    $fill(35100);
    $this->getJson('/api/v1/maintenance-warnings')
        ->assertJsonPath('data.0.status', 'overdue')
        ->assertJsonPath('data.0.counter_remaining', -300)
        ->assertJsonPath('summary.overdue', 1);

    // The service is done (same type, at the due counter): nothing left to warn about.
    EquipmentMaintenance::factory()->for($truck)->create([
        'maintenance_date' => '2026-12-01', 'meter_unit' => 'km', 'engine_hours' => 35150, 'maintenance_interval_hours' => 10000,
        'next_maintenance_engine_hours' => 45150, 'next_maintenance_date' => null,
    ]);
    $this->getJson('/api/v1/maintenance-warnings')->assertJsonCount(0, 'data');
});
