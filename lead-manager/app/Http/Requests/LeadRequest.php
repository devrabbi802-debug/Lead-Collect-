<?php

namespace App\Http\Requests;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class LeadRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $website = trim((string) $this->input('website', ''));

        if (str_starts_with($website, '//')) {
            $website = 'https:'.$website;
        } elseif ($website !== '' && ! preg_match('#^https?://#i', $website)) {
            $website = 'https://'.$website;
        }

        $this->merge(['website' => $website !== '' ? $website : null]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'category' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:100'],
            'emails' => ['nullable', 'string', 'max:2000'],
            'website' => ['nullable', 'string', 'max:2048', 'url:http,https'],
            'logo_url' => ['nullable', 'string', 'max:2048', 'url:http,https'],
            'description' => ['nullable', 'string', 'max:5000'],
            'address' => ['nullable', 'string', 'max:1000'],
            'rating' => ['nullable', 'numeric', 'between:0,5'],
            'reviews' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'google_maps_url' => ['nullable', 'string', 'max:2048', 'url:http,https'],
            'socials' => ['nullable', 'array'],
            'socials.*' => ['nullable', 'string', 'max:2048', 'url:http,https'],
            'business_status' => ['nullable', 'string', 'max:255'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'place_id' => ['nullable', 'string', 'max:255'],
            'source' => ['nullable', 'string', 'max:255'],
            'search_category' => ['nullable', 'string', 'max:255'],
            'search_location' => ['nullable', 'string', 'max:255'],
            'collected_at' => ['nullable', 'date'],
            'status' => ['required', Rule::enum(LeadStatus::class)],
            'contact_method' => ['nullable', Rule::enum(ContactMethod::class)],
            'whatsapp_status' => ['nullable', Rule::enum(WhatsAppStatus::class)],
            'is_starred' => ['nullable', 'boolean'],
            'follow_up_at' => ['nullable', 'date'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'name' => 'company name',
            'emails' => 'emails',
            'socials.facebook' => 'Facebook URL',
            'socials.instagram' => 'Instagram URL',
            'socials.linkedin' => 'LinkedIn URL',
            'socials.twitter' => 'X / Twitter URL',
            'socials.youtube' => 'YouTube URL',
            'socials.tiktok' => 'TikTok URL',
            'place_id' => 'Place ID',
            'contact_method' => 'contacted via',
            'whatsapp_status' => 'WhatsApp status',
            'follow_up_at' => 'follow-up date',
            'collected_at' => 'collected date',
        ];
    }
}
