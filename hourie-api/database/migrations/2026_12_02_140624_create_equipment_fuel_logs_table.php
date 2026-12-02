<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Fill-ups of a machine: litres, price and the counter (km or engine hours)
     * read at the pump, so its consumption and cost can be followed.
     */
    public function up(): void
    {
        Schema::create('equipment_fuel_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('equipment_id')->constrained('equipment')->cascadeOnDelete();
            $table->foreignId('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->foreignId('operator_employee_id')->nullable()->constrained('employees')->nullOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->date('filled_on');
            $table->decimal('litres', 10, 2);
            $table->decimal('unit_price', 12, 2)->nullable();
            $table->decimal('meter_reading', 12, 2);
            $table->string('meter_unit', 10);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['equipment_id', 'filled_on']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipment_fuel_logs');
    }
};
