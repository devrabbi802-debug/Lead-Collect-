<?php

namespace App\Enums;

enum ContactMethod: string
{
    case WhatsApp = 'whatsapp';
    case Email = 'email';
    case Instagram = 'instagram';
    case Other = 'other';

    public function label(): string
    {
        return match ($this) {
            self::WhatsApp => 'WhatsApp',
            self::Email => 'Email',
            self::Instagram => 'Instagram',
            self::Other => 'Other',
        };
    }

    public function tone(): string
    {
        return match ($this) {
            self::WhatsApp => 'whatsapp',
            self::Email => 'email',
            self::Instagram => 'instagram',
            self::Other => 'other',
        };
    }

    /**
     * @return array<int, string>
     */
    public static function values(): array
    {
        return array_map(fn (self $method): string => $method->value, self::cases());
    }
}
