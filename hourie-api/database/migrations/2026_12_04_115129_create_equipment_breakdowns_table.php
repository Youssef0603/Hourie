<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Breakdowns reported on a machine: reported -> in_progress -> repaired.
     * A repair writes a maintenance record, marked so it never counts as the
     * planned service.
     */
    public function up(): void
    {
        Schema::create('equipment_breakdowns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('equipment_id')->constrained('equipment')->cascadeOnDelete();
            $table->foreignId('project_id')->nullable()->constrained('projects')->nullOnDelete();
            $table->string('status', 20)->index();
            $table->date('reported_on');
            $table->string('reported_by_name')->nullable();
            $table->foreignId('reported_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('description');
            $table->boolean('is_stopped')->default(true);
            $table->foreignId('taken_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->date('taken_on')->nullable();
            $table->date('expected_on')->nullable();
            $table->date('repaired_on')->nullable();
            $table->foreignId('repaired_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('repair_description')->nullable();
            $table->decimal('cost', 14, 2)->nullable();
            $table->foreignId('maintenance_id')->nullable()->constrained('equipment_maintenances')->nullOnDelete();
            $table->timestamps();

            $table->index(['equipment_id', 'status']);
        });

        Schema::create('equipment_breakdown_photos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('equipment_breakdown_id')->constrained('equipment_breakdowns')->cascadeOnDelete();
            $table->foreignId('uploaded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('stage', 10);
            $table->string('disk', 50);
            $table->string('path');
            $table->string('original_name');
            $table->string('mime_type', 100);
            $table->unsignedBigInteger('size_bytes');
            $table->timestamps();
        });

        Schema::table('equipment_maintenances', function (Blueprint $table) {
            $table->boolean('from_breakdown')->default(false)->after('observations');
        });
    }

    public function down(): void
    {
        Schema::table('equipment_maintenances', fn (Blueprint $table) => $table->dropColumn('from_breakdown'));
        Schema::dropIfExists('equipment_breakdown_photos');
        Schema::dropIfExists('equipment_breakdowns');
    }
};
