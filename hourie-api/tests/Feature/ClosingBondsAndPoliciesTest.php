<?php

use App\Actions\Bonds\SendBondExpiryReminders;
use App\Actions\Insurance\SendInsuranceExpiryReminders;
use App\Enums\UserRole;
use App\Jobs\SendBondExpiryReminderJob;
use App\Jobs\SendInsuranceExpiryReminderJob;
use App\Mail\BondExpiryReminder;
use App\Mail\InsuranceExpiryReminder;
use App\Models\ApplicationSetting;
use App\Models\Bond;
use App\Models\BondReminder;
use App\Models\Employee;
use App\Models\InsurancePolicy;
use App\Models\InsurancePolicyReminder;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;

uses(LazilyRefreshDatabase::class);

beforeEach(function (): void {
    $this->manager = User::factory()->create(['role' => UserRole::Manager]);
    $recipient = Employee::factory()->create(['email' => 'rappels@example.test', 'is_active' => true]);
    ApplicationSetting::query()->create(['key' => 'reminder_recipient_employee_ids', 'value' => [$recipient->id]]);
    $this->bond = Bond::query()->create([
        'project_id' => Project::factory()->create()->id,
        'bond_type' => 'performance',
        'issuer' => 'Banque Atlantique',
        'amount' => 1000000,
        'currency' => 'XOF',
        'issued_on' => now()->subYear()->toDateString(),
        'expires_on' => now()->addDays(20)->toDateString(),
    ]);
    $this->policy = InsurancePolicy::query()->create([
        'insurance_type' => 'equipment',
        'policy_number' => 'POL-1',
        'starts_on' => now()->subYear()->toDateString(),
        'ends_on' => now()->addDays(20)->toDateString(),
    ]);
});

it('releases a bond, keeps it in the history and stops following it', function () {
    Queue::fake([SendBondExpiryReminderJob::class]);

    $this->actingAs($this->manager, 'web')
        ->postJson("/api/v1/bonds/{$this->bond->id}/release", ['released_on' => today()->toDateString(), 'closing_note' => 'Fin du chantier'])
        ->assertOk()
        ->assertJsonPath('data.released_on', today()->toDateString())
        ->assertJsonPath('data.closing_note', 'Fin du chantier')
        ->assertJsonPath('data.changes.0.action', 'released');

    expect(app(SendBondExpiryReminders::class)->handle())->toBe(0);
    expect(app(SendBondExpiryReminders::class)->sendForBond($this->bond->fresh(), withinThirtyDays: true))->toBeFalse();
    Queue::assertNothingPushed();

    $this->actingAs($this->manager, 'web')->getJson('/api/v1/dashboard')
        ->assertOk()
        ->assertJsonMissing(['type' => 'bond']);
    $this->actingAs($this->manager, 'web')->getJson('/api/v1/bonds?status=soon')->assertJsonCount(0, 'data');
    $this->actingAs($this->manager, 'web')->getJson('/api/v1/bonds?status=closed')->assertJsonCount(1, 'data');
    $this->actingAs($this->manager, 'web')->getJson('/api/v1/bonds')->assertJsonCount(1, 'data');
});

it('cancels a policy, keeps it in the history and stops following it', function () {
    Queue::fake([SendInsuranceExpiryReminderJob::class]);

    $this->actingAs($this->manager, 'web')
        ->postJson("/api/v1/insurance-policies/{$this->policy->id}/cancel", ['cancelled_on' => today()->toDateString()])
        ->assertOk()
        ->assertJsonPath('data.cancelled_on', today()->toDateString())
        ->assertJsonPath('data.changes.0.action', 'cancelled');

    expect(app(SendInsuranceExpiryReminders::class)->handle())->toBe(0);
    Queue::assertNothingPushed();

    $this->actingAs($this->manager, 'web')->getJson('/api/v1/dashboard')
        ->assertOk()
        ->assertJsonMissing(['type' => 'insurance']);
    $this->actingAs($this->manager, 'web')->getJson('/api/v1/insurance-policies?status=closed')->assertJsonCount(1, 'data');
    $this->actingAs($this->manager, 'web')->getJson('/api/v1/insurance-policies?status=soon')->assertJsonCount(0, 'data');
});

it('reopens a bond or a policy closed by mistake', function () {
    $this->bond->update(['released_on' => today()]);
    $this->policy->update(['cancelled_on' => today()]);

    $this->actingAs($this->manager, 'web')->postJson("/api/v1/bonds/{$this->bond->id}/reopen")
        ->assertOk()
        ->assertJsonPath('data.released_on', null);
    $this->actingAs($this->manager, 'web')->postJson("/api/v1/insurance-policies/{$this->policy->id}/reopen")
        ->assertOk()
        ->assertJsonPath('data.cancelled_on', null);

    $this->actingAs($this->manager, 'web')->getJson('/api/v1/dashboard')
        ->assertJsonFragment(['type' => 'bond'])
        ->assertJsonFragment(['type' => 'insurance']);
});

it('refuses to close twice or in the future', function () {
    $this->bond->update(['released_on' => today()]);
    $this->actingAs($this->manager, 'web')
        ->postJson("/api/v1/bonds/{$this->bond->id}/release", ['released_on' => today()->toDateString()])
        ->assertJsonValidationErrors('released_on');

    $other = Bond::query()->create(['project_id' => $this->bond->project_id, 'bond_type' => 'retention', 'issuer' => 'SGBCI', 'amount' => 1, 'currency' => 'XOF', 'expires_on' => now()->addYear()->toDateString()]);
    $this->actingAs($this->manager, 'web')
        ->postJson("/api/v1/bonds/{$other->id}/release", ['released_on' => now()->addDay()->toDateString()])
        ->assertJsonValidationErrors('released_on');
});

it('lets only managers close a bond or a policy', function () {
    $viewer = User::factory()->create(['role' => UserRole::Viewer]);

    $this->actingAs($viewer, 'web')
        ->postJson("/api/v1/insurance-policies/{$this->policy->id}/cancel", ['cancelled_on' => today()->toDateString()])
        ->assertForbidden();
    $this->actingAs($viewer, 'web')
        ->postJson("/api/v1/bonds/{$this->bond->id}/release", ['released_on' => today()->toDateString()])
        ->assertForbidden();
});

it('does not send a reminder queued before the bond or policy was closed', function () {
    Mail::fake();
    $bondReminder = BondReminder::query()->create(['bond_id' => $this->bond->id, 'expiry_date' => $this->bond->expires_on, 'reminder_date' => today(), 'reminder_type' => 'one_month', 'queued_at' => now()]);
    $policyReminder = InsurancePolicyReminder::query()->create(['insurance_policy_id' => $this->policy->id, 'expiry_date' => $this->policy->ends_on, 'reminder_date' => today(), 'reminder_type' => 'one_month', 'queued_at' => now()]);
    $this->bond->update(['released_on' => today()]);
    $this->policy->update(['cancelled_on' => today()]);

    (new SendBondExpiryReminderJob($bondReminder->id))->handle();
    (new SendInsuranceExpiryReminderJob($policyReminder->id))->handle();

    Mail::assertNotSent(BondExpiryReminder::class);
    Mail::assertNotSent(InsuranceExpiryReminder::class);
    expect($bondReminder->fresh()->sent_at)->toBeNull();
});
