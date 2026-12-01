<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A bond released by the bank, or a policy cancelled before its end,
     * is closed: it keeps its history but stops being followed.
     */
    public function up(): void
    {
        Schema::table('bonds', function (Blueprint $table): void {
            $table->date('released_on')->nullable()->after('expires_on');
            $table->string('closing_note', 500)->nullable()->after('released_on');
        });

        Schema::table('insurance_policies', function (Blueprint $table): void {
            $table->date('cancelled_on')->nullable()->after('ends_on');
            $table->string('closing_note', 500)->nullable()->after('cancelled_on');
        });
    }

    public function down(): void
    {
        Schema::table('bonds', function (Blueprint $table): void {
            $table->dropColumn(['released_on', 'closing_note']);
        });

        Schema::table('insurance_policies', function (Blueprint $table): void {
            $table->dropColumn(['cancelled_on', 'closing_note']);
        });
    }
};
