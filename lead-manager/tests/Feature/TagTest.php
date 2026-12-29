<?php

namespace Tests\Feature;

use App\Models\Lead;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TagTest extends TestCase
{
    use RefreshDatabase;

    public function test_tags_index_shows_tags_with_lead_counts(): void
    {
        $user = User::factory()->create();
        $tag = Tag::factory()->create(['name' => 'Hot Lead', 'color' => 'red']);
        Lead::factory()->count(2)->create()->each(fn (Lead $lead) => $lead->tags()->attach($tag));

        $this->actingAs($user)
            ->get(route('tags.index'))
            ->assertOk()
            ->assertSee('Hot Lead')
            ->assertSee('2 leads');
    }

    public function test_user_can_create_update_and_delete_tags(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('tags.store'), ['name' => ' Priority ', 'color' => 'violet'])
            ->assertRedirect();

        $tag = Tag::query()->firstOrFail();
        $this->assertSame('Priority', $tag->name);
        $this->assertSame('violet', $tag->color);

        $this->actingAs($user)
            ->post(route('tags.store'), ['name' => 'priority', 'color' => 'green'])
            ->assertSessionHasErrors('name');

        $this->actingAs($user)
            ->put(route('tags.update', $tag), ['name' => 'VIP', 'color' => 'green'])
            ->assertRedirect();
        $this->assertSame('VIP', $tag->fresh()->name);
        $this->assertSame('green', $tag->fresh()->color);

        $other = Tag::factory()->create(['name' => 'Other']);
        $this->actingAs($user)
            ->put(route('tags.update', $tag), ['name' => 'other', 'color' => 'green'])
            ->assertSessionHasErrors('name');
        $this->assertSame('VIP', $tag->fresh()->name);
        $this->assertNotEmpty($other);

        $lead = Lead::factory()->create();
        $lead->tags()->attach($tag);

        $this->actingAs($user)
            ->delete(route('tags.destroy', $tag))
            ->assertRedirect();

        $this->assertDatabaseMissing('tags', ['id' => $tag->id]);
        $this->assertDatabaseHas('leads', ['id' => $lead->id]);
        $this->assertSame(0, $lead->fresh()->tags()->count());
    }

    public function test_tag_validation_errors_are_reported(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('tags.store'), ['name' => '', 'color' => 'neon'])
            ->assertSessionHasErrors(['name', 'color']);

        $this->assertSame(0, Tag::query()->count());
    }
}
