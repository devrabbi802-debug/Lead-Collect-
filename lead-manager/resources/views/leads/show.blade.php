@extends('layouts.app')

@section('title', $lead->name)
@section('heading', 'Lead details')

@section('actions')
    <a href="{{ route('leads.index') }}" class="btn btn-secondary">
        <x-icon name="arrow-left" /> <span class="hide-sm">All leads</span>
    </a>
    <a href="{{ route('leads.edit', $lead) }}" class="btn btn-secondary">
        <x-icon name="edit" /> Edit
    </a>
    <form method="POST" action="{{ route('leads.star', $lead) }}">
        @csrf
        @method('PATCH')
        <button type="submit" class="btn btn-secondary {{ $lead->is_starred ? 'is-favorite' : '' }}">
            <x-icon name="star" /> {{ $lead->is_starred ? 'Starred' : 'Star' }}
        </button>
    </form>
    <form method="POST" action="{{ route('leads.destroy', $lead) }}" data-confirm="Delete “{{ $lead->name }}”? This also removes its notes and tags.">
        @csrf
        @method('DELETE')
        <button type="submit" class="btn btn-danger-outline" title="Delete lead">
            <x-icon name="trash" /> <span class="hide-sm">Delete</span>
        </button>
    </form>
@endsection

@section('content')
    @php
        $mapsUrl = $lead->mapsUrl();
        $whatsappUrl = $lead->whatsappUrl();
        $attachedTagIds = $lead->tags->pluck('id')->all();
        $availableTags = $tags->reject(fn ($tag) => in_array($tag->id, $attachedTagIds, true));
    @endphp

    <div class="card profile-card">
        <div class="profile-main">
            @if ($lead->logo_url)
                <span class="profile-logo">
                    <img src="{{ $lead->logo_url }}" alt="{{ $lead->name }} logo" referrerpolicy="no-referrer" onload="this.classList.add('is-loaded')" onerror="this.remove()">
                    <span class="monogram">{{ $lead->monogram }}</span>
                </span>
            @else
                <span class="profile-logo"><span class="monogram">{{ $lead->monogram }}</span></span>
            @endif

            <div class="profile-info">
                <div class="profile-title">
                    <h1>{{ $lead->name }}</h1>
                    <x-status-badge :status="$lead->status" />
                    @if ($lead->contact_method)
                        <span class="badge contact-badge contact-badge-{{ $lead->contact_method->tone() }}">Contacted via {{ $lead->contact_method->label() }}</span>
                    @endif
                    @if ($lead->whatsapp_status)
                        <span class="badge wa-badge wa-badge-{{ $lead->whatsapp_status->tone() }}">{{ $lead->whatsapp_status->label() }}</span>
                    @endif
                    @if ($lead->is_starred)
                        <span class="badge badge-amber"><x-icon name="star" /> Starred</span>
                    @endif
                </div>

                <div class="profile-meta">
                    @if ($lead->category)
                        <span class="meta-item"><x-icon name="briefcase" /> {{ $lead->category }}</span>
                    @endif
                    @if ($lead->rating !== null)
                        <span class="meta-item rating"><x-icon name="star" /> {{ number_format($lead->rating, 1) }}
                            @if ($lead->reviews !== null)
                                <span class="muted">({{ number_format($lead->reviews) }} reviews)</span>
                            @endif
                        </span>
                    @endif
                    @if ($lead->business_status)
                        <span class="meta-item"><x-icon name="clock" /> {{ $lead->business_status }}</span>
                    @endif
                    @if ($lead->search_category || $lead->search_location)
                        <span class="meta-item"><x-icon name="search" /> {{ $lead->search_category ?: 'Search' }}@if ($lead->search_location) · {{ $lead->search_location }}@endif</span>
                    @endif
                </div>

                @if ($lead->tags->isNotEmpty())
                    <div class="tag-list">
                        @foreach ($lead->tags as $tag)
                            <x-tag-chip :tag="$tag" />
                        @endforeach
                    </div>
                @endif
            </div>
        </div>

        <div class="profile-actions">
            @if ($lead->hasWebsite())
                <a href="{{ $lead->website }}" target="_blank" rel="noopener noreferrer nofollow" class="btn btn-secondary"><x-icon name="globe" /> {{ $lead->websiteHost() }}</a>
            @endif
            @if ($whatsappUrl !== '')
                <a href="{{ $whatsappUrl }}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" title="Open WhatsApp chat with {{ $lead->name }}"><x-icon name="whatsapp" /> WhatsApp</a>
            @elseif ($lead->hasPhone())
                <a href="tel:{{ preg_replace('/[^0-9+]/', '', $lead->phone) }}" class="btn btn-secondary"><x-icon name="phone" /> Call</a>
            @endif
            @if ($lead->primaryEmail())
                <a href="mailto:{{ $lead->primaryEmail() }}" class="btn btn-secondary"><x-icon name="mail" /> Email</a>
            @endif
            @if ($mapsUrl !== '')
                <a href="{{ $mapsUrl }}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary"><x-icon name="map-pin" /> Google Maps</a>
            @endif
        </div>
    </div>

    <div class="detail-grid">
        <div class="detail-main">
            <div class="card">
                <div class="card-header">
                    <h2>Contact &amp; business details</h2>
                </div>
                <div class="card-body">
                    <dl class="detail-list">
                        <div>
                            <dt>Phone</dt>
                            <dd>
                                @if ($lead->hasPhone())
                                    @if ($whatsappUrl !== '')
                                        <a href="{{ $whatsappUrl }}" target="_blank" rel="noopener noreferrer" title="Open WhatsApp chat">{{ $lead->phone }} <x-icon name="whatsapp" /></a>
                                    @else
                                        <a href="tel:{{ preg_replace('/[^0-9+]/', '', $lead->phone) }}">{{ $lead->phone }}</a>
                                    @endif
                                @else
                                    <span class="muted">Not available</span>
                                @endif
                            </dd>
                        </div>
                        <div>
                            <dt>Email{{ count($lead->emails ?? []) > 1 ? 's' : '' }}</dt>
                            <dd>
                                @forelse ($lead->emails ?? [] as $email)
                                    <a href="mailto:{{ $email }}" class="block">{{ $email }}</a>
                                @empty
                                    <span class="muted">Not available</span>
                                @endforelse
                            </dd>
                        </div>
                        <div>
                            <dt>Website</dt>
                            <dd>
                                @if ($lead->hasWebsite())
                                    <a href="{{ $lead->website }}" target="_blank" rel="noopener noreferrer nofollow">{{ $lead->website }}</a>
                                @else
                                    <span class="badge badge-red">No website</span>
                                @endif
                            </dd>
                        </div>
                        <div>
                            <dt>Business status</dt>
                            <dd>{{ $lead->business_status ?: '—' }}</dd>
                        </div>
                        <div class="detail-full">
                            <dt>Address</dt>
                            <dd>{{ $lead->address ?: '—' }}</dd>
                        </div>
                        <div class="detail-full">
                            <dt>Description</dt>
                            <dd class="description-text">{{ $lead->description ?: '—' }}</dd>
                        </div>
                        <div class="detail-full">
                            <dt>Google Maps</dt>
                            <dd>
                                @if ($mapsUrl !== '')
                                    <a href="{{ $mapsUrl }}" target="_blank" rel="noopener noreferrer">Open in Google Maps <x-icon name="external" /></a>
                                @else
                                    <span class="muted">No map link</span>
                                @endif
                            </dd>
                        </div>
                    </dl>

                    @if ($lead->socialProfiles() !== [])
                        <div class="social-block">
                            <h3>Social profiles</h3>
                            <div class="social-links">
                                @foreach ($lead->socialProfiles() as $profile)
                                    <a href="{{ $profile['url'] }}" target="_blank" rel="noopener noreferrer nofollow" class="social-link social-{{ $profile['key'] }}">
                                        {{ $profile['label'] }} <x-icon name="external" />
                                    </a>
                                @endforeach
                            </div>
                        </div>
                    @endif
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <h2>Source &amp; location data</h2>
                </div>
                <div class="card-body">
                    <dl class="fact-grid">
                        <div>
                            <dt>Latitude</dt>
                            <dd>{{ $lead->latitude !== null ? number_format($lead->latitude, 6) : '—' }}</dd>
                        </div>
                        <div>
                            <dt>Longitude</dt>
                            <dd>{{ $lead->longitude !== null ? number_format($lead->longitude, 6) : '—' }}</dd>
                        </div>
                        <div>
                            <dt>Place ID</dt>
                            <dd class="break-all">{{ $lead->place_id ?: '—' }}</dd>
                        </div>
                        <div>
                            <dt>Source</dt>
                            <dd>{{ $lead->source ?: '—' }}</dd>
                        </div>
                        <div>
                            <dt>Searched category</dt>
                            <dd>{{ $lead->search_category ?: '—' }}</dd>
                        </div>
                        <div>
                            <dt>Searched location</dt>
                            <dd>{{ $lead->search_location ?: '—' }}</dd>
                        </div>
                        <div>
                            <dt>Collected at</dt>
                            <dd>{{ $lead->collected_at?->format('M j, Y H:i') ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>Last contacted</dt>
                            <dd>{{ $lead->last_contacted_at?->format('M j, Y H:i') ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>Imported from</dt>
                            <dd>
                                @if ($lead->import)
                                    {{ $lead->import->original_filename }}
                                    <small class="muted block">{{ $lead->import->created_at->format('M j, Y H:i') }}</small>
                                @else
                                    Manual entry
                                @endif
                            </dd>
                        </div>
                        <div>
                            <dt>Added to CRM</dt>
                            <dd>{{ $lead->created_at?->format('M j, Y H:i') }}</dd>
                        </div>
                        @if ($lead->logo_url)
                            <div class="fact-full">
                                <dt>Logo URL</dt>
                                <dd class="break-all"><a href="{{ $lead->logo_url }}" target="_blank" rel="noopener noreferrer nofollow">{{ $lead->logo_url }}</a></dd>
                            </div>
                        @endif
                    </dl>
                </div>
            </div>

            <div class="card" id="notes">
                <div class="card-header">
                    <h2>Notes</h2>
                    <span class="count-pill">{{ $lead->notes->count() }}</span>
                </div>
                <div class="card-body">
                    <form method="POST" action="{{ route('leads.notes.store', $lead) }}" class="note-form">
                        @csrf
                        <label for="note-body" class="sr-only">Add a note</label>
                        <textarea id="note-body" name="body" rows="3" class="textarea @error('body') is-invalid @enderror" placeholder="Log a call, meeting, quote or next step…" required>{{ old('body') }}</textarea>
                        @error('body')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                        <div class="note-form-actions">
                            <button type="submit" class="btn btn-primary"><x-icon name="plus" /> Add note</button>
                        </div>
                    </form>

                    @if ($lead->notes->isEmpty())
                        <p class="empty-inline">No notes yet. Add the first note above to keep track of your outreach.</p>
                    @else
                        <ol class="note-timeline">
                            @foreach ($lead->notes as $note)
                                <li class="note-item">
                                    <div class="note-head">
                                        <span class="note-author">
                                            <span class="avatar avatar-sm">{{ mb_strtoupper(mb_substr($note->user?->name ?? 'S', 0, 1)) }}</span>
                                            <strong>{{ $note->user?->name ?? 'System' }}</strong>
                                        </span>
                                        <span class="note-meta">
                                            {{ $note->created_at->format('M j, Y H:i') }} · {{ $note->created_at->diffForHumans() }}
                                            <form method="POST" action="{{ route('leads.notes.destroy', [$lead, $note]) }}" data-confirm="Delete this note?">
                                                @csrf
                                                @method('DELETE')
                                                <button type="submit" class="icon-btn icon-btn-danger icon-btn-sm" title="Delete note" aria-label="Delete note"><x-icon name="trash" /></button>
                                            </form>
                                        </span>
                                    </div>
                                    <p class="note-body">{!! nl2br(e($note->body)) !!}</p>
                                </li>
                            @endforeach
                        </ol>
                    @endif
                </div>
            </div>
        </div>

        <aside class="detail-side">
            <div class="card">
                <div class="card-header">
                    <h2>Pipeline</h2>
                </div>
                <div class="card-body stack">
                    <form method="POST" action="{{ route('leads.status', $lead) }}" class="side-form">
                        @csrf
                        @method('PATCH')
                        <label for="side-status">Status</label>
                        <div class="inline-control">
                            <select id="side-status" name="status" class="select">
                                @foreach ($statuses as $status)
                                    <option value="{{ $status->value }}" @selected($lead->status === $status)>{{ $status->label() }}</option>
                                @endforeach
                            </select>
                            <button type="submit" class="btn btn-primary btn-sm">Save</button>
                        </div>
                    </form>

                    <form method="POST" action="{{ route('leads.contact-method', $lead) }}" class="side-form">
                        @csrf
                        @method('PATCH')
                        <label for="side-contact-method">Contacted via</label>
                        <div class="inline-control">
                            <select id="side-contact-method" name="contact_method" class="select">
                                <option value="">Not set</option>
                                @foreach ($contactMethods as $method)
                                    <option value="{{ $method->value }}" @selected($lead->contact_method === $method)>{{ $method->label() }}</option>
                                @endforeach
                            </select>
                            <button type="submit" class="btn btn-primary btn-sm">Save</button>
                        </div>
                        @if ($lead->contact_method)
                            <p class="field-hint">Last contacted via {{ $lead->contact_method->label() }}.</p>
                        @else
                            <p class="field-hint">Track which channel you used to reach this lead.</p>
                        @endif
                    </form>

                    <form method="POST" action="{{ route('leads.whatsapp-status', $lead) }}" class="side-form">
                        @csrf
                        @method('PATCH')
                        <label for="side-whatsapp-status">WhatsApp</label>
                        <div class="inline-control">
                            <select id="side-whatsapp-status" name="whatsapp_status" class="select">
                                <option value="">Not checked</option>
                                @foreach ($whatsappStatuses as $whatsappStatus)
                                    <option value="{{ $whatsappStatus->value }}" @selected($lead->whatsapp_status === $whatsappStatus)>{{ $whatsappStatus->label() }}</option>
                                @endforeach
                            </select>
                            <button type="submit" class="btn btn-primary btn-sm">Save</button>
                        </div>
                        <p class="field-hint">Mark whether this phone number has WhatsApp.</p>
                    </form>

                    <form method="POST" action="{{ route('leads.follow-up', $lead) }}" class="side-form">
                        @csrf
                        @method('PATCH')
                        <label for="side-follow-up">Follow-up date</label>
                        <div class="inline-control">
                            <input id="side-follow-up" type="date" name="follow_up_at" value="{{ $lead->follow_up_at?->format('Y-m-d') }}" class="input">
                            <button type="submit" class="btn btn-primary btn-sm">Save</button>
                        </div>
                        @if ($lead->follow_up_at)
                            <p class="field-hint {{ $lead->isFollowUpDue() ? 'text-danger' : '' }}">
                                @if ($lead->isFollowUpDue())
                                    <x-icon name="clock" /> Follow-up is due ({{ $lead->follow_up_at->format('M j, Y') }}).
                                @else
                                    <x-icon name="calendar" /> Scheduled for {{ $lead->follow_up_at->format('M j, Y') }}. Leave empty to clear.
                                @endif
                            </p>
                        @else
                            <p class="field-hint">Pick a date to get reminded on the dashboard.</p>
                        @endif
                    </form>

                    <div class="side-fact">
                        <span>Last contacted</span>
                        <strong>{{ $lead->last_contacted_at?->format('M j, Y H:i') ?? 'Never' }}</strong>
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <h2>Tags</h2>
                </div>
                <div class="card-body stack">
                    @if ($lead->tags->isEmpty())
                        <p class="empty-inline">No tags on this lead yet.</p>
                    @else
                        <div class="tag-manage-list">
                            @foreach ($lead->tags as $tag)
                                <span class="tag-chip {{ $tag->colorClass() }}">
                                    {{ $tag->name }}
                                    <form method="POST" action="{{ route('leads.tags.detach', [$lead, $tag]) }}">
                                        @csrf
                                        @method('DELETE')
                                        <button type="submit" aria-label="Remove tag {{ $tag->name }}" title="Remove tag"><x-icon name="x" /></button>
                                    </form>
                                </span>
                            @endforeach
                        </div>
                    @endif

                    <form method="POST" action="{{ route('leads.tags.attach', $lead) }}" class="inline-control">
                        @csrf
                        <label for="tag-name" class="sr-only">Tag name</label>
                        <input id="tag-name" type="text" name="name" list="tag-suggestions" class="input" maxlength="50" placeholder="Add a tag…" required autocomplete="off">
                        <datalist id="tag-suggestions">
                            @foreach ($availableTags as $tag)
                                <option value="{{ $tag->name }}"></option>
                            @endforeach
                        </datalist>
                        <button type="submit" class="btn btn-primary btn-sm"><x-icon name="plus" /> Add</button>
                    </form>
                    @error('name')
                        <p class="field-error">{{ $message }}</p>
                    @enderror
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <h2>Quick actions</h2>
                </div>
                <div class="card-body quick-list">
                    @if ($lead->primaryEmail())
                        <a href="mailto:{{ $lead->primaryEmail() }}" class="quick-action">
                            <span class="quick-icon"><x-icon name="mail" /></span>
                            <span><strong>Send email</strong><small>{{ $lead->primaryEmail() }}</small></span>
                        </a>
                    @endif
                    @if ($whatsappUrl !== '')
                        <a href="{{ $whatsappUrl }}" target="_blank" rel="noopener noreferrer" class="quick-action">
                            <span class="quick-icon"><x-icon name="whatsapp" /></span>
                            <span><strong>Message on WhatsApp</strong><small>{{ $lead->phone }}</small></span>
                        </a>
                    @elseif ($lead->hasPhone())
                        <a href="tel:{{ preg_replace('/[^0-9+]/', '', $lead->phone) }}" class="quick-action">
                            <span class="quick-icon"><x-icon name="phone" /></span>
                            <span><strong>Call business</strong><small>{{ $lead->phone }}</small></span>
                        </a>
                    @endif
                    @if ($lead->hasWebsite())
                        <a href="{{ $lead->website }}" target="_blank" rel="noopener noreferrer nofollow" class="quick-action">
                            <span class="quick-icon"><x-icon name="globe" /></span>
                            <span><strong>Visit website</strong><small>{{ $lead->websiteHost() }}</small></span>
                        </a>
                    @endif
                    @if ($mapsUrl !== '')
                        <a href="{{ $mapsUrl }}" target="_blank" rel="noopener noreferrer" class="quick-action">
                            <span class="quick-icon"><x-icon name="map-pin" /></span>
                            <span><strong>Open in Google Maps</strong><small>Listing &amp; directions</small></span>
                        </a>
                    @endif
                </div>
            </div>
        </aside>
    </div>
@endsection
