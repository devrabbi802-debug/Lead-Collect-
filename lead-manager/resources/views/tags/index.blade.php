@extends('layouts.app')

@section('title', 'Tags')
@section('heading', 'Tags')

@section('content')
    <div class="page-intro">
        <div>
            <h1>Organise leads with tags</h1>
            <p>Create tags like “Hot”, “Follow Up” or “Priority”, then attach them to leads from the lead page or with bulk actions.</p>
        </div>
    </div>

    <div class="two-col two-col-narrow">
        <div class="card">
            <div class="card-header">
                <h2>Create a tag</h2>
            </div>
            <div class="card-body">
                <form method="POST" action="{{ route('tags.store') }}" class="tag-create-form">
                    @csrf
                    <div class="field">
                        <label for="new-tag-name">Tag name</label>
                        <input id="new-tag-name" type="text" name="name" value="{{ old('name') }}" class="input @error('name') is-invalid @enderror" maxlength="40" required placeholder="e.g. Hot lead">
                        @error('name')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>
                    <div class="field">
                        <label for="new-tag-color">Colour</label>
                        <select id="new-tag-color" name="color" class="select">
                            @foreach ($colors as $color)
                                <option value="{{ $color }}" @selected(old('color', 'green') === $color)>{{ ucfirst($color) }}</option>
                            @endforeach
                        </select>
                        @error('color')
                            <p class="field-error">{{ $message }}</p>
                        @enderror
                    </div>
                    <button type="submit" class="btn btn-primary"><x-icon name="plus" /> Create tag</button>
                </form>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2>All tags</h2>
                <span class="count-pill">{{ $tags->count() }}</span>
            </div>
            <div class="card-body">
                @forelse ($tags as $tag)
                    <div class="tag-manage-row">
                        <form method="POST" action="{{ route('tags.update', $tag) }}" class="tag-edit-form">
                            @csrf
                            @method('PUT')
                            <input type="text" name="name" value="{{ $tag->name }}" class="input input-sm" maxlength="40" required aria-label="Tag name">
                            <select name="color" class="select select-sm" aria-label="Tag colour">
                                @foreach ($colors as $color)
                                    <option value="{{ $color }}" @selected($tag->color === $color)>{{ ucfirst($color) }}</option>
                                @endforeach
                            </select>
                            <button type="submit" class="btn btn-secondary btn-sm">Save</button>
                        </form>
                        <a href="{{ route('leads.index', ['tag' => $tag->id]) }}" class="tag-count-link" title="View leads with this tag">
                            {{ $tag->leads_count }} {{ \Illuminate\Support\Str::plural('lead', $tag->leads_count) }}
                        </a>
                        <form method="POST" action="{{ route('tags.destroy', $tag) }}" data-confirm="Delete the tag “{{ $tag->name }}”? Leads themselves will not be deleted.">
                            @csrf
                            @method('DELETE')
                            <button type="submit" class="icon-btn icon-btn-danger" aria-label="Delete tag {{ $tag->name }}" title="Delete tag"><x-icon name="trash" /></button>
                        </form>
                    </div>
                @empty
                    <div class="empty-table">
                        <x-icon name="tag" />
                        <p>No tags yet. Create your first tag on the left, or add one while viewing a lead.</p>
                    </div>
                @endforelse
            </div>
        </div>
    </div>
@endsection
