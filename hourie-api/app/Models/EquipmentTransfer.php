<?php

namespace App\Models;

use Database\Factories\EquipmentTransferFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A machine moving from one site to another: asked for (often by phone), planned
 * with a chosen machine, gone (in transit), then received on the new site.
 */
#[Fillable([
    'status',
    'equipment_category_id',
    'equipment_id',
    'from_project_id',
    'to_project_id',
    'to_location_id',
    'requested_by_employee_id',
    'requested_by_name',
    'needed_on',
    'planned_on',
    'departed_on',
    'departure_reading',
    'departure_confirmed',
    'arrived_on',
    'arrival_reading',
    'arrival_condition',
    'notes',
    'closing_note',
    'created_by_user_id',
])]
class EquipmentTransfer extends Model
{
    /** @use HasFactory<EquipmentTransferFactory> */
    use HasFactory;

    public const REQUESTED = 'requested';

    public const PLANNED = 'planned';

    public const IN_TRANSIT = 'in_transit';

    public const RECEIVED = 'received';

    public const REFUSED = 'refused';

    public const CANCELLED = 'cancelled';

    /** @var list<string> Steps still waiting for something to happen. */
    public const OPEN_STATUSES = [self::REQUESTED, self::PLANNED, self::IN_TRANSIT];

    /** @var list<string> */
    public const STATUSES = [self::REQUESTED, self::PLANNED, self::IN_TRANSIT, self::RECEIVED, self::REFUSED, self::CANCELLED];

    public function category(): BelongsTo
    {
        return $this->belongsTo(EquipmentCategory::class, 'equipment_category_id');
    }

    public function equipment(): BelongsTo
    {
        return $this->belongsTo(Equipment::class);
    }

    public function fromProject(): BelongsTo
    {
        return $this->belongsTo(Project::class, 'from_project_id');
    }

    public function toProject(): BelongsTo
    {
        return $this->belongsTo(Project::class, 'to_project_id');
    }

    public function toLocation(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'to_location_id');
    }

    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'requested_by_employee_id');
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(EquipmentTransferEvent::class)->latest('occurred_at')->latest('id');
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    /** Short reference people can read out on the phone: TR-0042. */
    public function reference(): string
    {
        return 'TR-'.str_pad((string) $this->id, 4, '0', STR_PAD_LEFT);
    }

    /** @param  array<string, mixed>|null  $details */
    public function record(string $action, ?int $actorUserId, ?array $details = null): void
    {
        $this->events()->create([
            'actor_user_id' => $actorUserId,
            'action' => $action,
            'details' => $details,
            'occurred_at' => now(),
        ]);
    }

    protected function casts(): array
    {
        return [
            'needed_on' => 'date:Y-m-d',
            'planned_on' => 'date:Y-m-d',
            'departed_on' => 'date:Y-m-d',
            'arrived_on' => 'date:Y-m-d',
            'departure_reading' => 'decimal:2',
            'arrival_reading' => 'decimal:2',
            'departure_confirmed' => 'boolean',
        ];
    }
}
