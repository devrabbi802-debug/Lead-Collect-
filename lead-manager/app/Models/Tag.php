<?php

namespace App\Models;

use Database\Factories\TagFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['name', 'color'])]
class Tag extends Model
{
    /** @use HasFactory<TagFactory> */
    use HasFactory;

    /**
     * @var array<int, string>
     */
    public const COLORS = ['slate', 'green', 'amber', 'red', 'blue', 'violet', 'pink'];

    /**
     * @return BelongsToMany<Lead, $this>
     */
    public function leads(): BelongsToMany
    {
        return $this->belongsToMany(Lead::class);
    }

    public function colorClass(): string
    {
        $color = in_array($this->color, self::COLORS, true) ? $this->color : 'slate';

        return 'tag-'.$color;
    }
}
