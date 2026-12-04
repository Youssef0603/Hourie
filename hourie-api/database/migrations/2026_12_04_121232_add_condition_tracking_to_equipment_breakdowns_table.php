<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Remembers the machine's état a stopping breakdown replaced, to give it back on repair. */
    public function up(): void
    {
        Schema::table('equipment_breakdowns', function (Blueprint $table) {
            $table->boolean('changed_condition')->default(false)->after('is_stopped');
            $table->string('condition_before', 100)->nullable()->after('changed_condition');
        });
    }

    public function down(): void
    {
        Schema::table('equipment_breakdowns', fn (Blueprint $table) => $table->dropColumn(['changed_condition', 'condition_before']));
    }
};
