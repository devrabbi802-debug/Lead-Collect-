@extends('layouts.app')

@section('title', 'Extension Sync')
@section('heading', 'Extension Sync')

@section('actions')
    <a href="{{ route('leads.index') }}" class="btn btn-secondary">
        <x-icon name="leads" /> View leads
    </a>
@endsection

@section('content')
    <div class="page-intro">
        <div>
            <h1>Show all leads together in the extension</h1>
            <p>Connect the MapLead Chrome extension to this app. The extension reads your leads from here and shows them in its <strong>Results</strong> list together with the leads collected in the browser. It can also relay selected-lead emails through this app’s mail settings or an SMTP account entered in the extension.</p>
        </div>
    </div>

    @if ($token === '')
        <div class="flash flash-error" role="alert">
            <x-icon name="x" />
            <div>
                <strong>Sync token is not configured.</strong>
                Add <code>MAPLEAD_SYNC_TOKEN=your-long-random-token</code> to <code>.env</code> (and <code>.env.example</code> for other installs), then run <code>php artisan config:clear</code>. Until then the extension API rejects every request.
            </div>
        </div>
    @endif

    <div class="two-col">
        <div class="card">
            <div class="card-header">
                <h2>Connection details</h2>
                <span class="count-pill">{{ number_format($leadCount) }} {{ \Illuminate\Support\Str::plural('lead', $leadCount) }}</span>
            </div>
            <div class="card-body stack">
                <div class="field">
                    <label for="sync-url">Lead Manager URL</label>
                    <div class="copy-row">
                        <input id="sync-url" type="text" readonly value="{{ $serverUrl }}" class="input" onfocus="this.select()">
                        <button type="button" class="btn btn-secondary" data-copy="{{ $serverUrl }}">
                            <x-icon name="copy" /> <span data-copy-label>Copy</span>
                        </button>
                    </div>
                    <p class="field-hint">Open this URL on the same computer as Chrome (use a LAN IP or domain if the extension runs on another device, and make sure the server is reachable).</p>
                </div>

                <div class="field">
                    <label for="sync-token">Sync token</label>
                    <div class="copy-row">
                        <input id="sync-token" type="text" readonly value="{{ $token }}" class="input token-input" placeholder="Not configured" onfocus="this.select()">
                        <button type="button" class="btn btn-secondary" data-copy="{{ $token }}" @disabled($token === '')>
                            <x-icon name="copy" /> <span data-copy-label>Copy</span>
                        </button>
                    </div>
                    <p class="field-hint">Access token sent as <code>Authorization: Bearer &lt;token&gt;</code>. It can read your leads and relay email through <code>/api/mail/send</code>. Keep it private — anyone with it can read your leads and send email from this app.</p>
                </div>

                <div class="fact-box">
                    <div>
                        <span>Leads endpoint</span>
                        <code>{{ $endpoint }}</code>
                    </div>
                    <div>
                        <span>Connection test</span>
                        <code>{{ $pingEndpoint }}</code>
                    </div>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-header">
                <h2>Connect the Chrome extension</h2>
            </div>
            <div class="card-body">
                <ol class="steps-list">
                    <li>
                        <span class="step-num">1</span>
                        <div>
                            <strong>Update the extension</strong>
                            <p>Reload the unpacked extension from the <code>extension/</code> folder in <code>chrome://extensions</code> (Developer mode → Reload). Version 1.1.0 or newer includes the sync card.</p>
                        </div>
                    </li>
                    <li>
                        <span class="step-num">2</span>
                        <div>
                            <strong>Copy the URL and token</strong>
                            <p>Use the <em>Copy</em> buttons on this page.</p>
                        </div>
                    </li>
                    <li>
                        <span class="step-num">3</span>
                        <div>
                            <strong>Paste them into the extension</strong>
                            <p>Open the MapLead dashboard → <strong>Laravel Lead Manager sync</strong> card → paste the <em>Lead Manager URL</em> and <em>Sync token</em> → click <strong>Sync leads</strong>.</p>
                        </div>
                    </li>
                    <li>
                        <span class="step-num">4</span>
                        <div>
                            <strong>See every lead together</strong>
                            <p>All leads from this app are merged into the extension’s <strong>Results</strong> list alongside the ones collected in the browser — duplicates are matched by Place ID or name + phone + address. Use <strong>Rows per page → All</strong> in the Results footer to list everything on one page, and export the combined list to Excel/CSV as usual.</p>
                        </div>
                    </li>
                </ol>

                <ul class="check-list extension-notes">
                    <li><x-icon name="check" /> <span>The extension syncs automatically when you open its dashboard (and whenever you press <strong>Sync leads</strong>).</span></li>
                    <li><x-icon name="check" /> <span>Sync is read-only: editing or removing leads in the extension does not change what is stored here.</span></li>
                    <li><x-icon name="check" /> <span>The same token also lets the extension send selected-lead emails through <code>/api/mail/send</code>, using this app’s <code>.env</code> mail settings or the SMTP account saved in the extension.</span></li>
                    <li><x-icon name="check" /> <span>Leads you add, import, edit, tag or mark in this app are picked up on the next sync.</span></li>
                    <li><x-icon name="check" /> <span>To disconnect the extension, remove the token from the extension’s sync card or set <code>MAPLEAD_SYNC_TOKEN=</code> in <code>.env</code> (this disables both sync and the email relay).</span></li>
                </ul>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-header">
            <h2>API reference</h2>
        </div>
        <div class="card-body stack">
            <p class="text-muted">The leads sync endpoint is read-only and protected by the bearer token. It returns leads in the same JSON shape the extension uses locally. The same token also protects <code>POST /api/mail/send</code>, which relays plain-text email through the Laravel mailer or runtime SMTP details supplied by the extension.</p>
            <pre class="code-block"><code>curl -H "Accept: application/json" \
     -H "Authorization: Bearer {{ $token !== '' ? $token : 'YOUR_SYNC_TOKEN' }}" \
     {{ $endpoint }}</code></pre>
            <pre class="code-block"><code>{
  "count": {{ $leadCount }},
  "generated_at": "2026-12-29T06:00:00+06:00",
  "leads": [
    {
      "id": "ChIJ…",
      "placeId": "ChIJ…",
      "name": "Dhanmondi Coffee House",
      "category": "Coffee Shop",
      "phone": "+880 1711-000001",
      "website": "https://dhanmondicoffee.example.com/",
      "emails": ["hello@dhanmondicoffee.example.com"],
      "socials": { "facebook": "https://facebook.com/…" },
      "googleMapsUrl": "https://www.google.com/maps/…",
      "rating": 4.6,
      "reviews": 128,
      "status": "contacted",
      "tags": ["Hot"]
    }
  ]
}</code></pre>
        </div>
    </div>
@endsection
