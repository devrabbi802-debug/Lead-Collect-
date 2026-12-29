<?php

namespace App\Enums;

enum WhatsAppStatus: string
{
    case Yes = 'yes';
    case No = 'no';

    public function label(): string
    {
        return match ($this) {
            self::Yes => 'Has WhatsApp',
            self::No => 'No WhatsApp',
        };
    }

    public function shortLabel(): string
    {
        return match ($this) {
            self::Yes => 'WhatsApp ✓',
            self::No => 'No WhatsApp',
        };
    }

    public function tone(): string
    {
        return match ($this) {
            self::Yes => 'yes',
            self::No => 'no',
        };
    }

    /**
     * @return array<int, string>
     */
    public static function values(): array
    {
        return array_map(fn (self $status): string => $status->value, self::cases());
    }
}
