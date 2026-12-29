<?php

namespace App\Models;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Support\LeadNormalizer;
use Database\Factories\LeadFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'import_id',
    'place_id',
    'name',
    'category',
    'phone',
    'emails',
    'website',
    'logo_url',
    'description',
    'address',
    'rating',
    'reviews',
    'google_maps_url',
    'socials',
    'business_status',
    'latitude',
    'longitude',
    'source',
    'search_category',
    'search_location',
    'collected_at',
    'status',
    'contact_method',
    'whatsapp_status',
    'whatsapp_checked_at',
    'is_starred',
    'follow_up_at',
    'last_contacted_at',
])]
class Lead extends Model
{
    /** @use HasFactory<LeadFactory> */
    use HasFactory;

    /**
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'new',
        'whatsapp_status' => 'no',
        'is_starred' => false,
    ];

    protected static function booted(): void
    {
        static::saving(function (Lead $lead): void {
            $lead->dedupe_key = LeadNormalizer::dedupeKey([
                'place_id' => $lead->place_id,
                'name' => $lead->name,
                'phone' => $lead->phone,
                'address' => $lead->address,
            ]);
            $lead->match_name = LeadNormalizer::matchName($lead->name) ?: null;
            $lead->match_phone = LeadNormalizer::matchPhone($lead->phone) ?: null;
            $lead->match_address = LeadNormalizer::matchAddress($lead->address) ?: null;
        });
    }

    /**
     * Find an existing lead that represents the same business.
     *
     * Rules:
     *  1. Same Place ID (case-insensitive) is always a duplicate.
     *  2. Same loose name + same phone (ignoring country/trunk-zero formatting)
     *     when the addresses do not conflict.
     *  3. Same loose name + same loose address when the phones do not conflict.
     *
     * Two records with the same brand name and phone but different non-empty
     * addresses are treated as separate branches, not duplicates.
     *
     * @param  array<string, mixed>  $attributes
     */
    public static function findDuplicate(array $attributes, ?int $ignoreId = null): ?Lead
    {
        $placeId = strtolower(LeadNormalizer::cleanText($attributes['place_id'] ?? ''));
        $name = LeadNormalizer::matchName($attributes['name'] ?? '');
        $phone = LeadNormalizer::matchPhone($attributes['phone'] ?? '');
        $address = LeadNormalizer::matchAddress($attributes['address'] ?? '');

        $query = static::query();
        if ($ignoreId !== null) {
            $query->whereKeyNot($ignoreId);
        }

        if ($placeId !== '') {
            $byPlace = (clone $query)->where('dedupe_key', 'pid:'.$placeId)->first();
            if ($byPlace !== null) {
                return $byPlace;
            }
        }

        if ($name === '' || ($phone === '' && $address === '')) {
            return null;
        }

        $candidates = (clone $query)
            ->where('match_name', $name)
            ->where(function (Builder $nested) use ($phone, $address): void {
                if ($phone !== '') {
                    $nested->orWhere('match_phone', $phone);
                }
                if ($address !== '') {
                    $nested->orWhere('match_address', $address);
                }
            })
            ->get();

        foreach ($candidates as $candidate) {
            $candidatePhone = (string) ($candidate->match_phone ?? '');
            $candidateAddress = (string) ($candidate->match_address ?? '');
            $phoneMatches = $phone !== '' && $candidatePhone === $phone;
            $addressMatches = $address !== '' && $candidateAddress === $address;

            if (! $phoneMatches && ! $addressMatches) {
                continue;
            }

            if ($phoneMatches && ! $addressMatches && $address !== '' && $candidateAddress !== '') {
                continue;
            }

            if ($addressMatches && ! $phoneMatches && $phone !== '' && $candidatePhone !== '') {
                continue;
            }

            return $candidate;
        }

        return null;
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'emails' => 'array',
            'socials' => 'array',
            'rating' => 'float',
            'reviews' => 'integer',
            'latitude' => 'float',
            'longitude' => 'float',
            'collected_at' => 'datetime',
            'status' => LeadStatus::class,
            'contact_method' => ContactMethod::class,
            'whatsapp_status' => WhatsAppStatus::class,
            'whatsapp_checked_at' => 'datetime',
            'is_starred' => 'boolean',
            'follow_up_at' => 'date',
            'last_contacted_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Import, $this>
     */
    public function import(): BelongsTo
    {
        return $this->belongsTo(Import::class);
    }

    /**
     * @return BelongsToMany<Tag, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class);
    }

    /**
     * @return HasMany<LeadNote, $this>
     */
    public function notes(): HasMany
    {
        return $this->hasMany(LeadNote::class)->orderByDesc('created_at')->orderByDesc('id');
    }

    /**
     * @return Attribute<string, never>
     */
    protected function monogram(): Attribute
    {
        return Attribute::get(function (): string {
            $words = preg_split('/\s+/u', $this->name ?? '') ?: [];
            $letters = '';
            foreach ($words as $word) {
                if ($word === '') {
                    continue;
                }
                $letters .= mb_strtoupper(mb_substr($word, 0, 1));
                if (mb_strlen($letters) === 2) {
                    break;
                }
            }

            return $letters !== '' ? $letters : '?';
        });
    }

    public function hasWebsite(): bool
    {
        return is_string($this->website) && $this->website !== '';
    }

    public function hasEmail(): bool
    {
        return count($this->emails ?? []) > 0;
    }

    public function hasPhone(): bool
    {
        return is_string($this->phone) && $this->phone !== '';
    }

    public function primaryEmail(): ?string
    {
        return $this->emails[0] ?? null;
    }

    public function websiteHost(): string
    {
        return LeadNormalizer::displayDomain($this->website);
    }

    /**
     * @return array<int, array{key: string, label: string, url: string}>
     */
    public function socialProfiles(): array
    {
        $profiles = [];
        foreach (LeadNormalizer::SOCIAL_LABELS as $key => $label) {
            $url = $this->socials[$key] ?? null;
            if (is_string($url) && $url !== '') {
                $profiles[] = ['key' => $key, 'label' => $label, 'url' => $url];
            }
        }

        return $profiles;
    }

    public function isFollowUpDue(): bool
    {
        return $this->follow_up_at !== null
            && $this->follow_up_at->lte(today())
            && ! $this->status->isClosed();
    }

    public function mapsUrl(): string
    {
        $url = trim((string) $this->google_maps_url);

        return $url !== '' ? $url : LeadNormalizer::buildMapsLink($this->place_id);
    }

    /**
     * Phone number in the international digits-only format WhatsApp expects.
     */
    public function whatsappNumber(): string
    {
        $digits = preg_replace('/\D+/', '', (string) $this->phone) ?? '';
        if ($digits === '') {
            return '';
        }

        if (str_starts_with($digits, '00')) {
            return ltrim(substr($digits, 2), '0');
        }

        if (str_starts_with($digits, '0')) {
            $countryCode = preg_replace('/\D+/', '', (string) config('maplead.whatsapp.country_code', '880')) ?? '';

            return $countryCode.substr($digits, 1);
        }

        return $digits;
    }

    /**
     * Click-to-chat URL with the configured prefilled message.
     * Supports {name}, {category} and {location} placeholders.
     */
    public function whatsappUrl(): string
    {
        $number = $this->whatsappNumber();
        if ($number === '') {
            return '';
        }

        $template = (string) config('maplead.whatsapp.message', '');
        $message = str_replace(
            ['{name}', '{category}', '{location}'],
            [(string) $this->name, (string) ($this->category ?? ''), (string) ($this->search_location ?? '')],
            $template,
        );

        $hasText = trim($message) !== '';
        $encodedMessage = rawurlencode($message);
        $target = strtolower(trim((string) config('maplead.whatsapp.target', 'web')));

        if (in_array($target, ['app', 'desktop', 'whatsapp'], true)) {
            return 'whatsapp://send?phone='.$number.($hasText ? '&text='.$encodedMessage : '');
        }

        if (in_array($target, ['wa.me', 'wa_me', 'wame', 'redirect'], true)) {
            return 'https://wa.me/'.$number.($hasText ? '?text='.$encodedMessage : '');
        }

        return 'https://web.whatsapp.com/send?phone='.$number.($hasText ? '&text='.$encodedMessage : '');
    }

    /**
     * Update the pipeline status and stamp the first contact time when outreach starts.
     */
    public function changeStatus(LeadStatus $status): void
    {
        $this->status = $status;

        if ($status !== LeadStatus::New && $status !== LeadStatus::Lost && $this->last_contacted_at === null) {
            $this->last_contacted_at = now();
        }

        $this->save();
    }

    /**
     * Update the outbound channel used to contact this lead and stamp the first contact time.
     */
    public function changeContactMethod(?ContactMethod $method): void
    {
        $this->contact_method = $method;

        if ($method !== null && $this->last_contacted_at === null) {
            $this->last_contacted_at = now();
        }

        $this->save();
    }

    /**
     * Save whether this lead's phone number is reachable on WhatsApp.
     */
    public function changeWhatsAppStatus(?WhatsAppStatus $status): void
    {
        $this->whatsapp_status = $status ?? WhatsAppStatus::No;
        $this->whatsapp_checked_at = now();
        $this->save();
    }

    /**
     * Save the result of an automatic WhatsApp availability check.
     */
    public function applyWhatsAppCheck(WhatsAppStatus $status): void
    {
        $this->whatsapp_status = $status;
        $this->whatsapp_checked_at = now();
        $this->save();
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    #[Scope]
    protected function filter(Builder $query, array $filters): void
    {
        $query->search($filters['q'] ?? null)
            ->withStatus($filters['status'] ?? null)
            ->filterContactMethod($filters['contact_method'] ?? null)
            ->filterWhatsAppStatus($filters['whatsapp_status'] ?? null)
            ->filterEmail($filters['email'] ?? null)
            ->filterWebsite($filters['website'] ?? null)
            ->filterPhone($filters['phone'] ?? null)
            ->filterCategory($filters['category'] ?? null)
            ->filterLocation($filters['location'] ?? null)
            ->filterSource($filters['source'] ?? null)
            ->filterTag($filters['tag'] ?? null)
            ->filterFollowUp($filters['follow_up'] ?? null)
            ->sortBy($filters['sort'] ?? null);

        if (($filters['starred'] ?? null) === '1') {
            $query->where('is_starred', true);
        }
    }

    #[Scope]
    protected function search(Builder $query, ?string $term): void
    {
        $term = trim((string) $term);
        if ($term === '') {
            return;
        }

        $columns = [
            'name', 'category', 'phone', 'address', 'description', 'website',
            'place_id', 'emails', 'search_category', 'search_location', 'source', 'business_status',
        ];

        $tokens = array_slice(preg_split('/\s+/u', $term) ?: [], 0, 6);
        foreach ($tokens as $token) {
            if ($token === '') {
                continue;
            }
            $pattern = '%'.$token.'%';
            $query->where(function (Builder $nested) use ($columns, $pattern): void {
                foreach ($columns as $column) {
                    $nested->orWhereLike($column, $pattern, caseSensitive: false);
                }
            });
        }
    }

    #[Scope]
    protected function withStatus(Builder $query, ?string $status): void
    {
        if ($status === null || ! LeadStatus::tryFrom($status) instanceof LeadStatus) {
            return;
        }

        $query->where('status', $status);
    }

    #[Scope]
    protected function filterContactMethod(Builder $query, ?string $method): void
    {
        if ($method === 'none') {
            $query->whereNull('contact_method');

            return;
        }

        if ($method !== null && ContactMethod::tryFrom($method) instanceof ContactMethod) {
            $query->where('contact_method', $method);
        }
    }

    #[Scope]
    protected function filterWhatsAppStatus(Builder $query, ?string $status): void
    {
        if ($status === WhatsAppStatus::No->value) {
            $query->where(function (Builder $nested): void {
                $nested->where('whatsapp_status', WhatsAppStatus::No->value)
                    ->orWhereNull('whatsapp_status');
            });

            return;
        }

        if ($status !== null && WhatsAppStatus::tryFrom($status) instanceof WhatsAppStatus) {
            $query->where('whatsapp_status', $status);
        }
    }

    #[Scope]
    protected function filterEmail(Builder $query, ?string $flag): void
    {
        if ($flag === 'yes') {
            $query->whereNotNull('emails')->whereJsonLength('emails', '>', 0);
        } elseif ($flag === 'no') {
            $query->where(function (Builder $nested): void {
                $nested->whereNull('emails')->orWhereJsonLength('emails', 0);
            });
        }
    }

    #[Scope]
    protected function filterWebsite(Builder $query, ?string $flag): void
    {
        if ($flag === 'yes') {
            $query->whereNotNull('website')->where('website', '!=', '');
        } elseif ($flag === 'no') {
            $query->where(function (Builder $nested): void {
                $nested->whereNull('website')->orWhere('website', '');
            });
        }
    }

    #[Scope]
    protected function filterPhone(Builder $query, ?string $flag): void
    {
        if ($flag === 'yes') {
            $query->whereNotNull('phone')->where('phone', '!=', '');
        } elseif ($flag === 'no') {
            $query->where(function (Builder $nested): void {
                $nested->whereNull('phone')->orWhere('phone', '');
            });
        }
    }

    #[Scope]
    protected function filterCategory(Builder $query, ?string $category): void
    {
        if ($category !== null && $category !== '') {
            $query->where('category', $category);
        }
    }

    #[Scope]
    protected function filterLocation(Builder $query, ?string $location): void
    {
        if ($location !== null && $location !== '') {
            $query->where('search_location', $location);
        }
    }

    #[Scope]
    protected function filterSource(Builder $query, ?string $source): void
    {
        if ($source !== null && $source !== '') {
            $query->where('source', $source);
        }
    }

    #[Scope]
    protected function filterTag(Builder $query, mixed $tagId): void
    {
        if ($tagId === null || $tagId === '' || ! is_numeric($tagId)) {
            return;
        }

        $query->whereHas('tags', fn (Builder $tags) => $tags->whereKey((int) $tagId));
    }

    #[Scope]
    protected function filterFollowUp(Builder $query, ?string $flag): void
    {
        $openStatuses = [LeadStatus::Converted->value, LeadStatus::Lost->value];

        if ($flag === 'due') {
            $query->whereNotNull('follow_up_at')
                ->whereDate('follow_up_at', '<=', today())
                ->whereNotIn('status', $openStatuses);
        } elseif ($flag === 'upcoming') {
            $query->whereNotNull('follow_up_at')
                ->whereDate('follow_up_at', '>', today())
                ->whereNotIn('status', $openStatuses);
        } elseif ($flag === 'none') {
            $query->whereNull('follow_up_at');
        }
    }

    #[Scope]
    protected function sortBy(Builder $query, ?string $sort): void
    {
        match ($sort) {
            'oldest' => $query->orderBy('created_at')->orderBy('id'),
            'collected' => $query->orderByDesc('collected_at')->orderByDesc('id'),
            'name' => $query->orderBy('name'),
            'rating' => $query->orderByDesc('rating')->orderByDesc('reviews'),
            'reviews' => $query->orderByDesc('reviews'),
            'follow_up' => $query->orderByRaw('CASE WHEN follow_up_at IS NULL THEN 1 ELSE 0 END')
                ->orderBy('follow_up_at'),
            default => $query->orderByDesc('created_at')->orderByDesc('id'),
        };
    }
}
