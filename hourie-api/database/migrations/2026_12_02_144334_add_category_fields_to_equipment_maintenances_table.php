<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Maintenance for every kind of equipment: the counter columns
     * (engine_hours, maintenance_interval_hours, next_maintenance_engine_hours)
     * now hold the machine's own counter, in km for vehicles or hours for
     * engines, named by meter_unit; plus the checks of vehicles and machines.
     */
    public function up(): void
    {
        Schema::table('equipment_maintenances', function (Blueprint $table) {
            $table->string('meter_unit', 10)->nullable()->after('engine_hours');
            $table->boolean('tyres_serviced')->nullable()->after('coolant_serviced');
            $table->boolean('brakes_serviced')->nullable()->after('tyres_serviced');
            $table->boolean('hydraulic_oil_changed')->nullable()->after('brakes_serviced');
            $table->boolean('greasing_done')->nullable()->after('hydraulic_oil_changed');
        });
    }

    public function down(): void
    {
        Schema::table('equipment_maintenances', function (Blueprint $table) {
            $table->dropColumn(['meter_unit', 'tyres_serviced', 'brakes_serviced', 'hydraulic_oil_changed', 'greasing_done']);
        });
    }
};
