<?php

use App\Enums\WhatsAppStatus;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        DB::table('leads')
            ->whereNull('whatsapp_status')
            ->update(['whatsapp_status' => WhatsAppStatus::No->value]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Data migration: existing leads keep their saved status.
    }
};
