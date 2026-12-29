<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Support\LeadNormalizer;
use Illuminate\Http\JsonResponse;

class SyncLeadController extends Controller
{
    /**
     * Return every lead in the same shape the MapLead extension uses locally.
     */
    public function leads(): JsonResponse
    {
        $leads = Lead::query()->with('tags')->orderBy('id')->get();

        return response()->json([
            'count' => $leads->count(),
            'generated_at' => now()->toIso8601String(),
            'leads' => $leads->map(fn (Lead $lead): array => $this->transform($lead))->values()->all(),
        ]);
    }

    public function ping(): JsonResponse
    {
        return response()->json([
            'ok' => true,
            'app' => config('app.name'),
            'leads' => Lead::query()->count(),
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function transform(Lead $lead): array
    {
        $website = LeadNormalizer::normalizeWebsiteUrl($lead->website ?? '');

        return [
            'id' => $lead->place_id ?: $lead->dedupe_key,
            'placeId' => $lead->place_id ?? '',
            'name' => $lead->name,
            'category' => $lead->category ?? '',
            'address' => $lead->address ?? '',
            'phone' => $lead->phone ?? '',
            'website' => $website,
            'websiteLabel' => '',
            'googleMapsUrl' => $lead->mapsUrl(),
            'rating' => $lead->rating,
            'reviews' => $lead->reviews,
            'description' => $lead->description ?? '',
            'logoUrl' => $lead->logo_url ?? '',
            'emails' => array_values($lead->emails ?? []),
            'socials' => (object) ($lead->socials ?? []),
            'latitude' => $lead->latitude,
            'longitude' => $lead->longitude,
            'businessStatus' => $lead->business_status ?? '',
            'source' => $lead->source ?? '',
            'searchCategory' => $lead->search_category ?? '',
            'searchLocation' => $lead->search_location ?? '',
            'collectedAt' => $lead->collected_at?->toIso8601String() ?? '',
            'status' => $lead->status->value,
            'statusLabel' => $lead->status->label(),
            'contactMethod' => $lead->contact_method?->value,
            'contactMethodLabel' => $lead->contact_method?->label(),
            'whatsappStatus' => $lead->whatsapp_status?->value,
            'whatsappStatusLabel' => $lead->whatsapp_status?->label(),
            'tags' => $lead->tags->pluck('name')->values()->all(),
            'followUpAt' => $lead->follow_up_at?->toDateString(),
            'lastContactedAt' => $lead->last_contacted_at?->toIso8601String(),
        ];
    }
}
