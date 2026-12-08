<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('equipment_fuel_logs', function (Blueprint $table) {
            // What this fill-up did to the machine's counter, so it can be undone.
            $table->boolean('moved_counter')->default(false)->after('meter_unit');
            $table->decimal('counter_before', 12, 2)->nullable()->after('moved_counter');
        });
    }

    public function down(): void
    {
        Schema::table('equipment_fuel_logs', function (Blueprint $table) {
            $table->dropColumn(['moved_counter', 'counter_before']);
        });
    }
};
