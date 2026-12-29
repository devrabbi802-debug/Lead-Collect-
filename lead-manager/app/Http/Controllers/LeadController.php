<?php

namespace App\Http\Controllers;

use App\Enums\ContactMethod;
use App\Enums\LeadStatus;
use App\Enums\WhatsAppStatus;
use App\Exceptions\WhatsAppCheckerException;
use App\Http\Requests\LeadRequest;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\Tag;
use App\Services\LeadExporter;
use App\Services\WhatsAppChecker;
use App\Support\LeadNormalizer;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class LeadController extends Controller
{
    /**
     * Display a filtered, sorted, paginated list of leads.
     */
    public function index(Request $request): View
    {
        $filters = $this->filters($request);
        $perPage = $this->perPage($request);

        $leads = Lead::query()
            ->with('tags')
            ->filter($filters)
            ->paginate($perPage)
            ->withQueryString();

        return view('leads.index', [
            'leads' => $leads,
            'filters' => $filters,
            'statuses' => LeadStatus::cases(),
            'contactMethods' => ContactMethod::cases(),
            'whatsappStatuses' => WhatsAppStatus::cases(),
            'pendingWhatsAppCount' => Lead::query()
                ->whereNotNull('phone')
                ->where('phone', '!=', '')
                ->whereNull('whatsapp_checked_at')
                ->count(),
            'tags' => Tag::query()->orderBy('name')->get(),
            'categories' => Lead::query()->whereNotNull('category')->where('category', '!=', '')->distinct()->orderBy('category')->pluck('category'),
            'locations' => Lead::query()->whereNotNull('search_location')->where('search_location', '!=', '')->distinct()->orderBy('search_location')->pluck('search_location'),
            'sources' => Lead::query()->whereNotNull('source')->where('source', '!=', '')->distinct()->orderBy('source')->pluck('source'),
            'tabs' => [
                'all' => Lead::query()->count(),
                'email' => Lead::query()->whereNotNull('emails')->whereJsonLength('emails', '>', 0)->count(),
                'website' => Lead::query()->whereNotNull('website')->where('website', '!=', '')->count(),
                'no_website' => Lead::query()->where(fn (Builder $query) => $query->whereNull('website')->orWhere('website', ''))->count(),
                'phone' => Lead::query()->whereNotNull('phone')->where('phone', '!=', '')->count(),
                'starred' => Lead::query()->where('is_starred', true)->count(),
                'follow_up' => Lead::query()
                    ->whereNotNull('follow_up_at')
                    ->whereDate('follow_up_at', '<=', today())
                    ->whereNotIn('status', [LeadStatus::Converted->value, LeadStatus::Lost->value])
                    ->count(),
            ],
            'hasActiveFilters' => $this->hasActiveFilters($filters),
        ]);
    }

    public function create(): View
    {
        $lead = new Lead([
            'status' => LeadStatus::New,
            'whatsapp_status' => WhatsAppStatus::No,
            'emails' => [],
            'socials' => [],
        ]);

        return view('leads.form', [
            'lead' => $lead,
            'statuses' => LeadStatus::cases(),
            'contactMethods' => ContactMethod::cases(),
            'whatsappStatuses' => WhatsAppStatus::cases(),
        ]);
    }

    /**
     * @throws ValidationException
     */
    public function store(LeadRequest $request): RedirectResponse
    {
        $data = $this->leadAttributes($request);

        $existing = Lead::findDuplicate($data);
        if ($existing !== null) {
            throw ValidationException::withMessages([
                'name' => "A matching lead already exists: {$existing->name} (#{$existing->id}). Open that lead instead of adding a duplicate.",
            ]);
        }

        $lead = new Lead;
        $lead->fill($data);
        $lead->status = LeadStatus::from($data['status']);
        if (($lead->status !== LeadStatus::New && $lead->status !== LeadStatus::Lost) || $lead->contact_method !== null) {
            $lead->last_contacted_at = now();
        }
        $lead->save();

        return redirect()->route('leads.show', $lead)->with('status', 'Lead created.');
    }

    public function show(Lead $lead): View
    {
        $lead->load(['tags', 'notes.user', 'import']);

        return view('leads.show', [
            'lead' => $lead,
            'statuses' => LeadStatus::cases(),
            'contactMethods' => ContactMethod::cases(),
            'whatsappStatuses' => WhatsAppStatus::cases(),
            'tags' => Tag::query()->orderBy('name')->get(),
        ]);
    }

    public function edit(Lead $lead): View
    {
        $lead->load('tags');

        return view('leads.form', [
            'lead' => $lead,
            'statuses' => LeadStatus::cases(),
            'contactMethods' => ContactMethod::cases(),
            'whatsappStatuses' => WhatsAppStatus::cases(),
        ]);
    }

    /**
     * @throws ValidationException
     */
    public function update(LeadRequest $request, Lead $lead): RedirectResponse
    {
        $data = $this->leadAttributes($request);

        $existing = Lead::findDuplicate($data, $lead->getKey());
        if ($existing !== null) {
            throw ValidationException::withMessages([
                'name' => "Another matching lead already exists: {$existing->name} (#{$existing->id}).",
            ]);
        }

        $previousStatus = $lead->status;
        $newStatus = LeadStatus::from($data['status']);

        $lead->fill($data);
        $lead->status = $newStatus;
        if ($lead->last_contacted_at === null && (
            ($previousStatus !== $newStatus && $newStatus !== LeadStatus::New && $newStatus !== LeadStatus::Lost)
            || $lead->contact_method !== null
        )) {
            $lead->last_contacted_at = now();
        }
        $lead->save();

        return redirect()->route('leads.show', $lead)->with('status', 'Lead updated.');
    }

    public function destroy(Lead $lead): RedirectResponse
    {
        $lead->delete();

        return redirect()->route('leads.index')->with('status', 'Lead deleted.');
    }

    public function updateStatus(Request $request, Lead $lead): RedirectResponse|JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::enum(LeadStatus::class)],
        ]);

        $lead->changeStatus(LeadStatus::from($validated['status']));

        $message = 'Status updated to '.$lead->status->label().'.';

        if ($request->expectsJson()) {
            return response()->json([
                'ok' => true,
                'status' => $lead->status->value,
                'status_label' => $lead->status->label(),
                'message' => $message,
            ]);
        }

        return back()->with('status', $message);
    }

    public function updateContactMethod(Request $request, Lead $lead): RedirectResponse|JsonResponse
    {
        $validated = $request->validate([
            'contact_method' => ['nullable', Rule::enum(ContactMethod::class)],
        ]);

        $rawMethod = $validated['contact_method'] ?? null;
        $method = $rawMethod !== null ? ContactMethod::from($rawMethod) : null;

        $lead->changeContactMethod($method);

        $message = $method !== null
            ? 'Contacted via '.$method->label().' saved.'
            : 'Contact method cleared.';

        if ($request->expectsJson()) {
            return response()->json([
                'ok' => true,
                'contact_method' => $lead->contact_method?->value,
                'contact_method_label' => $lead->contact_method?->label(),
                'contact_method_tone' => $lead->contact_method?->tone(),
                'message' => $message,
            ]);
        }

        return back()->with('status', $message);
    }

    public function updateWhatsAppStatus(Request $request, Lead $lead): RedirectResponse|JsonResponse
    {
        $validated = $request->validate([
            'whatsapp_status' => ['nullable', Rule::enum(WhatsAppStatus::class)],
        ]);

        $rawStatus = $validated['whatsapp_status'] ?? null;
        $status = $rawStatus !== null ? WhatsAppStatus::from($rawStatus) : WhatsAppStatus::No;

        $lead->changeWhatsAppStatus($status);

        $message = 'WhatsApp status: '.$status->label().'.';

        if ($request->expectsJson()) {
            return response()->json([
                'ok' => true,
                'whatsapp_status' => $lead->whatsapp_status?->value,
                'whatsapp_status_label' => $lead->whatsapp_status?->label(),
                'whatsapp_status_tone' => $lead->whatsapp_status?->tone(),
                'message' => $message,
            ]);
        }

        return back()->with('status', $message);
    }

    public function checkWhatsApp(Request $request, WhatsAppChecker $checker): JsonResponse
    {
        if (! $checker->configured()) {
            return response()->json([
                'ok' => false,
                'message' => 'WhatsApp auto-check is not configured. Add MAPLEAD_WAVALIDATOR_API_KEY to lead-manager/.env and run php artisan config:clear.',
            ], 422);
        }

        $validated = $request->validate([
            'ids' => ['nullable', 'array', 'max:100'],
            'ids.*' => ['integer'],
        ]);

        $ids = array_values(array_map('intval', $validated['ids'] ?? []));
        $batchSize = max(1, min(100, (int) config('maplead.whatsapp_checker.batch_size', 100)));

        if ($ids !== []) {
            $leads = Lead::query()->whereIn('id', $ids)->orderBy('id')->get();
            $remaining = 0;
        } else {
            $leads = Lead::query()
                ->whereNotNull('phone')
                ->where('phone', '!=', '')
                ->whereNull('whatsapp_checked_at')
                ->orderBy('id')
                ->limit($batchSize)
                ->get();
            $remaining = Lead::query()
                ->whereNotNull('phone')
                ->where('phone', '!=', '')
                ->whereNull('whatsapp_checked_at')
                ->count();
        }

        if ($leads->isEmpty()) {
            return response()->json([
                'ok' => true,
                'checked' => 0,
                'has_whatsapp' => 0,
                'no_whatsapp' => 0,
                'skipped' => 0,
                'remaining' => 0,
                'credits_remaining' => null,
                'message' => 'Everything is already checked.',
            ]);
        }

        $numbers = [];
        $leadsByNumber = [];
        $invalidLeads = [];

        foreach ($leads as $lead) {
            $number = $lead->whatsappNumber();
            if ($number === '' || strlen($number) < 7 || strlen($number) > 15) {
                $invalidLeads[] = $lead;

                continue;
            }

            $numbers[$number] = true;
            $leadsByNumber[$number][] = $lead;
        }

        $check = ['results' => [], 'credits_remaining' => null];
        if ($numbers !== []) {
            try {
                $check = $checker->check(array_keys($numbers));
            } catch (WhatsAppCheckerException $exception) {
                return response()->json([
                    'ok' => false,
                    'message' => $exception->getMessage(),
                    'retry_after' => $exception->retryAfter,
                ], $exception->retryAfter !== null ? 429 : 502);
            }
        }

        $hasWhatsApp = 0;
        $noWhatsApp = 0;
        $skipped = 0;

        foreach ($invalidLeads as $lead) {
            $lead->applyWhatsAppCheck(WhatsAppStatus::No);
            $skipped++;
        }

        foreach ($check['results'] as $number => $exists) {
            $status = $exists ? WhatsAppStatus::Yes : WhatsAppStatus::No;

            foreach ($leadsByNumber[$number] ?? [] as $lead) {
                $lead->applyWhatsAppCheck($status);
                if ($exists) {
                    $hasWhatsApp++;
                } else {
                    $noWhatsApp++;
                }
            }
        }

        if ($ids === []) {
            $remaining = Lead::query()
                ->whereNotNull('phone')
                ->where('phone', '!=', '')
                ->whereNull('whatsapp_checked_at')
                ->count();
        }

        $processed = $hasWhatsApp + $noWhatsApp + $skipped;
        $message = $processed > 0
            ? "Checked {$processed} lead(s): {$hasWhatsApp} has WhatsApp, {$noWhatsApp} no WhatsApp".($skipped > 0 ? ", {$skipped} skipped" : '').'.'
            : 'No numbers were checked — the WhatsApp checker returned errors. Try again later.';

        return response()->json([
            'ok' => true,
            'checked' => $processed,
            'has_whatsapp' => $hasWhatsApp,
            'no_whatsapp' => $noWhatsApp,
            'skipped' => $skipped,
            'remaining' => $remaining,
            'credits_remaining' => $check['credits_remaining'],
            'message' => $message,
        ]);
    }

    public function toggleStar(Lead $lead): RedirectResponse
    {
        $lead->is_starred = ! $lead->is_starred;
        $lead->save();

        return back()->with('status', $lead->is_starred ? 'Lead starred.' : 'Star removed.');
    }

    public function updateFollowUp(Request $request, Lead $lead): RedirectResponse
    {
        $validated = $request->validate([
            'follow_up_at' => ['nullable', 'date'],
        ]);

        $lead->follow_up_at = ! empty($validated['follow_up_at'])
            ? Carbon::parse($validated['follow_up_at'])->toDateString()
            : null;
        $lead->save();

        return back()->with('status', $lead->follow_up_at
            ? 'Follow-up date set to '.$lead->follow_up_at->format('M j, Y').'.'
            : 'Follow-up date cleared.');
    }

    public function storeNote(Request $request, Lead $lead): RedirectResponse
    {
        $validated = $request->validate([
            'body' => ['required', 'string', 'max:5000'],
        ]);

        $lead->notes()->create([
            'body' => trim($validated['body']),
            'user_id' => $request->user()->id,
        ]);

        return back()->with('status', 'Note added.');
    }

    public function destroyNote(Lead $lead, LeadNote $note): RedirectResponse
    {
        abort_unless($note->lead_id === $lead->id, 404);

        $note->delete();

        return back()->with('status', 'Note deleted.');
    }

    public function attachTag(Request $request, Lead $lead): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:50'],
        ]);

        $name = LeadNormalizer::cleanText($validated['name']);
        if ($name === '') {
            throw ValidationException::withMessages(['name' => 'Enter a tag name.']);
        }

        $tag = Tag::query()->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->first();
        if ($tag === null) {
            $tag = Tag::query()->create(['name' => $name, 'color' => 'slate']);
        }

        $lead->tags()->syncWithoutDetaching([$tag->id]);

        return back()->with('status', "Tag \"{$tag->name}\" added.");
    }

    public function detachTag(Lead $lead, Tag $tag): RedirectResponse
    {
        $lead->tags()->detach($tag->id);

        return back()->with('status', "Tag \"{$tag->name}\" removed.");
    }

    /**
     * @throws ValidationException
     */
    public function bulk(Request $request): RedirectResponse
    {
        $actions = ['star', 'unstar', 'add_tag', 'remove_tag', 'delete', 'contact:clear'];
        foreach (LeadStatus::cases() as $status) {
            $actions[] = 'status:'.$status->value;
        }
        foreach (ContactMethod::cases() as $method) {
            $actions[] = 'contact:'.$method->value;
        }
        foreach (WhatsAppStatus::cases() as $whatsappStatus) {
            $actions[] = 'whatsapp:'.$whatsappStatus->value;
        }

        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer'],
            'action' => ['required', 'string', Rule::in($actions)],
            'tag_id' => ['nullable', 'integer', 'exists:tags,id'],
        ]);

        $leads = Lead::query()->whereIn('id', $validated['ids'])->get();
        if ($leads->isEmpty()) {
            throw ValidationException::withMessages(['ids' => 'Select at least one lead.']);
        }

        $action = $validated['action'];
        $count = $leads->count();

        if ($action === 'delete') {
            Lead::query()->whereIn('id', $leads->modelKeys())->delete();

            return back()->with('status', "{$count} lead(s) deleted.");
        }

        if ($action === 'star' || $action === 'unstar') {
            Lead::query()->whereIn('id', $leads->modelKeys())->update(['is_starred' => $action === 'star']);

            return back()->with('status', $action === 'star' ? "{$count} lead(s) starred." : "Star removed from {$count} lead(s).");
        }

        if (str_starts_with($action, 'status:')) {
            $status = LeadStatus::tryFrom(substr($action, 7));
            if ($status === null) {
                throw ValidationException::withMessages(['action' => 'Unknown status.']);
            }

            foreach ($leads as $lead) {
                $lead->changeStatus($status);
            }

            return back()->with('status', "{$count} lead(s) moved to {$status->label()}.");
        }

        if (str_starts_with($action, 'contact:')) {
            $rawMethod = substr($action, 8);
            if ($rawMethod === 'clear') {
                foreach ($leads as $lead) {
                    $lead->changeContactMethod(null);
                }

                return back()->with('status', "Contact method cleared on {$count} lead(s).");
            }

            $method = ContactMethod::tryFrom($rawMethod);
            if ($method === null) {
                throw ValidationException::withMessages(['action' => 'Unknown contact method.']);
            }

            foreach ($leads as $lead) {
                $lead->changeContactMethod($method);
            }

            return back()->with('status', "{$count} lead(s) marked contacted via {$method->label()}.");
        }

        if (str_starts_with($action, 'whatsapp:')) {
            $rawStatus = substr($action, 9);
            $whatsappStatus = WhatsAppStatus::tryFrom($rawStatus);
            if ($whatsappStatus === null) {
                throw ValidationException::withMessages(['action' => 'Unknown WhatsApp status.']);
            }

            foreach ($leads as $lead) {
                $lead->changeWhatsAppStatus($whatsappStatus);
            }

            return back()->with('status', "{$count} lead(s) marked {$whatsappStatus->label()}.");
        }

        $tag = Tag::query()->find($validated['tag_id'] ?? null);
        if ($tag === null) {
            throw ValidationException::withMessages(['tag_id' => 'Choose a tag for the add/remove tag action.']);
        }

        foreach ($leads as $lead) {
            if ($action === 'add_tag') {
                $lead->tags()->syncWithoutDetaching([$tag->id]);
            } else {
                $lead->tags()->detach($tag->id);
            }
        }

        return back()->with('status', $action === 'add_tag'
            ? "Tag \"{$tag->name}\" added to {$count} lead(s)."
            : "Tag \"{$tag->name}\" removed from {$count} lead(s).");
    }

    /**
     * Export the current filter (or selected rows) as a MapLead-compatible Excel/CSV file.
     */
    public function export(Request $request, LeadExporter $exporter): Response
    {
        $format = $request->query('format') === 'csv' ? 'csv' : 'xlsx';
        $selectedIds = array_values(array_filter((array) $request->query('ids', []), fn (mixed $id): bool => is_numeric($id)));

        if ($selectedIds !== []) {
            $leads = Lead::query()
                ->with(['tags', 'notes'])
                ->whereIn('id', $selectedIds)
                ->orderBy('name')
                ->get();
        } else {
            $leads = Lead::query()
                ->with(['tags', 'notes'])
                ->filter($this->filters($request))
                ->get();
        }

        $export = $exporter->export($leads, $format);
        $contentType = $format === 'csv'
            ? 'text/csv; charset=UTF-8'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        return response($export['content'], 200, [
            'Content-Type' => $contentType,
            'Content-Disposition' => 'attachment; filename="'.$export['filename'].'"',
            'Cache-Control' => 'no-store, no-cache',
        ]);
    }

    /**
     * @return array<string, string>
     */
    private function filters(Request $request): array
    {
        $filters = [
            'q' => trim((string) $request->query('q', '')),
            'status' => (string) $request->query('status', ''),
            'contact_method' => (string) $request->query('contact_method', ''),
            'whatsapp_status' => (string) $request->query('whatsapp_status', ''),
            'email' => (string) $request->query('email', ''),
            'website' => (string) $request->query('website', ''),
            'phone' => (string) $request->query('phone', ''),
            'category' => (string) $request->query('category', ''),
            'location' => (string) $request->query('location', ''),
            'source' => (string) $request->query('source', ''),
            'tag' => (string) $request->query('tag', ''),
            'starred' => $request->boolean('starred') ? '1' : '',
            'follow_up' => (string) $request->query('follow_up', ''),
            'sort' => (string) $request->query('sort', ''),
        ];

        return array_filter($filters, fn (string $value): bool => $value !== '');
    }

    /**
     * @param  array<string, string>  $filters
     */
    private function hasActiveFilters(array $filters): bool
    {
        unset($filters['sort']);

        return $filters !== [];
    }

    private function perPage(Request $request): int
    {
        $perPage = (int) $request->query('per_page', 25);

        return in_array($perPage, [10, 25, 50, 100], true) ? $perPage : 25;
    }

    /**
     * @return array<string, mixed>
     */
    private function leadAttributes(LeadRequest $request): array
    {
        $validated = $request->validated();

        $website = LeadNormalizer::normalizeWebsiteUrl($validated['website'] ?? '');
        $mapsUrl = trim((string) ($validated['google_maps_url'] ?? ''));
        $mapsUrl = LeadNormalizer::isHttpUrl($mapsUrl) ? $mapsUrl : '';
        $logoUrl = trim((string) ($validated['logo_url'] ?? ''));
        $logoUrl = LeadNormalizer::isHttpUrl($logoUrl) ? $logoUrl : '';
        $placeId = LeadNormalizer::cleanText($validated['place_id'] ?? '');

        if ($mapsUrl === '' && $placeId !== '') {
            $mapsUrl = LeadNormalizer::buildMapsLink($placeId);
        }

        return [
            'name' => LeadNormalizer::cleanText($validated['name']),
            'category' => $this->cleanOrNull($validated['category'] ?? null),
            'phone' => $this->cleanOrNull($validated['phone'] ?? null),
            'emails' => LeadNormalizer::normalizeEmails($validated['emails'] ?? ''),
            'website' => $website !== '' ? $website : null,
            'logo_url' => $logoUrl !== '' ? $logoUrl : null,
            'description' => $this->cleanOrNull($validated['description'] ?? null, false),
            'address' => $this->cleanOrNull($validated['address'] ?? null, false),
            'rating' => $validated['rating'] ?? null,
            'reviews' => $validated['reviews'] ?? null,
            'google_maps_url' => $mapsUrl !== '' ? $mapsUrl : null,
            'socials' => LeadNormalizer::sanitizeSocials($validated['socials'] ?? []),
            'business_status' => $this->cleanOrNull($validated['business_status'] ?? null),
            'latitude' => $validated['latitude'] ?? null,
            'longitude' => $validated['longitude'] ?? null,
            'place_id' => $placeId !== '' ? $placeId : null,
            'source' => $this->cleanOrNull($validated['source'] ?? null),
            'search_category' => $this->cleanOrNull($validated['search_category'] ?? null),
            'search_location' => $this->cleanOrNull($validated['search_location'] ?? null),
            'collected_at' => ! empty($validated['collected_at'])
                ? Carbon::parse($validated['collected_at'])->format('Y-m-d H:i:s')
                : null,
            'status' => $validated['status'],
            'contact_method' => $validated['contact_method'] ?? null,
            'whatsapp_status' => $validated['whatsapp_status'] ?? WhatsAppStatus::No->value,
            'is_starred' => $request->boolean('is_starred'),
            'follow_up_at' => ! empty($validated['follow_up_at'])
                ? Carbon::parse($validated['follow_up_at'])->toDateString()
                : null,
        ];
    }

    private function cleanOrNull(?string $value, bool $collapseWhitespace = true): ?string
    {
        if ($value === null) {
            return null;
        }

        $text = $collapseWhitespace ? LeadNormalizer::cleanText($value) : trim($value);

        return $text !== '' ? $text : null;
    }
}
