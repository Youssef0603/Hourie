<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Something broke on a machine: reported by a site, taken by the workshop, repaired. */
#[Fillable([
    'equipment_id', 'project_id', 'status', 'reported_on', 'reported_by_name', 'reported_by_user_id', 'description', 'is_stopped', 'changed_condition', 'condition_before',
    'taken_by_user_id', 'taken_on', 'expected_on', 'repaired_on', 'repaired_by_user_id', 'repairer_employee_id', 'repairer_name', 'repair_description', 'cost', 'maintenance_id',
])]
class EquipmentBreakdown extends Model
{
    public const REPORTED = 'reported';

    public const IN_PROGRESS = 'in_progress';

    public const REPAIRED = 'repaired';

    /** @var list<string> */
    public const OPEN_STATUSES = [self::REPORTED, self::IN_PROGRESS];

    /** Breakdowns not repaired yet that keep the machine from working. */
    public function scopeStopping(Builder $query): void
    {
        $query->whereIn('status', self::OPEN_STATUSES)->where('is_stopped', true);
    }

    public function equipment(): BelongsTo
    {
        return $this->belongsTo(Equipment::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function reportedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_by_user_id');
    }

    public function takenBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'taken_by_user_id');
    }

    public function repairedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'repaired_by_user_id');
    }

    /** The employee who did the repair; null for an outside technician. */
    public function repairer(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'repairer_employee_id');
    }

    public function photos(): HasMany
    {
        return $this->hasMany(EquipmentBreakdownPhoto::class)->orderBy('id');
    }

    /** Short reference people can read out on the phone: PN-0007. */
    public function reference(): string
    {
        return 'PN-'.str_pad((string) $this->id, 4, '0', STR_PAD_LEFT);
    }

    /** Days the machine was (or still is) unable to work; null when it kept working. */
    public function daysStopped(): ?int
    {
        return $this->is_stopped ? max(0, (int) $this->reported_on->diffInDays($this->repaired_on ?? today(), false)) : null;
    }

    protected function casts(): array
    {
        return [
            'reported_on' => 'date:Y-m-d',
            'taken_on' => 'date:Y-m-d',
            'expected_on' => 'date:Y-m-d',
            'repaired_on' => 'date:Y-m-d',
            'is_stopped' => 'boolean',
            'changed_condition' => 'boolean',
            'cost' => 'decimal:2',
        ];
    }
}
