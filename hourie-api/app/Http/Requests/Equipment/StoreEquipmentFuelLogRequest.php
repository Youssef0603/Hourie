<?php

namespace App\Http\Requests\Equipment;

use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\EquipmentFuelLog;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** Records or corrects a fill-up; used for both creating and editing. */
class StoreEquipmentFuelLogRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('maintain', $this->route('equipment')) ?? false;
    }

    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        return [
            'filled_on' => ['required', 'date', 'before_or_equal:today'],
            'litres' => ['required', 'numeric', 'gt:0', 'max:100000'],
            'unit_price' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'meter_reading' => ['required', 'numeric', 'min:0', 'max:9999999999'],
            'operator_employee_id' => ['nullable', 'integer', Rule::exists('employees', 'id')->where('is_active', true)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /** @return array<int, callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $equipment = $this->equipment();

            if (EquipmentCategory::fuelMeterUnit($equipment->category?->code) === null) {
                $validator->errors()->add('litres', 'Ce matériel ne consomme pas de carburant.');

                return;
            }

            $this->checkTankCapacity($validator, $equipment);
            $this->checkCounterOrder($validator, $equipment);
        }];
    }

    private function equipment(): Equipment
    {
        /** @var Equipment $equipment */
        $equipment = $this->route('equipment');

        return $equipment->loadMissing(['category', 'generatorDetails']);
    }

    /** A fill-up can't hold more than the tank, when its capacity is known. */
    private function checkTankCapacity(Validator $validator, Equipment $equipment): void
    {
        $capacity = $equipment->generatorDetails?->tank_capacity_litres;

        if ($capacity !== null && (float) $capacity > 0 && (float) $this->input('litres') > (float) $capacity) {
            $validator->errors()->add('litres', "Plus que la capacité du réservoir ({$capacity} L).");
        }
    }

    /**
     * The counter never goes back: a fill-up reads at least the counter of the
     * fill-ups before it, and at most the counter of those after it.
     */
    private function checkCounterOrder(Validator $validator, Equipment $equipment): void
    {
        $reading = (float) $this->input('meter_reading');
        $date = $this->date('filled_on')->format('Y-m-d');
        $others = EquipmentFuelLog::query()
            ->where('equipment_id', $equipment->id)
            ->when($this->route('fuelLog'), fn ($query, EquipmentFuelLog $current) => $query->whereKeyNot($current->id));

        $highestBefore = (clone $others)->whereDate('filled_on', '<=', $date)->max('meter_reading');
        if ($highestBefore !== null && $reading < (float) $highestBefore) {
            $validator->errors()->add('meter_reading', 'Le compteur ne peut pas être inférieur au relevé précédent ('.$this->counter($highestBefore).').');

            return;
        }

        $lowestAfter = (clone $others)->whereDate('filled_on', '>', $date)->min('meter_reading');
        if ($lowestAfter !== null && $reading > (float) $lowestAfter) {
            $validator->errors()->add('meter_reading', 'Le compteur ne peut pas dépasser le relevé suivant ('.$this->counter($lowestAfter).').');
        }
    }

    private function counter(mixed $value): string
    {
        return rtrim(rtrim(number_format((float) $value, 2, ',', ' '), '0'), ',');
    }
}
