<?php

namespace App\Models;

use Database\Factories\EquipmentCategoryFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['code', 'name', 'is_active'])]
class EquipmentCategory extends Model
{
    /** @use HasFactory<EquipmentCategoryFactory> */
    use HasFactory;

    /** @var list<string> */
    public const GENERAL_EQUIPMENT_CATEGORY_CODES = [
        'earthmoving',
        'compaction',
        'road_equipment',
        'concrete_equipment',
        'pumps_dewatering',
        'workshop_rebar',
        'site_equipment',
        'equipment',
    ];

    /** @var array<string, string> */
    private const GENERAL_EQUIPMENT_FIELDS = [
        'equipment_type' => 'text',
        'sub_category' => 'text',
        'counter_at_purchase' => 'text',
        'purchase_price' => 'text',
        'shipping_cost' => 'text',
        'official_document_type' => 'text',
        'official_document_location' => 'text',
    ];

    /** @var array<string, array{name: string, prefix: string, fields: array<string, string>}> */
    public const ASSET_CATEGORIES = [
        'generator' => ['name' => 'Générateurs', 'prefix' => 'GEN', 'fields' => []],
        'tower_crane' => ['name' => 'Grues', 'prefix' => 'GR', 'fields' => ['crane_type' => 'text', 'sub_category' => 'text', 'counter_at_purchase' => 'text', 'purchase_price' => 'text', 'shipping_cost' => 'text', 'official_document_type' => 'text', 'official_document_location' => 'text']],
        'hoist' => ['name' => 'Monte-charges', 'prefix' => 'MCH', 'fields' => ['load_capacity_kg' => 'number', 'lifting_height_m' => 'number', 'platform_length_m' => 'number']],
        'earthmoving' => ['name' => 'Engins de terrassement', 'prefix' => 'TER', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'compaction' => ['name' => 'Matériel de compactage', 'prefix' => 'COM', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'road_equipment' => ['name' => 'Matériel routier', 'prefix' => 'ROU', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'concrete_equipment' => ['name' => 'Matériel de béton', 'prefix' => 'BET', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'pumps_dewatering' => ['name' => 'Pompes et assèchement', 'prefix' => 'POM', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'workshop_rebar' => ['name' => 'Atelier et ferraillage', 'prefix' => 'ATE', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'site_equipment' => ['name' => 'Équipements de chantier', 'prefix' => 'ECH', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'equipment' => ['name' => 'Autres matériels', 'prefix' => 'MAT', 'fields' => self::GENERAL_EQUIPMENT_FIELDS],
        'formwork_scaffolding' => ['name' => 'Coffrage et échafaudage', 'prefix' => 'COF', 'fields' => ['system_type' => 'text', 'quantity' => 'number', 'unit' => 'text', 'sub_category' => 'text', 'purchase_price' => 'text', 'shipping_cost' => 'text', 'official_document_type' => 'text', 'official_document_location' => 'text']],
        'portacabin' => ['name' => 'Conteneurs', 'prefix' => 'BUN', 'fields' => [
            'bungalow_type' => 'text',
            'length_m' => 'number',
            'width_m' => 'number',
            'height_m' => 'number',
            'water_tank_capacity_l' => 'number',
            'door_count' => 'number',
            'window_count' => 'number',
            'toilet_count' => 'number',
            'washbasin_count' => 'number',
            'mirror_count' => 'number',
            'shower_count' => 'number',
            'electrical_installation' => 'text',
            'air_conditioning' => 'text',
            'purpose' => 'text',
            'purchase_price' => 'text',
            'shipping_cost' => 'text',
            'official_document_type' => 'text',
            'official_document_location' => 'text',
        ]],
        'car' => ['name' => 'Voitures', 'prefix' => 'VOI', 'fields' => ['inspection_date' => 'date', 'fuel_type' => 'text', 'odometer_km' => 'number', 'counter_at_purchase' => 'text', 'purchase_price' => 'text', 'shipping_cost' => 'text', 'official_document_type' => 'text', 'official_document_location' => 'text']],
        'truck_dumper' => ['name' => 'Camions et bennes', 'prefix' => 'CAM', 'fields' => [
            'vehicle_type' => 'text',
            'manufacturer' => 'text',
            'manufacture_date' => 'text',
            'engine_model' => 'text',
            'engine_output_hp' => 'number',
            'permissible_combination_weight_kg' => 'number',
            'axle_1_weight_kg' => 'number',
            'axle_2_weight_kg' => 'number',
            'axle_3_weight_kg' => 'number',
            'identification_source' => 'text',
            'payload_tonnes' => 'number',
            'fuel_type' => 'text',
            'odometer_km' => 'number',
            'counter_at_purchase' => 'text',
            'purchase_price' => 'text',
            'shipping_cost' => 'text',
            'official_document_type' => 'text',
            'official_document_location' => 'text',
        ]],
    ];

    /** Vehicles count kilometres between fill-ups. */
    public const FUEL_KILOMETRE_CATEGORY_CODES = ['car', 'truck_dumper'];

    /** Assets that never take fuel. */
    public const FUEL_FREE_CATEGORY_CODES = ['formwork_scaffolding', 'portacabin'];

    /**
     * The counter a maintenance is read against: the same as for fuel
     * (km for vehicles, hours for engines), none for assets without engine.
     */
    public static function maintenanceMeterUnit(?string $categoryCode): ?string
    {
        return self::fuelMeterUnit($categoryCode);
    }

    /**
     * The counter read at each fill-up: "km" for vehicles, "hours" for engines
     * and machines, null for assets that take no fuel.
     */
    public static function fuelMeterUnit(?string $categoryCode): ?string
    {
        if (in_array($categoryCode, self::FUEL_FREE_CATEGORY_CODES, true)) {
            return null;
        }

        return in_array($categoryCode, self::FUEL_KILOMETRE_CATEGORY_CODES, true) ? 'km' : 'hours';
    }

    public static function assetCode(string $categoryCode, int $equipmentId): string
    {
        $prefix = self::ASSET_CATEGORIES[$categoryCode]['prefix'];

        return 'A.H-'.$prefix.'-'.str_pad((string) $equipmentId, 3, '0', STR_PAD_LEFT);
    }

    public function equipment(): HasMany
    {
        return $this->hasMany(Equipment::class);
    }

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }
}
