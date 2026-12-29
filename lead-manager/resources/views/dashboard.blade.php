@extends('layouts.app')

@section('title', 'Dashboard')
@section('heading', 'Dashboard')

@section('actions')
    <a href="{{ route('imports.index') }}" class="btn btn-primary">
        <x-icon name="import" /> Import Excel
    </a>
    <a href="{{ route('leads.create') }}" class="btn btn-secondary">
        <x-icon name="plus" /> Add lead
    </a>
@endsection

@section('content')
    @if ($totalLeads === 0)
        <div class="card onboarding">
            <div class="onboarding-icon"><x-icon name="import" /></div>
            <h1>Import your first MapLead export</h1>
            <p>
                Upload the Excel (.xlsx) or CSV file you exported from the MapLead Chrome extension.
                Leads are de-duplicated by Place ID or name + phone + address, so importing the same file again is safe.
            </p>
            <div class="onboarding-actions">
                <a href="{{ route('imports.index') }}" class="btn btn-primary btn-lg"><x-icon name="import" /> Import Excel / CSV</a>
                <a href="{{ route('imports.sample', 'xlsx') }}" class="btn btn-secondary btn-lg"><x-icon name="download" /> Download sample Excel</a>
                <a href="{{ route('leads.create') }}" class="btn btn-ghost btn-lg"><x-icon name="plus" /> Add a lead manually</a>
            </div>
        </div>

        @if ($recentImports->isNotEmpty())
            <div class="card">
                <div class="card-header">
                    <h2>Recent imports</h2>
                </div>
                @include('imports._history', ['imports' => $recentImports, 'compact' => true])
            </div>
        @endif
    @else
        @php
            $emailRate = (int) round($withEmail / max(1, $totalLeads) * 100);
            $websiteRate = (int) round($withWebsite / max(1, $totalLeads) * 100);
            $phoneRate = (int) round($withPhone / max(1, $totalLeads) * 100);
        @endphp

        <div class="page-intro">
            <div>
                <h1>Lead overview</h1>
                <p>Track businesses collected by the MapLead extension and move them through your pipeline.</p>
            </div>
        </div>

        <div class="stat-grid stat-grid-5">
            <div class="stat-card">
                <div class="stat-icon stat-icon-green"><x-icon name="leads" /></div>
                <div class="stat-body">
                    <span class="stat-label">Total leads</span>
                    <strong class="stat-value">{{ number_format($totalLeads) }}</strong>
                    <span class="stat-hint">+{{ $newThisWeek }} in last 7 days</span>
                </div>
            </div>
            <div class="stat-card">
                <div class="stat-icon stat-icon-blue"><x-icon name="mail" /></div>
                <div class="stat-body">
                    <span class="stat-label">With email</span>
                    <strong class="stat-value">{{ number_format($withEmail) }}</strong>
                    <span class="stat-hint">{{ $emailRate }}% coverage</span>
                </div>
            </div>
            <div class="stat-card">
                <div class="stat-icon stat-icon-violet"><x-icon name="globe" /></div>
                <div class="stat-body">
                    <span class="stat-label">With website</span>
                    <strong class="stat-value">{{ number_format($withWebsite) }}</strong>
                    <span class="stat-hint">{{ $withoutWebsite }} without a website</span>
                </div>
            </div>
            <div class="stat-card">
                <div class="stat-icon stat-icon-amber"><x-icon name="phone" /></div>
                <div class="stat-body">
                    <span class="stat-label">With phone</span>
                    <strong class="stat-value">{{ number_format($withPhone) }}</strong>
                    <span class="stat-hint">{{ $phoneRate }}% coverage</span>
                </div>
            </div>
            <div class="stat-card">
                <div class="stat-icon stat-icon-slate"><x-icon name="star" /></div>
                <div class="stat-body">
                    <span class="stat-label">Starred</span>
                    <strong class="stat-value">{{ number_format($starred) }}</strong>
                    <span class="stat-hint">{{ $averageRating > 0 ? 'Avg rating '.number_format($averageRating, 1) : 'No ratings yet' }}</span>
                </div>
            </div>
        </div>

        <div class="dash-grid">
            <div class="dash-main">
                <div class="card">
                    <div class="card-header">
                        <h2>Pipeline</h2>
                        <a href="{{ route('leads.index') }}" class="card-link">All leads <x-icon name="chevron-right" /></a>
                    </div>
                    <div class="card-body">
                        <div class="pipeline-list">
                            @foreach ($statusBreakdown as $row)
                                <a class="pipeline-row" href="{{ route('leads.index', ['status' => $row['status']->value]) }}">
                                    <span class="pipeline-label">
                                        <x-status-badge :status="$row['status']" />
                                    </span>
                                    <span class="progress">
                                        <span class="progress-bar progress-{{ $row['status']->tone() }}" style="width: {{ $row['percent'] }}%"></span>
                                    </span>
                                    <span class="pipeline-count">{{ number_format($row['count']) }}</span>
                                </a>
                            @endforeach
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h2>Recent leads</h2>
                        <a href="{{ route('leads.index') }}" class="card-link">View all <x-icon name="chevron-right" /></a>
                    </div>
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Company</th>
                                    <th>Contact</th>
                                    <th>Status</th>
                                    <th>Added</th>
                                </tr>
                            </thead>
                            <tbody>
                                @foreach ($recentLeads as $lead)
                                    <tr>
                                        <td>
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
                                                    <a href="{{ route('leads.show', $lead) }}" class="company-name">{{ $lead->name }}</a>
                                                    @if ($lead->category)
                                                        <small>{{ $lead->category }}</small>
                                                    @endif
                                                </span>
                                            </div>
                                        </td>
                                        <td>
                                            <div class="contact-cell">
                                                @if ($lead->hasPhone())
                                                    @php $whatsappUrl = $lead->whatsappUrl(); @endphp
                                                    @if ($whatsappUrl !== '')
                                                        <a href="{{ $whatsappUrl }}" target="_blank" rel="noopener noreferrer" title="Open WhatsApp chat with {{ $lead->name }}"><x-icon name="whatsapp" /> {{ $lead->phone }}</a>
                                                    @else
                                                        <span><x-icon name="phone" /> {{ $lead->phone }}</span>
                                                    @endif
                                                @endif
                                                @if ($lead->primaryEmail())
                                                    <span><x-icon name="mail" /> {{ $lead->primaryEmail() }}</span>
                                                @endif
                                                @if (! $lead->hasPhone() && ! $lead->primaryEmail())
                                                    <span class="muted">—</span>
                                                @endif
                                            </div>
                                        </td>
                                        <td><x-status-badge :status="$lead->status" /></td>
                                        <td class="nowrap muted">{{ $lead->created_at?->diffForHumans() }}</td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <div class="dash-side">
                <div class="card">
                    <div class="card-header">
                        <h2>Follow-ups due</h2>
                        <span class="count-pill">{{ $followUpCount }}</span>
                    </div>
                    <div class="card-body">
                        @if ($followUps->isEmpty())
                            <p class="empty-inline">No follow-ups due today. Set a follow-up date on a lead to see it here.</p>
                        @else
                            <ul class="followup-list">
                                @foreach ($followUps as $lead)
                                    <li>
                                        <a href="{{ route('leads.show', $lead) }}" class="followup-item">
                                            <span class="company-logo company-logo-sm"><span class="monogram">{{ $lead->monogram }}</span></span>
                                            <span class="followup-text">
                                                <strong>{{ $lead->name }}</strong>
                                                <small class="{{ $lead->follow_up_at->isPast() && ! $lead->follow_up_at->isToday() ? 'text-danger' : 'text-warning' }}">
                                                    <x-icon name="calendar" /> {{ $lead->follow_up_at->format('M j, Y') }}
                                                    @if ($lead->follow_up_at->isToday())
                                                        · Today
                                                    @elseif ($lead->follow_up_at->isPast())
                                                        · Overdue
                                                    @endif
                                                </small>
                                            </span>
                                        </a>
                                    </li>
                                @endforeach
                            </ul>
                            @if ($followUpCount > $followUps->count())
                                <a href="{{ route('leads.index', ['follow_up' => 'due']) }}" class="card-link">View all {{ $followUpCount }} due <x-icon name="chevron-right" /></a>
                            @endif
                        @endif
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h2>Top categories</h2>
                    </div>
                    <div class="card-body">
                        @if ($topCategories->isEmpty())
                            <p class="empty-inline">No categories yet.</p>
                        @else
                            <ul class="rank-list">
                                @foreach ($topCategories as $item)
                                    <li>
                                        <a href="{{ route('leads.index', ['category' => $item->category]) }}">
                                            <span class="rank-name">{{ $item->category }}</span>
                                            <span class="rank-count">{{ $item->total }}</span>
                                        </a>
                                    </li>
                                @endforeach
                            </ul>
                        @endif
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h2>Top locations</h2>
                    </div>
                    <div class="card-body">
                        @if ($topLocations->isEmpty())
                            <p class="empty-inline">No searched locations yet.</p>
                        @else
                            <ul class="rank-list">
                                @foreach ($topLocations as $item)
                                    <li>
                                        <a href="{{ route('leads.index', ['location' => $item->search_location]) }}">
                                            <span class="rank-name">{{ $item->search_location }}</span>
                                            <span class="rank-count">{{ $item->total }}</span>
                                        </a>
                                    </li>
                                @endforeach
                            </ul>
                        @endif
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h2>Recent imports</h2>
                        <a href="{{ route('imports.index') }}" class="card-link">Import <x-icon name="chevron-right" /></a>
                    </div>
                    <div class="card-body">
                        @forelse ($recentImports as $import)
                            <div class="import-mini">
                                <div class="import-mini-top">
                                    <strong title="{{ $import->original_filename }}">{{ $import->original_filename }}</strong>
                                    <span class="badge badge-{{ $import->failed() ? 'red' : 'green' }}">{{ $import->failed() ? 'Failed' : 'Done' }}</span>
                                </div>
                                <small>
                                    {{ $import->created_at->format('M j, Y H:i') }}
                                    @unless ($import->failed())
                                        · {{ $import->imported_count }} added, {{ $import->updated_count }} updated
                                    @endunless
                                </small>
                            </div>
                        @empty
                            <p class="empty-inline">No imports yet.</p>
                        @endforelse
                    </div>
                </div>
            </div>
        </div>
    @endif
@endsection
