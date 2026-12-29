<?php

namespace Database\Factories;

use App\Models\Import;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Import>
 */
class ImportFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => null,
            'original_filename' => 'maplead-export.xlsx',
            'format' => 'xlsx',
            'status' => 'completed',
            'total_rows' => 3,
            'imported_count' => 3,
            'updated_count' => 0,
            'skipped_count' => 0,
            'failed_count' => 0,
            'row_errors' => null,
            'error_message' => null,
        ];
    }
}
