@props(['tag'])

<span {{ $attributes->merge(['class' => 'tag-chip '.$tag->colorClass()]) }}>{{ $tag->name }}</span>
