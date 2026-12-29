@props(['status'])

<span {{ $attributes->merge(['class' => 'status-badge status-'.$status->value]) }}>
    <span class="status-dot"></span>{{ $status->label() }}
</span>
