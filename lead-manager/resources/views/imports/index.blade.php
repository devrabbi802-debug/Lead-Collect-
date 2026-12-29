@extends('layouts.app')

@section('title', 'Import Excel')
@section('heading', 'Import Excel')

@section('actions')
    <a href="{{ route('leads.index') }}" class="btn btn-secondary">
        <x-icon name="leads" /> View leads
    </a>
@endsection

@section('content')
    <div class="page-intro">
        <div>
            <h1>Import MapLead exports</h1>
            <p>Upload the Excel or CSV file exported by the MapLead extension. Existing leads are matched by Place ID (or name + phone + address) and never duplicated.</p>
        </div>
    </div>

    <div class="two-col">
        <div class="card">
            <div class="card-header">
                <h2>Upload a file</h2>
            </div>
            <div class="card-body">
                <form method="POST" action="{{ route('imports.store') }}" enctype="multipart/form-data" class="import-form">
                    @csrf
                    <label class="upload-zone @error('file') is-invalid @enderror" for="import-file" data-upload-zone>
                        <input type="file" name="file" id="import-file" accept=".xlsx,.csv,.txt" class="file-input" required data-file-input>
                        <span class="upload-icon"><x-icon name="import" /></span>
                        <span class="upload-title" data-file-label>Choose an Excel (.xlsx) or CSV file</span>
                        <span class="upload-hint">Drag &amp; drop here or click to browse · max 20 MB</span>
                    </label>
                    @error('file')
                        <p class="field-error">{{ $message }}</p>
                    @enderror

                    <label class="checkbox-row">
                        <input type="checkbox" name="overwrite" value="1" @checked(old('overwrite'))>
                        <span>
                            Overwrite existing leads with non-empty values from this file
                            <small>Off by default. Imported leads always keep their status, tags, notes and follow-up dates.</small>
                        </span>
                    </label>

                    <button type="submit" class="btn btn-primary btn-lg">
                        <x-icon name="import" /> Import leads
                    </button>
                </form>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2>What gets imported</h2>
            </div>
            <div class="card-body">
                <p class="text-muted">The importer reads the <strong>Leads</strong> sheet from a MapLead Excel export (or the matching CSV). Supported columns:</p>
                <div class="chip-cloud">
                    @foreach (['Company Name', 'Category', 'Phone', 'Email(s)', 'Website', 'Description', 'Address', 'Rating', 'Reviews', 'Google Maps', 'Social Profiles', 'Business Status', 'Latitude', 'Longitude', 'Place ID', 'Source', 'Searched Category', 'Searched Location', 'Collected At', 'Logo URL'] as $column)
                        <span class="chip">{{ $column }}</span>
                    @endforeach
                </div>
                <ul class="check-list">
                    <li><x-icon name="check" /> Cell hyperlinks (website, email, Google Maps, logo) are preserved.</li>
                    <li><x-icon name="check" /> New leads start with the <strong>New</strong> status.</li>
                    <li><x-icon name="check" /> Re-importing the same file only fills missing fields; emails and social profiles are merged.</li>
                    <li><x-icon name="check" /> Status, tags, notes, stars and follow-up dates are never overwritten by an import.</li>
                </ul>
                <div class="sample-links">
                    <span class="text-muted">Need a test file?</span>
                    <a href="{{ route('imports.sample', 'xlsx') }}" class="btn btn-secondary btn-sm"><x-icon name="download" /> Sample Excel</a>
                    <a href="{{ route('imports.sample', 'csv') }}" class="btn btn-secondary btn-sm"><x-icon name="download" /> Sample CSV</a>
                </div>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-header">
            <h2>Import history</h2>
            <span class="count-pill">{{ $imports->total() }}</span>
        </div>
        @include('imports._history', ['imports' => $imports, 'compact' => false])
        @if ($imports->hasPages())
            <div class="card-body">
                {{ $imports->links('partials.pagination') }}
            </div>
        @endif
    </div>
@endsection
