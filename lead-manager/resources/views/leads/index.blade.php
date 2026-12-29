@extends('layouts.app')

@section('title', 'Leads')
@section('heading', 'Leads')

@php
    $exportQuery = fn (string $format): array => array_merge($filters, ['format' => $format]);
@endphp

@section('actions')
    <a href="{{ route('leads.export', $exportQuery('xlsx')) }}" class="btn btn-secondary">
        <x-icon name="download" /> <span class="hide-sm">Export Excel</span>
    </a>
    <a href="{{ route('leads.export', $exportQuery('csv')) }}" class="btn btn-secondary">
        <x-icon name="download" /> <span class="hide-sm">CSV</span>
    </a>
    <a href="{{ route('leads.create') }}" class="btn btn-primary">
        <x-icon name="plus" /> Add lead
    </a>
@endsection

@section('content')
    <nav class="filter-tabs" aria-label="Quick filters">
        <a href="{{ route('leads.index') }}" class="filter-tab {{ ! isset($filters['email']) && ! isset($filters['website']) && ! isset($filters['phone']) && ! isset($filters['starred']) && ! isset($filters['follow_up']) && ! isset($filters['contact_method']) && ! isset($filters['whatsapp_status']) ? 'is-active' : '' }}">
            All <span class="tab-count">{{ $tabs['all'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['email' => 'yes']) }}" class="filter-tab {{ ($filters['email'] ?? '') === 'yes' ? 'is-active' : '' }}">
            <x-icon name="mail" /> Has email <span class="tab-count">{{ $tabs['email'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['website' => 'yes']) }}" class="filter-tab {{ ($filters['website'] ?? '') === 'yes' ? 'is-active' : '' }}">
            <x-icon name="globe" /> Has website <span class="tab-count">{{ $tabs['website'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['website' => 'no']) }}" class="filter-tab {{ ($filters['website'] ?? '') === 'no' ? 'is-active' : '' }}">
            No website <span class="tab-count">{{ $tabs['no_website'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['phone' => 'yes']) }}" class="filter-tab {{ ($filters['phone'] ?? '') === 'yes' ? 'is-active' : '' }}">
            <x-icon name="phone" /> Has phone <span class="tab-count">{{ $tabs['phone'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['starred' => '1']) }}" class="filter-tab {{ ($filters['starred'] ?? '') === '1' ? 'is-active' : '' }}">
            <x-icon name="star" /> Starred <span class="tab-count">{{ $tabs['starred'] }}</span>
        </a>
        <a href="{{ route('leads.index', ['follow_up' => 'due']) }}" class="filter-tab {{ ($filters['follow_up'] ?? '') === 'due' ? 'is-active' : '' }}">
            <x-icon name="calendar" /> Follow-up due <span class="tab-count">{{ $tabs['follow_up'] }}</span>
        </a>
    </nav>

    <div class="card filter-card">
        <form method="GET" action="{{ route('leads.index') }}" class="filter-form">
            @foreach (['email', 'website', 'phone'] as $hiddenFilter)
                @if (! empty($filters[$hiddenFilter]))
                    <input type="hidden" name="{{ $hiddenFilter }}" value="{{ $filters[$hiddenFilter] }}">
                @endif
            @endforeach
            @if (($filters['starred'] ?? '') === '1')
                <input type="hidden" name="starred" value="1">
            @endif

            <div class="field field-search">
                <label for="filter-q">Search</label>
                <div class="input-icon">
                    <x-icon name="search" />
                    <input id="filter-q" type="search" name="q" value="{{ $filters['q'] ?? '' }}" class="input" placeholder="Name, phone, email, address, description…">
                </div>
            </div>

            <div class="field">
                <label for="filter-status">Status</label>
                <select id="filter-status" name="status" class="select">
                    <option value="">All statuses</option>
                    @foreach ($statuses as $status)
                        <option value="{{ $status->value }}" @selected(($filters['status'] ?? '') === $status->value)>{{ $status->label() }}</option>
                    @endforeach
                </select>
            </div>

            <div class="field">
                <label for="filter-contact-method">Contacted via</label>
                <select id="filter-contact-method" name="contact_method" class="select">
                    <option value="">All contact methods</option>
                    @foreach ($contactMethods as $method)
                        <option value="{{ $method->value }}" @selected(($filters['contact_method'] ?? '') === $method->value)>{{ $method->label() }}</option>
                    @endforeach
                    <option value="none" @selected(($filters['contact_method'] ?? '') === 'none')>Not contacted yet</option>
                </select>
            </div>

            <div class="field">
                <label for="filter-whatsapp-status">WhatsApp</label>
                <select id="filter-whatsapp-status" name="whatsapp_status" class="select">
                    <option value="">Any WhatsApp</option>
                    @foreach ($whatsappStatuses as $whatsappStatus)
                        <option value="{{ $whatsappStatus->value }}" @selected(($filters['whatsapp_status'] ?? '') === $whatsappStatus->value)>{{ $whatsappStatus->label() }}</option>
                    @endforeach
                    <option value="none" @selected(($filters['whatsapp_status'] ?? '') === 'none')>Not checked</option>
                </select>
            </div>

            <div class="field">
                <label for="filter-category">Category</label>
                <select id="filter-category" name="category" class="select">
                    <option value="">All categories</option>
                    @foreach ($categories as $category)
                        <option value="{{ $category }}" @selected(($filters['category'] ?? '') === $category)>{{ $category }}</option>
                    @endforeach
                </select>
            </div>

            <div class="field">
                <label for="filter-location">Searched location</label>
                <select id="filter-location" name="location" class="select">
                    <option value="">All locations</option>
                    @foreach ($locations as $location)
                        <option value="{{ $location }}" @selected(($filters['location'] ?? '') === $location)>{{ $location }}</option>
                    @endforeach
                </select>
            </div>

            <div class="field">
                <label for="filter-source">Source</label>
                <select id="filter-source" name="source" class="select">
                    <option value="">All sources</option>
                    @foreach ($sources as $source)
                        <option value="{{ $source }}" @selected(($filters['source'] ?? '') === $source)>{{ $source }}</option>
                    @endforeach
                </select>
            </div>

            <div class="field">
                <label for="filter-tag">Tag</label>
                <select id="filter-tag" name="tag" class="select">
                    <option value="">All tags</option>
                    @foreach ($tags as $tag)
                        <option value="{{ $tag->id }}" @selected(($filters['tag'] ?? '') === (string) $tag->id)>{{ $tag->name }}</option>
                    @endforeach
                </select>
            </div>

            <div class="field">
                <label for="filter-follow-up">Follow-up</label>
                <select id="filter-follow-up" name="follow_up" class="select">
                    <option value="">Any follow-up</option>
                    <option value="due" @selected(($filters['follow_up'] ?? '') === 'due')>Due (today or overdue)</option>
                    <option value="upcoming" @selected(($filters['follow_up'] ?? '') === 'upcoming')>Upcoming</option>
                    <option value="none" @selected(($filters['follow_up'] ?? '') === 'none')>No follow-up date</option>
                </select>
            </div>

            <div class="field">
                <label for="filter-sort">Sort by</label>
                <select id="filter-sort" name="sort" class="select">
                    <option value="">Newest added first</option>
                    <option value="oldest" @selected(($filters['sort'] ?? '') === 'oldest')>Oldest added first</option>
                    <option value="collected" @selected(($filters['sort'] ?? '') === 'collected')>Newest collected</option>
                    <option value="name" @selected(($filters['sort'] ?? '') === 'name')>Company name A–Z</option>
                    <option value="rating" @selected(($filters['sort'] ?? '') === 'rating')>Highest rating</option>
                    <option value="reviews" @selected(($filters['sort'] ?? '') === 'reviews')>Most reviews</option>
                    <option value="follow_up" @selected(($filters['sort'] ?? '') === 'follow_up')>Follow-up date (soonest)</option>
                </select>
            </div>

            <div class="field">
                <label for="filter-per-page">Per page</label>
                <select id="filter-per-page" name="per_page" class="select">
                    @foreach ([10, 25, 50, 100] as $size)
                        <option value="{{ $size }}" @selected((int) request('per_page', 25) === $size)>{{ $size }}</option>
                    @endforeach
                </select>
            </div>

            <div class="filter-actions">
                <button type="submit" class="btn btn-primary"><x-icon name="search" /> Apply</button>
                @if ($hasActiveFilters)
                    <a href="{{ route('leads.index') }}" class="btn btn-ghost">Clear</a>
                @endif
            </div>
        </form>
    </div>

    <div class="results-meta">
        <span>
            @if ($leads->total() > 0)
                Showing <strong>{{ $leads->firstItem() }}</strong>–<strong>{{ $leads->lastItem() }}</strong> of <strong>{{ number_format($leads->total()) }}</strong> {{ \Illuminate\Support\Str::plural('lead', $leads->total()) }}
            @else
                0 leads found
            @endif
        </span>
        <div class="results-meta-right">
            @if ($hasActiveFilters)
                <span class="muted">Filters are applied · exports include the filtered results</span>
            @endif
            <span class="copy-tip" title="Hold Ctrl (or ⌘ on Mac) and click any text or phone number to copy it">
                <x-icon name="copy" /> <span><kbd>Ctrl</kbd> + click any text to copy</span>
            </span>
        </div>
    </div>

    <form id="bulk-form" method="POST" action="{{ route('leads.bulk') }}" class="bulk-bar" data-bulk-form>
        @csrf
        <div class="bulk-summary">
            <strong data-selected-count>0</strong> selected
        </div>
        <div class="bulk-controls">
            <select name="action" class="select select-sm" aria-label="Bulk action">
                <option value="">Bulk action…</option>
                <optgroup label="Change status">
                    @foreach ($statuses as $status)
                        <option value="status:{{ $status->value }}">Set status: {{ $status->label() }}</option>
                    @endforeach
                </optgroup>
                <optgroup label="Contacted via">
                    @foreach ($contactMethods as $method)
                        <option value="contact:{{ $method->value }}">Set contacted via: {{ $method->label() }}</option>
                    @endforeach
                    <option value="contact:clear">Clear contact method</option>
                </optgroup>
                <optgroup label="WhatsApp">
                    @foreach ($whatsappStatuses as $whatsappStatus)
                        <option value="whatsapp:{{ $whatsappStatus->value }}">Set WhatsApp: {{ $whatsappStatus->label() }}</option>
                    @endforeach
                    <option value="whatsapp:clear">Clear WhatsApp status</option>
                </optgroup>
                <optgroup label="Organise">
                    <option value="star">Star</option>
                    <option value="unstar">Remove star</option>
                    <option value="add_tag">Add tag</option>
                    <option value="remove_tag">Remove tag</option>
                </optgroup>
                <optgroup label="Danger">
                    <option value="delete">Delete selected</option>
                </optgroup>
            </select>
            <select name="tag_id" class="select select-sm" aria-label="Tag for add or remove action">
                <option value="">Tag (for add/remove)…</option>
                @foreach ($tags as $tag)
                    <option value="{{ $tag->id }}">{{ $tag->name }}</option>
                @endforeach
            </select>
            <button type="submit" class="btn btn-secondary btn-sm" data-bulk-apply>Apply</button>
            <span class="bulk-divider" aria-hidden="true"></span>
            <button type="submit" class="btn btn-ghost btn-sm" formaction="{{ route('leads.export') }}" formmethod="GET" name="format" value="xlsx" data-export-selected disabled>
                <x-icon name="download" /> Export selected
            </button>
            <button type="submit" class="btn btn-ghost btn-sm" formaction="{{ route('leads.export') }}" formmethod="GET" name="format" value="csv" data-export-selected disabled>
                CSV
            </button>
        </div>
    </form>

    <div class="card table-card">
        @if ($leads->isEmpty())
            <div class="empty-state">
                <div class="empty-icon"><x-icon :name="$hasActiveFilters ? 'search' : 'leads'" /></div>
                @if ($hasActiveFilters)
                    <h3>No leads match these filters</h3>
                    <p>Try a different search term or clear the filters to see all leads.</p>
                    <a href="{{ route('leads.index') }}" class="btn btn-secondary">Clear filters</a>
                @else
                    <h3>No leads yet</h3>
                    <p>Import an Excel export from the MapLead extension, or add a lead manually.</p>
                    <div class="empty-actions">
                        <a href="{{ route('imports.index') }}" class="btn btn-primary"><x-icon name="import" /> Import Excel</a>
                        <a href="{{ route('leads.create') }}" class="btn btn-secondary"><x-icon name="plus" /> Add lead</a>
                    </div>
                @endif
            </div>
        @else
            <div class="table-wrap">
                <table class="data-table leads-table" data-ctrl-copy>
                    <thead>
                        <tr>
                            <th class="cell-check">
                                <input type="checkbox" data-select-all aria-label="Select all leads on this page">
                            </th>
                            <th class="col-company">Company</th>
                            <th class="col-contact">Contact</th>
                            <th class="col-location">Location</th>
                            <th class="col-rating">Rating</th>
                            <th class="col-status">Status</th>
                            <th class="col-contact-method">Contacted via</th>
                            <th class="col-followup">Follow-up</th>
                            <th class="col-actions text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        @foreach ($leads as $lead)
                            <tr class="{{ $lead->is_starred ? 'is-starred' : '' }}">
                                <td class="cell-check">
                                    <input type="checkbox" name="ids[]" value="{{ $lead->id }}" form="bulk-form" data-row-checkbox aria-label="Select {{ $lead->name }}">
                                </td>
                                <td class="col-company">
                                    <div class="company-cell">
                                        @if ($lead->logo_url)
                                            <span class="company-logo">
                                                <img src="{{ $lead->logo_url }}" alt="" loading="lazy" referrerpolicy="no-referrer" onload="this.classList.add('is-loaded')" onerror="this.remove()">
                                                <span class="monogram">{{ $lead->monogram }}</span>
                                            </span>
                                        @else
                                            <span class="company-logo"><span class="monogram">{{ $lead->monogram }}</span></span>
                                        @endif
                                        <span class="company-text">
                                            <a href="{{ route('leads.show', $lead) }}" class="company-name" data-copy-text="{{ $lead->name }}">
                                                @if ($lead->is_starred)<span class="star-mark" title="Starred">★</span>@endif{{ $lead->name }}
                                            </a>
                                            @if ($lead->category)
                                                <small data-copy-text="{{ $lead->category }}">{{ $lead->category }}</small>
                                            @endif
                                            @if ($lead->tags->isNotEmpty())
                                                <span class="tag-list">
                                                    @foreach ($lead->tags as $tag)
                                                        <x-tag-chip :tag="$tag" data-copy-text="{{ $tag->name }}" />
                                                    @endforeach
                                                </span>
                                            @endif
                                        </span>
                                    </div>
                                </td>
                                <td class="col-contact">
                                    <div class="contact-cell">
                                        @if ($lead->hasPhone())
                                            @php $whatsappUrl = $lead->whatsappUrl(); @endphp
                                            <div class="phone-line">
                                                @if ($whatsappUrl !== '')
                                                    <a href="{{ $whatsappUrl }}" target="_blank" rel="noopener noreferrer" class="whatsapp-link" title="Open WhatsApp chat with {{ $lead->name }}" data-copy-text="{{ $lead->phone }}"><x-icon name="whatsapp" /> {{ $lead->phone }}</a>
                                                    <form method="POST" action="{{ route('leads.whatsapp-status', $lead) }}" class="whatsapp-status-form">
                                                        @csrf
                                                        @method('PATCH')
                                                        <input type="hidden" name="whatsapp_status" value="{{ $lead->whatsapp_status?->value ?? '' }}">
                                                        @php
                                                            $waLabel = $lead->whatsapp_status?->shortLabel() ?? 'WhatsApp?';
                                                            $waTitle = $lead->whatsapp_status
                                                                ? $lead->whatsapp_status->label().' — click to change'
                                                                : 'WhatsApp status not checked — click to set Has WhatsApp';
                                                        @endphp
                                                        <button type="submit" class="whatsapp-toggle {{ $lead->whatsapp_status ? 'wa-'.$lead->whatsapp_status->tone() : '' }}" title="{{ $waTitle }}" aria-label="WhatsApp status for {{ $lead->name }}: {{ $waLabel }}">{{ $waLabel }}</button>
                                                    </form>
                                                @else
                                                    <a href="tel:{{ preg_replace('/[^0-9+]/', '', $lead->phone) }}" data-copy-text="{{ $lead->phone }}"><x-icon name="phone" /> {{ $lead->phone }}</a>
                                                @endif
                                            </div>
                                        @endif
                                        @if ($lead->primaryEmail())
                                            <a href="mailto:{{ $lead->primaryEmail() }}" data-copy-text="{{ $lead->primaryEmail() }}"><x-icon name="mail" /> {{ $lead->primaryEmail() }}</a>
                                        @endif
                                        @if (count($lead->emails ?? []) > 1)
                                            <small class="muted" data-copy-text="{{ implode(', ', array_slice($lead->emails, 1)) }}">+{{ count($lead->emails) - 1 }} more email{{ count($lead->emails) - 1 === 1 ? '' : 's' }}</small>
                                        @endif
                                        @if ($lead->hasWebsite())
                                            <a href="{{ $lead->website }}" target="_blank" rel="noopener noreferrer nofollow" class="website-link" title="{{ $lead->website }}" data-copy-text="{{ $lead->website }}">
                                                <x-icon name="globe" /> {{ $lead->websiteHost() }}
                                            </a>
                                        @else
                                            <span class="no-website" data-copy-ignore><span class="badge badge-red">No website</span></span>
                                        @endif
                                    </div>
                                </td>
                                <td class="col-location">
                                    @if ($lead->address)
                                        <span class="address-text" data-copy-text="{{ $lead->address }}" title="{{ $lead->address }}">{{ \Illuminate\Support\Str::limit($lead->address, 58) }}</span>
                                    @else
                                        <span class="address-text muted">—</span>
                                    @endif
                                    @if ($lead->search_location)
                                        <small class="muted block" data-copy-text="{{ $lead->search_location }}"><x-icon name="map-pin" /> {{ $lead->search_location }}</small>
                                    @endif
                                </td>
                                <td class="col-rating nowrap">
                                    @if ($lead->rating !== null)
                                        <span class="rating" data-copy-text="{{ number_format($lead->rating, 1) }}"><x-icon name="star" /> {{ number_format($lead->rating, 1) }}</span>
                                        <small class="muted block" data-copy-text="{{ number_format((int) $lead->reviews) }} reviews">{{ number_format((int) $lead->reviews) }} reviews</small>
                                    @else
                                        <span class="muted">—</span>
                                    @endif
                                </td>
                                <td class="col-status">
                                    <form method="POST" action="{{ route('leads.status', $lead) }}" class="status-form">
                                        @csrf
                                        @method('PATCH')
                                        <select name="status" class="status-select status-{{ $lead->status->value }}" aria-label="Status for {{ $lead->name }}">
                                            @foreach ($statuses as $status)
                                                <option value="{{ $status->value }}" @selected($lead->status === $status)>{{ $status->label() }}</option>
                                            @endforeach
                                        </select>
                                    </form>
                                </td>
                                <td class="col-contact-method">
                                    <form method="POST" action="{{ route('leads.contact-method', $lead) }}" class="contact-method-form">
                                        @csrf
                                        @method('PATCH')
                                        <select name="contact_method" class="contact-select {{ $lead->contact_method ? 'contact-'.$lead->contact_method->tone() : '' }}" aria-label="Contacted via for {{ $lead->name }}">
                                            <option value="" @selected($lead->contact_method === null)>Not set</option>
                                            @foreach ($contactMethods as $method)
                                                <option value="{{ $method->value }}" @selected($lead->contact_method === $method)>{{ $method->label() }}</option>
                                            @endforeach
                                        </select>
                                    </form>
                                </td>
                                <td class="col-followup nowrap">
                                    @if ($lead->follow_up_at)
                                        <span class="follow-up {{ $lead->isFollowUpDue() ? 'is-due' : '' }}" data-copy-text="{{ $lead->follow_up_at->format('M j, Y') }}">
                                            <x-icon name="calendar" /> {{ $lead->follow_up_at->format('M j, Y') }}
                                        </span>
                                    @else
                                        <span class="muted">—</span>
                                    @endif
                                </td>
                                <td class="col-actions">
                                    <div class="row-actions">
                                        <a href="{{ route('leads.show', $lead) }}" class="icon-btn" title="View lead" aria-label="View {{ $lead->name }}"><x-icon name="eye" /></a>
                                        <a href="{{ route('leads.edit', $lead) }}" class="icon-btn" title="Edit lead" aria-label="Edit {{ $lead->name }}"><x-icon name="edit" /></a>
                                        <form method="POST" action="{{ route('leads.star', $lead) }}">
                                            @csrf
                                            @method('PATCH')
                                            <button type="submit" class="icon-btn {{ $lead->is_starred ? 'is-favorite' : '' }}" title="{{ $lead->is_starred ? 'Remove star' : 'Star lead' }}" aria-label="{{ $lead->is_starred ? 'Remove star' : 'Star' }} {{ $lead->name }}">
                                                <x-icon name="star" />
                                            </button>
                                        </form>
                                        <form method="POST" action="{{ route('leads.destroy', $lead) }}" data-confirm="Delete “{{ $lead->name }}”? This also removes its notes and tags.">
                                            @csrf
                                            @method('DELETE')
                                            <button type="submit" class="icon-btn icon-btn-danger" title="Delete lead" aria-label="Delete {{ $lead->name }}"><x-icon name="trash" /></button>
                                        </form>
                                    </div>
                                </td>
                            </tr>
                        @endforeach
                    </tbody>
                </table>
            </div>

            <div class="card-body table-footer">
                {{ $leads->links('partials.pagination') }}
            </div>
        @endif
    </div>
@endsection
