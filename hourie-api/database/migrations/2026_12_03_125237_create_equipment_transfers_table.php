<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A transfer of a machine between sites, from the request to its arrival:
     * requested -> planned -> in_transit -> received, or refused / cancelled.
     * Each step is kept as an event, with who did it and when.
     */
    public function up(): void
    {
        Schema::create('equipment_transfers', function (Blueprint $table) {
            $table->id();
            $table->string('status', 20)->index();
            $table->foreignId('equipment_category_id')->nullable()->constrained('equipment_categories')->nullOnDelete();
            $table->foreignId('equipment_id')->nullable()->constrained('equipment')->nullOnDelete();
            $table->foreignId('from_project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->foreignId('to_project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->foreignId('to_location_id')->nullable()->constrained('locations')->nullOnDelete();
            $table->foreignId('requested_by_employee_id')->nullable()->constrained('employees')->nullOnDelete();
            $table->string('requested_by_name')->nullable();
            $table->date('needed_on')->nullable();
            $table->date('planned_on')->nullable();
            $table->date('departed_on')->nullable();
            $table->decimal('departure_reading', 12, 2)->nullable();
            $table->boolean('departure_confirmed')->default(true);
            $table->date('arrived_on')->nullable();
            $table->decimal('arrival_reading', 12, 2)->nullable();
            $table->string('arrival_condition', 10)->nullable();
            $table->text('notes')->nullable();
            $table->string('closing_note', 500)->nullable();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['equipment_id', 'status']);
        });

        Schema::create('equipment_transfer_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('equipment_transfer_id')->constrained('equipment_transfers')->cascadeOnDelete();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action', 30);
            $table->json('details')->nullable();
            $table->timestamp('occurred_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipment_transfer_events');
        Schema::dropIfExists('equipment_transfers');
    }
};
