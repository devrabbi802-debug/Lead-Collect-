<?php

namespace Database\Seeders;

use App\Models\Tag;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        User::query()->updateOrCreate(
            ['email' => config('maplead.admin.email')],
            [
                'name' => config('maplead.admin.name'),
                'password' => Hash::make(config('maplead.admin.password')),
            ],
        );

        $starterTags = [
            ['name' => 'Hot', 'color' => 'red'],
            ['name' => 'Follow Up', 'color' => 'amber'],
            ['name' => 'Priority', 'color' => 'violet'],
        ];

        foreach ($starterTags as $starterTag) {
            Tag::query()->firstOrCreate(['name' => $starterTag['name']], ['color' => $starterTag['color']]);
        }
    }
}
