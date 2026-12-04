<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Who did the repair (our staff or an outsider), apart from who typed it in. */
    public function up(): void
    {
        Schema::table('equipment_breakdowns', function (Blueprint $table) {
            $table->foreignId('repairer_employee_id')->nullable()->after('repaired_by_user_id')->constrained('employees')->nullOnDelete();
            $table->string('repairer_name')->nullable()->after('repairer_employee_id');
        });
    }

    public function down(): void
    {
        Schema::table('equipment_breakdowns', function (Blueprint $table) {
            $table->dropConstrainedForeignId('repairer_employee_id');
            $table->dropColumn('repairer_name');
        });
    }
};
