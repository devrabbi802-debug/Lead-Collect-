<?php

namespace Database\Factories;

use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Models\Lead;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Lead>
 */
class LeadFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'place_id' => 'ChIJ'.fake()->unique()->regexify('[A-Za-z0-9]{20}'),
            'name' => fake()->unique()->company(),
            'category' => fake()->randomElement(['Restaurant', 'Coffee Shop', 'Dental Clinic', 'Real Estate Agency', 'Gym']),
            'phone' => fake()->numerify('+880 17########'),
            'emails' => [fake()->unique()->safeEmail()],
            'website' => 'https://'.fake()->unique()->domainName(),
            'logo_url' => null,
            'description' => fake()->sentence(12),
            'address' => fake()->address(),
            'rating' => fake()->randomFloat(1, 3, 5),
            'reviews' => fake()->numberBetween(5, 900),
            'google_maps_url' => null,
            'socials' => ['facebook' => 'https://facebook.com/'.fake()->userName()],
            'business_status' => 'OPERATIONAL',
            'latitude' => fake()->latitude(23.6, 23.9),
            'longitude' => fake()->longitude(90.2, 90.5),
            'source' => 'google_maps',
            'search_category' => 'coffee shops',
            'search_location' => fake()->city(),
            'collected_at' => now()->subDays(fake()->numberBetween(0, 20)),
            'status' => LeadStatus::New,
            'whatsapp_status' => WhatsAppStatus::No,
            'is_starred' => false,
            'follow_up_at' => null,
            'last_contacted_at' => null,
        ];
    }

    public function withoutWebsite(): static
    {
        return $this->state(fn (array $attributes): array => [
            'website' => null,
            'logo_url' => null,
            'emails' => [],
            'socials' => [],
        ]);
    }

    public function status(LeadStatus $status): static
    {
        return $this->state(fn (array $attributes): array => [
            'status' => $status,
        ]);
    }

    public function starred(): static
    {
        return $this->state(fn (array $attributes): array => [
            'is_starred' => true,
        ]);
    }
}
