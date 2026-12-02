<?php

namespace App\Http\Controllers\Api\V1\Equipment;

use App\Http\Controllers\Controller;
use App\Models\CatalogOption;
use App\Models\Employee;
use App\Models\Equipment;
use App\Models\EquipmentCategory;
use App\Models\Location;
use App\Models\Project;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class EquipmentFilterOptionsController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Equipment::class);
        // A Chef de chantier only gets his own sites and their locations to pick from.
        $onlyProjectIds = $request->user()->projectScope();

        $assetFilterFields = [
            ...array_fill_keys(EquipmentCategory::GENERAL_EQUIPMENT_CATEGORY_CODES, ['equipment_type', 'sub_category', 'brand']),
            'car' => ['fuel_type'],
            'truck_dumper' => ['vehicle_type', 'fuel_type'],
            'portacabin' => ['bungalow_type', 'air_conditioning'],
        ];
        $assetFilterValues = [];

        Equipment::query()
            ->where('is_active', true)
            ->when($onlyProjectIds !== null, fn ($query) => $this->onSites($query, $onlyProjectIds))
            ->with('category:id,code')
            ->get(['id', 'equipment_category_id', 'brand', 'asset_details'])
            ->each(function (Equipment $equipment) use (&$assetFilterValues, $assetFilterFields): void {
                $category = $equipment->category?->code;
                if ($category === null || ! isset($assetFilterFields[$category])) {
                    return;
                }

                $details = $equipment->asset_details ?? [];

                foreach ($assetFilterFields[$category] as $field) {
                    $value = trim((string) ($field === 'brand' ? $equipment->brand : ($details[$field] ?? '')));
                    if ($value !== '') {
                        $assetFilterValues[$category][$field][mb_strtolower($value)] = $value;
                    }
                }
            });

        foreach ($assetFilterValues as $category => $fields) {
            foreach ($fields as $field => $values) {
                natcasesort($values);
                $assetFilterValues[$category][$field] = array_values($values);
            }
        }

        return response()->json([
            'data' => [
                'categories' => EquipmentCategory::query()
                    ->select(['id', 'code', 'name'])
                    ->withCount([
                        'equipment as equipment_count' => fn ($query) => $query
                            ->where('is_active', true)
                            ->when($onlyProjectIds !== null, fn ($query) => $this->onSites($query, $onlyProjectIds)),
                    ])
                    ->orderBy('name')
                    ->get(),
                'projects' => Project::query()
                    ->with('responsible:id,name')
                    ->where('is_active', true)
                    ->when($onlyProjectIds !== null, fn ($query) => $query->whereKey($onlyProjectIds))
                    ->orderBy('name')
                    ->get(['id', 'code', 'name', 'responsible_employee_id']),
                'locations' => Location::query()
                    ->with('project:id,name')
                    ->where('is_active', true)
                    ->when($onlyProjectIds !== null, fn ($query) => $query->whereIn('project_id', $onlyProjectIds))
                    ->orderBy('name')
                    ->get(['id', 'project_id', 'parent_id', 'name', 'location_type']),
                // A Chef de chantier picks among the people of his own sites.
                'employees' => Employee::query()
                    ->where('is_active', true)
                    ->when($onlyProjectIds !== null, fn ($query) => $query->whereHas(
                        'currentProjectAssignments',
                        fn ($assignment) => $assignment->whereIn('project_id', $onlyProjectIds),
                    ))
                    ->orderBy('name')
                    ->get(['id', 'name']),
                'fuel_types' => CatalogOption::query()->where('group', 'fuel_type')->where('is_active', true)->orderBy('sort_order')->pluck('code')->values(),
                'catalogs' => CatalogOption::query()->orderBy('sort_order')->get(['id', 'group', 'code', 'label_fr', 'label_ar', 'color', 'sort_order', 'is_active']),
                'asset_filter_values' => $assetFilterValues,
            ],
        ]);
    }

    /**
     * Equipment currently assigned to one of these sites.
     *
     * @param  Builder<Equipment>|Relation<Equipment, mixed, mixed>  $query
     * @param  list<int>  $projectIds
     */
    private function onSites(Builder|Relation $query, array $projectIds): void
    {
        $query->whereHas('currentProjectAssignment', fn ($assignment) => $assignment->whereIn('project_id', $projectIds));
    }
}
