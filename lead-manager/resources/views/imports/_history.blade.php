<div class="table-wrap">
    <table class="data-table import-table">
        <thead>
            <tr>
                <th>Imported</th>
                <th>File</th>
                <th>Status</th>
                <th class="text-center">Added</th>
                <th class="text-center">Updated</th>
                <th class="text-center">Unchanged</th>
                <th class="text-center">Failed</th>
                @unless ($compact ?? false)
                    <th>By</th>
                @endunless
            </tr>
        </thead>
        <tbody>
            @forelse ($imports as $import)
                <tr>
                    <td class="nowrap">
                        <span class="nowrap">{{ $import->created_at->format('M j, Y') }}</span>
                        <small class="muted block">{{ $import->created_at->format('H:i') }}</small>
                    </td>
                    <td>
                        <strong class="break-word">{{ $import->original_filename }}</strong>
                        <span class="badge badge-slate">{{ strtoupper($import->format) }}</span>
                        @if ($import->failed() && $import->error_message)
                            <p class="field-error">{{ $import->error_message }}</p>
                        @endif
                        @if (! empty($import->row_errors))
                            <details class="row-errors">
                                <summary>{{ count($import->row_errors) }} row issue{{ count($import->row_errors) === 1 ? '' : 's' }}</summary>
                                <ul>
                                    @foreach ($import->row_errors as $error)
                                        <li>{{ $error }}</li>
                                    @endforeach
                                </ul>
                            </details>
                        @endif
                    </td>
                    <td>
                        @if ($import->failed())
                            <span class="badge badge-red">Failed</span>
                        @else
                            <span class="badge badge-green">Completed</span>
                        @endif
                    </td>
                    <td class="text-center"><strong>{{ $import->imported_count }}</strong></td>
                    <td class="text-center">{{ $import->updated_count }}</td>
                    <td class="text-center">{{ $import->skipped_count }}</td>
                    <td class="text-center">{{ $import->failed_count }}</td>
                    @unless ($compact ?? false)
                        <td class="nowrap">{{ $import->user?->name ?? 'CLI' }}</td>
                    @endunless
                </tr>
            @empty
                <tr>
                    <td colspan="{{ ($compact ?? false) ? 7 : 8 }}">
                        <div class="empty-table">
                            <x-icon name="import" />
                            <p>No imports yet. Upload a MapLead export above to get started.</p>
                        </div>
                    </td>
                </tr>
            @endforelse
        </tbody>
    </table>
</div>
