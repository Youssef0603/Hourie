<?php

namespace Database\Factories;

use App\Models\EquipmentTransfer;
use App\Models\Project;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EquipmentTransfer>
 */
class EquipmentTransferFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'status' => EquipmentTransfer::REQUESTED,
            'to_project_id' => Project::factory(),
            'requested_by_name' => fake()->name(),
            'needed_on' => now()->addDays(3)->toDateString(),
        ];
    }
}
