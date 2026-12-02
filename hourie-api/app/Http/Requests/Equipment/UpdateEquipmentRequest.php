<?php

namespace App\Http\Requests\Equipment;

use App\Models\CatalogOption;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\Location;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\Validator;

class UpdateEquipmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('update', $this->route('equipment')) ?? false;
    }

    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        $equipment = $this->route('equipment');
        $categoryCode = $equipment instanceof Equipment
            ? $equipment->category()->value('code')
            : $this->input('category_code', 'generator');
        $isGenerator = $categoryCode === 'generator' || ! array_key_exists($categoryCode, EquipmentCategory::ASSET_CATEGORIES);
        $rules = [
            'brand' => ['present', 'nullable', 'string', 'max:255'],
            'model' => ['present', 'nullable', 'string', 'max:255'],
            'serial_number' => ['present', 'nullable', 'string', 'max:255'],
            'registration_number' => $categoryCode === 'car'
                ? ['present', 'nullable', 'string', 'max:255']
                : ['prohibited'],
            'manufacture_year' => ['present', 'nullable', 'integer', 'min:1900', 'max:'.((int) date('Y') + 1)],
            'purchase_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'supplier' => ['sometimes', 'nullable', 'string', 'max:255'],
            'origin' => ['sometimes', 'nullable', 'string', 'max:255'],
            'condition' => ['present', 'nullable', $this->activeCatalogOption('equipment_condition')],
            'usage_status' => ['sometimes', 'nullable', Rule::in(['in_use', 'not_in_use'])],
            'project_id' => ['sometimes', 'nullable', 'integer', Rule::exists('projects', 'id')->where('is_active', true)],
            'current_location_id' => ['sometimes', 'nullable', 'integer', Rule::exists('locations', 'id')->where('is_active', true)],
            'custodian_employee_id' => ['present', 'nullable', 'integer', Rule::exists('employees', 'id')->where('is_active', true)],
            'observations' => ['present', 'nullable', 'string', 'max:5000'],
        ];

        if (! $isGenerator) {
            $rules['generator_details'] = ['prohibited'];
            $fields = [
                ...(EquipmentCategory::ASSET_CATEGORIES[$categoryCode]['fields'] ?? []),
                'purchase_price_currency' => 'text',
                'shipping_cost_currency' => 'text',
            ];
            $rules['asset_details'] = ['required', 'array:'.implode(',', array_keys($fields))];

            foreach ($fields as $field => $type) {
                $rules['asset_details.'.$field] = match ($type) {
                    'number' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999'],
                    'date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
                    default => ['sometimes', 'nullable', 'string', 'max:255'],
                };
            }
        } else {
            $rules['asset_details'] = ['prohibited'];
            $rules['generator_details'] = ['required', 'array'];
            $rules['generator_details.apparent_power_kva'] = ['present', 'nullable', 'numeric', 'min:0'];
            $rules['generator_details.active_power_kw'] = ['present', 'nullable', 'numeric', 'min:0'];
            $rules['generator_details.phases'] = ['present', 'nullable', 'string', 'max:50'];
            $rules['generator_details.voltage_rating'] = ['present', 'nullable', 'string', 'max:100'];
            $rules['generator_details.frequency_hz'] = ['present', 'nullable', 'numeric', 'min:0'];
            $rules['generator_details.current_rating'] = ['present', 'nullable', 'string', 'max:100'];
            $rules['generator_details.fuel_type'] = ['present', 'nullable', $this->activeCatalogOption('fuel_type')];
            $rules['generator_details.tank_capacity_litres'] = ['present', 'nullable', 'numeric', 'min:0'];
            $rules['generator_details.current_engine_hours'] = ['present', 'nullable', 'numeric', 'min:0'];
            $rules['generator_details.purchase_price_fcfa'] = ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999999999.99'];
            $rules['generator_details.purchase_price_currency'] = ['sometimes', 'string', Rule::in(['XOF', 'EUR', 'USD'])];
            $rules['generator_details.sold_to'] = ['sometimes', 'nullable', 'string', 'max:255'];
        }

        return $rules;
    }

    /** @return array<int, callable(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $this->validateSoldGeneratorBuyer($validator);

            if ($validator->errors()->hasAny(['project_id', 'current_location_id'])) {
                return;
            }

            $equipment = $this->route('equipment');
            $currentProjectId = $equipment instanceof Equipment
                ? $equipment->currentProjectAssignment()->value('project_id')
                : null;
            $currentLocationId = $equipment instanceof Equipment ? $equipment->current_location_id : null;
            $projectId = $this->exists('project_id') ? $this->input('project_id') : $currentProjectId;

            // A Chef de chantier keeps equipment on his site: moving it to another
            // site is a transfer, done by the Responsable matériel.
            if ($this->user()?->role->isSiteScoped() && (int) $projectId !== (int) $currentProjectId) {
                $validator->errors()->add('project_id', __('validation.equipment_site_locked'));

                return;
            }

            $locationId = $this->exists('current_location_id') ? $this->input('current_location_id') : $currentLocationId;

            if ($locationId === null) {
                return;
            }

            $locationProjectId = Location::query()->whereKey($locationId)->value('project_id');
            if ($locationProjectId === null) {
                if ($projectId !== null) {
                    $validator->errors()->add('current_location_id', __('validation.equipment_location_project_mismatch'));
                }

                return;
            }

            if ($projectId === null || (int) $locationProjectId !== (int) $projectId) {
                $validator->errors()->add('current_location_id', __('validation.equipment_location_project_mismatch'));
            }
        }];
    }

    private function validateSoldGeneratorBuyer(Validator $validator): void
    {
        $equipment = $this->route('equipment');
        $categoryCode = $equipment instanceof Equipment
            ? $equipment->category()->value('code')
            : $this->input('category_code', 'generator');

        if ($categoryCode !== 'generator' || ! $this->isSoldCondition() || filled($this->input('generator_details.sold_to'))) {
            return;
        }

        $validator->errors()->add('generator_details.sold_to', __('validation.generator_buyer_required'));
    }

    private function isSoldCondition(): bool
    {
        $condition = $this->input('condition');

        return $condition === 'sold' || CatalogOption::query()
            ->where('group', 'equipment_condition')
            ->where('code', $condition)
            ->whereRaw('LOWER(label_fr) = ?', ['vendu'])
            ->exists();
    }

    private function activeCatalogOption(string $group): Exists
    {
        $equipment = $this->route('equipment');
        $currentCode = $equipment instanceof Equipment ? match ($group) {
            'equipment_condition' => $equipment->condition,
            'fuel_type' => $equipment->generatorDetails()->value('fuel_type'),
            default => null,
        } : null;

        return Rule::exists('catalog_options', 'code')
            ->where(fn ($query) => $query
                ->where('group', $group)
                ->where(fn ($optionQuery) => $optionQuery
                    ->where('is_active', true)
                    ->when($currentCode !== null, fn ($activeQuery) => $activeQuery->orWhere('code', $currentCode))));
    }
}
