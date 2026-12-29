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
            ->where('whatsapp_status', WhatsAppStatus::No->value)
            ->update(['whatsapp_status' => null]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Data migration: manual WhatsApp statuses are not reverted.
    }
};
