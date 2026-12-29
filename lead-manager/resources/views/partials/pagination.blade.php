@if ($paginator->hasPages())
    <nav class="pagination" role="navigation" aria-label="Pagination">
        <div class="pagination-info">
            Showing <strong>{{ $paginator->firstItem() }}</strong>–<strong>{{ $paginator->lastItem() }}</strong> of <strong>{{ $paginator->total() }}</strong>
        </div>
        <div class="pagination-links">
            @if ($paginator->onFirstPage())
                <span class="page-btn is-disabled"><x-icon name="chevron-left" /></span>
            @else
                <a href="{{ $paginator->previousPageUrl() }}" class="page-btn" rel="prev" aria-label="Previous page"><x-icon name="chevron-left" /></a>
            @endif

            @foreach ($elements as $element)
                @if (is_string($element))
                    <span class="page-ellipsis">{{ $element }}</span>
                @endif

                @if (is_array($element))
                    @foreach ($element as $page => $url)
                        @if ($page == $paginator->currentPage())
                            <span class="page-btn is-current" aria-current="page">{{ $page }}</span>
                        @else
                            <a href="{{ $url }}" class="page-btn">{{ $page }}</a>
                        @endif
                    @endforeach
                @endif
            @endforeach

            @if ($paginator->hasMorePages())
                <a href="{{ $paginator->nextPageUrl() }}" class="page-btn" rel="next" aria-label="Next page"><x-icon name="chevron-right" /></a>
            @else
                <span class="page-btn is-disabled"><x-icon name="chevron-right" /></span>
            @endif
        </div>
    </nav>
@elseif ($paginator->total() > 0)
    <div class="pagination">
        <div class="pagination-info">Showing <strong>{{ $paginator->total() }}</strong> {{ \Illuminate\Support\Str::plural('lead', $paginator->total()) }}</div>
    </div>
@endif
