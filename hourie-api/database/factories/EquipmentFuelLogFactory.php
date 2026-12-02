<?php

namespace Database\Factories;

use App\Models\Equipment;
use App\Models\EquipmentFuelLog;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EquipmentFuelLog>
 */
class EquipmentFuelLogFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'equipment_id' => Equipment::factory(),
            'filled_on' => fake()->dateTimeBetween('-1 month')->format('Y-m-d'),
            'litres' => fake()->randomFloat(2, 20, 200),
            'unit_price' => 875,
            'meter_reading' => fake()->randomFloat(2, 100, 5000),
            'meter_unit' => 'hours',
            'notes' => null,
        ];
    }
}
