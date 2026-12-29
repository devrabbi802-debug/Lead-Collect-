<?php

use App\Support\LeadNormalizer;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('leads', function (Blueprint $table): void {
            $table->string('match_name')->nullable()->index();
            $table->string('match_phone', 32)->nullable()->index();
            $table->string('match_address')->nullable()->index();
        });

        DB::table('leads')
            ->select(['id', 'name', 'phone', 'address'])
            ->chunkById(200, function ($leads): void {
                foreach ($leads as $lead) {
                    DB::table('leads')->where('id', $lead->id)->update([
                        'match_name' => LeadNormalizer::matchName($lead->name) ?: null,
                        'match_phone' => LeadNormalizer::matchPhone($lead->phone) ?: null,
                        'match_address' => LeadNormalizer::matchAddress($lead->address) ?: null,
                    ]);
                }
            });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('leads', function (Blueprint $table): void {
            $table->dropIndex(['match_name']);
            $table->dropIndex(['match_phone']);
            $table->dropIndex(['match_address']);
            $table->dropColumn(['match_name', 'match_phone', 'match_address']);
        });
    }
};
