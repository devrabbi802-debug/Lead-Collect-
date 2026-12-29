@extends('layouts.app')

@php
    $isEdit = $lead->exists;
    $socials = old('socials', $lead->socials ?? []);
    $emailsValue = old('emails', implode("\n", $lead->emails ?? []));
    $socialFields = [
        'facebook' => 'Facebook',
        'instagram' => 'Instagram',
        'linkedin' => 'LinkedIn',
        'twitter' => 'X / Twitter',
        'youtube' => 'YouTube',
        'tiktok' => 'TikTok',
    ];
@endphp

@section('title', $isEdit ? 'Edit '.$lead->name : 'Add lead')
@section('heading', $isEdit ? 'Edit lead' : 'Add lead')

@section('actions')
    <a href="{{ $isEdit ? route('leads.show', $lead) : route('leads.index') }}" class="btn btn-secondary">
        <x-icon name="arrow-left" /> Cancel
    </a>
@endsection

@section('content')
    <div class="page-intro">
        <div>
            <h1>{{ $isEdit ? 'Edit '.$lead->name : 'Add a lead manually' }}</h1>
            <p>All fields except company name are optional. Fill in what you know — you can always edit it later.</p>
        </div>
    </div>

    <form method="POST" action="{{ $isEdit ? route('leads.update', $lead) : route('leads.store') }}" class="lead-form" novalidate>
        @csrf
        @if ($isEdit)
            @method('PUT')
        @endif

        <div class="card">
            <div class="card-header">
                <h2><span class="step-num">1</span> Company</h2>
            </div>
            <div class="card-body">
                <div class="form-grid">
                    <div class="field">
                        <label for="name">Company name <span class="required">*</span></label>
                        <input id="name" type="text" name="name" value="{{ old('name', $lead->name) }}" class="input @error('name') is-invalid @enderror" required maxlength="255" autofocus>
                        @error('name')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="category">Category</label>
                        <input id="category" type="text" name="category" value="{{ old('category', $lead->category) }}" class="input" maxlength="255" placeholder="e.g. Coffee Shop">
                    </div>

                    <div class="field">
                        <label for="phone">Phone</label>
                        <input id="phone" type="text" name="phone" value="{{ old('phone', $lead->phone) }}" class="input" maxlength="100" placeholder="+880 1711-000000">
                    </div>

                    <div class="field">
                        <label for="website">Website</label>
                        <input id="website" type="text" name="website" value="{{ old('website', $lead->website) }}" class="input @error('website') is-invalid @enderror" maxlength="2048" placeholder="example.com or https://example.com">
                        @error('website')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field field-full">
                        <label for="emails">Email addresses</label>
                        <textarea id="emails" name="emails" rows="2" class="textarea" placeholder="One email per line, e.g. hello@example.com">{{ $emailsValue }}</textarea>
                        <p class="field-hint">One email per line or separated by commas. Invalid addresses are ignored.</p>
                    </div>

                    <div class="field field-full">
                        <label for="description">Description</label>
                        <textarea id="description" name="description" rows="3" class="textarea" placeholder="What does this business do?">{{ old('description', $lead->description) }}</textarea>
                    </div>

                    <div class="field field-full">
                        <label for="address">Address</label>
                        <textarea id="address" name="address" rows="2" class="textarea" placeholder="Street, area, city">{{ old('address', $lead->address) }}</textarea>
                    </div>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2><span class="step-num">2</span> Online presence</h2>
            </div>
            <div class="card-body">
                <div class="form-grid">
                    <div class="field field-full">
                        <label for="logo_url">Logo URL</label>
                        <input id="logo_url" type="text" name="logo_url" value="{{ old('logo_url', $lead->logo_url) }}" class="input @error('logo_url') is-invalid @enderror" maxlength="2048" placeholder="https://example.com/logo.png">
                        @error('logo_url')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    @foreach ($socialFields as $key => $label)
                        <div class="field">
                            <label for="social-{{ $key }}">{{ $label }}</label>
                            <input id="social-{{ $key }}" type="text" name="socials[{{ $key }}]" value="{{ $socials[$key] ?? '' }}" class="input @error('socials.'.$key) is-invalid @enderror" maxlength="2048" placeholder="https://…">
                            @error('socials.'.$key)
                                <p class="field-error">{{ $message }}</p>
                            @enderror
                        </div>
                    @endforeach

                    <div class="field field-full">
                        <label for="google_maps_url">Google Maps URL</label>
                        <input id="google_maps_url" type="text" name="google_maps_url" value="{{ old('google_maps_url', $lead->google_maps_url) }}" class="input @error('google_maps_url') is-invalid @enderror" maxlength="2048" placeholder="https://www.google.com/maps/…">
                        <p class="field-hint">Leave empty to generate a link from the Place ID when possible.</p>
                        @error('google_maps_url')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2><span class="step-num">3</span> Business data</h2>
            </div>
            <div class="card-body">
                <div class="form-grid form-grid-3">
                    <div class="field">
                        <label for="rating">Rating (0–5)</label>
                        <input id="rating" type="number" name="rating" value="{{ old('rating', $lead->rating) }}" class="input @error('rating') is-invalid @enderror" min="0" max="5" step="0.1" placeholder="4.6">
                        @error('rating')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="reviews">Reviews</label>
                        <input id="reviews" type="number" name="reviews" value="{{ old('reviews', $lead->reviews) }}" class="input @error('reviews') is-invalid @enderror" min="0" step="1" placeholder="128">
                        @error('reviews')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="business_status">Business status</label>
                        <input id="business_status" type="text" name="business_status" value="{{ old('business_status', $lead->business_status) }}" class="input" maxlength="255" placeholder="OPERATIONAL">
                    </div>

                    <div class="field">
                        <label for="latitude">Latitude</label>
                        <input id="latitude" type="number" name="latitude" value="{{ old('latitude', $lead->latitude) }}" class="input @error('latitude') is-invalid @enderror" min="-90" max="90" step="0.0000001" placeholder="23.7461">
                        @error('latitude')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="longitude">Longitude</label>
                        <input id="longitude" type="number" name="longitude" value="{{ old('longitude', $lead->longitude) }}" class="input @error('longitude') is-invalid @enderror" min="-180" max="180" step="0.0000001" placeholder="90.3742">
                        @error('longitude')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="place_id">Place ID</label>
                        <input id="place_id" type="text" name="place_id" value="{{ old('place_id', $lead->place_id) }}" class="input" maxlength="255" placeholder="ChIJ…">
                    </div>

                    <div class="field">
                        <label for="source">Source</label>
                        <input id="source" type="text" name="source" value="{{ old('source', $lead->source) }}" class="input" maxlength="255" placeholder="google_maps / google_places">
                    </div>

                    <div class="field">
                        <label for="search_category">Searched category</label>
                        <input id="search_category" type="text" name="search_category" value="{{ old('search_category', $lead->search_category) }}" class="input" maxlength="255" placeholder="coffee shops">
                    </div>

                    <div class="field">
                        <label for="search_location">Searched location</label>
                        <input id="search_location" type="text" name="search_location" value="{{ old('search_location', $lead->search_location) }}" class="input" maxlength="255" placeholder="Dhanmondi, Dhaka">
                    </div>

                    <div class="field">
                        <label for="collected_at">Collected at</label>
                        <input id="collected_at" type="datetime-local" name="collected_at" value="{{ old('collected_at', $lead->collected_at?->format('Y-m-d\TH:i')) }}" class="input">
                    </div>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2><span class="step-num">4</span> Pipeline</h2>
            </div>
            <div class="card-body">
                <div class="form-grid form-grid-3">
                    <div class="field">
                        <label for="status">Status</label>
                        <select id="status" name="status" class="select @error('status') is-invalid @enderror" required>
                            @foreach ($statuses as $status)
                                <option value="{{ $status->value }}" @selected(old('status', $lead->status?->value ?? 'new') === $status->value)>{{ $status->label() }}</option>
                            @endforeach
                        </select>
                        @error('status')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="contact_method">Contacted via</label>
                        <select id="contact_method" name="contact_method" class="select @error('contact_method') is-invalid @enderror">
                            <option value="">Not set</option>
                            @foreach ($contactMethods as $method)
                                <option value="{{ $method->value }}" @selected(old('contact_method', $lead->contact_method?->value) === $method->value)>{{ $method->label() }}</option>
                            @endforeach
                        </select>
                        @error('contact_method')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="whatsapp_status">WhatsApp</label>
                        <select id="whatsapp_status" name="whatsapp_status" class="select @error('whatsapp_status') is-invalid @enderror">
                            <option value="">Not checked</option>
                            @foreach ($whatsappStatuses as $whatsappStatus)
                                <option value="{{ $whatsappStatus->value }}" @selected(old('whatsapp_status', $lead->whatsapp_status?->value) === $whatsappStatus->value)>{{ $whatsappStatus->label() }}</option>
                            @endforeach
                        </select>
                        @error('whatsapp_status')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field">
                        <label for="follow_up_at">Follow-up date</label>
                        <input id="follow_up_at" type="date" name="follow_up_at" value="{{ old('follow_up_at', $lead->follow_up_at?->format('Y-m-d')) }}" class="input @error('follow_up_at') is-invalid @enderror">
                        @error('follow_up_at')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>

                    <div class="field field-checkbox">
                        <label>Priority</label>
                        <input type="hidden" name="is_starred" value="0">
                        <label class="checkbox-row checkbox-card">
                            <input type="checkbox" name="is_starred" value="1" @checked(old('is_starred', $lead->is_starred))>
                            <span><x-icon name="star" /> Star this lead</span>
                        </label>
                    </div>
                </div>

                @if ($isEdit && $lead->tags->isNotEmpty())
                    <div class="form-tags">
                        <span class="muted">Tags:</span>
                        @foreach ($lead->tags as $tag)
                            <x-tag-chip :tag="$tag" />
                        @endforeach
                        <a href="{{ route('leads.show', $lead) }}" class="card-link">Manage tags on the lead page</a>
                    </div>
                @endif
            </div>
        </div>

        <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-lg">
                <x-icon name="check" /> {{ $isEdit ? 'Save changes' : 'Create lead' }}
            </button>
            <a href="{{ $isEdit ? route('leads.show', $lead) : route('leads.index') }}" class="btn btn-ghost btn-lg">Cancel</a>
        </div>
    </form>
@endsection
