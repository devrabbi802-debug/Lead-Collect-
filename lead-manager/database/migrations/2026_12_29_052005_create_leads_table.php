<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('leads', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('import_id')->nullable()->constrained()->nullOnDelete();
            $table->string('dedupe_key')->unique();
            $table->string('place_id')->nullable()->index();
            $table->string('name')->index();
            $table->string('category')->nullable()->index();
            $table->string('phone')->nullable();
            $table->json('emails')->nullable();
            $table->text('website')->nullable();
            $table->text('logo_url')->nullable();
            $table->text('description')->nullable();
            $table->text('address')->nullable();
            $table->decimal('rating', 2, 1)->nullable();
            $table->unsignedInteger('reviews')->nullable();
            $table->text('google_maps_url')->nullable();
            $table->json('socials')->nullable();
            $table->string('business_status')->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->string('source')->nullable();
            $table->string('search_category')->nullable();
            $table->string('search_location')->nullable();
            $table->timestamp('collected_at')->nullable();
            $table->string('status', 20)->default('new')->index();
            $table->boolean('is_starred')->default(false);
            $table->date('follow_up_at')->nullable()->index();
            $table->timestamp('last_contacted_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'created_at']);
            $table->index(['follow_up_at', 'status']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('leads');
    }
};
