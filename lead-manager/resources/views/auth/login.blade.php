<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" data-theme="dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark light">
    <meta name="theme-color" content="#0a1412">
    <script>
        (function () {
            try {
                var saved = window.localStorage.getItem('maplead-theme');
                document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
            } catch (error) { /* keep the default dark theme */ }
        })();
    </script>
    <title>Sign in · {{ config('app.name', 'MapLead Manager') }}</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    <link rel="stylesheet" href="{{ asset('css/app.css') }}?v={{ filemtime(public_path('css/app.css')) }}">
</head>
<body class="auth-body">
    <button type="button" class="icon-btn theme-toggle auth-theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode">
        <span class="theme-icon theme-icon--dark"><x-icon name="sun" /></span>
        <span class="theme-icon theme-icon--light"><x-icon name="moon" /></span>
    </button>

    <div class="auth-wrap">
        <div class="auth-card">
            <div class="auth-brand">
                <span class="brand-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
                        <circle cx="12" cy="10" r="2.6"/>
                    </svg>
                </span>
                <div>
                    <strong>MapLead</strong>
                    <small>Lead Manager</small>
                </div>
            </div>

            <h1>Welcome back</h1>
            <p class="auth-subtitle">Sign in to manage the leads collected by your MapLead extension.</p>

            <form method="POST" action="{{ route('login.store') }}" class="auth-form">
                @csrf
                <div class="field">
                    <label for="email">Email address</label>
                    <input id="email" type="email" name="email" value="{{ old('email') }}" class="input @error('email') is-invalid @enderror" required autofocus autocomplete="username" placeholder="you@example.com">
                    @error('email')
                        <p class="field-error">{{ $message }}</p>
                    @enderror
                </div>

                <div class="field">
                    <label for="password">Password</label>
                    <input id="password" type="password" name="password" class="input @error('password') is-invalid @enderror" required autocomplete="current-password" placeholder="••••••••">
                    @error('password')
                        <p class="field-error">{{ $message }}</p>
                    @enderror
                </div>

                <label class="checkbox-row">
                    <input type="checkbox" name="remember" value="1" @checked(old('remember'))>
                    <span>Keep me signed in</span>
                </label>

                <button type="submit" class="btn btn-primary btn-block btn-lg">Sign in</button>
            </form>

            @if (app()->environment('local'))
                <p class="auth-hint">
                    Seeded admin: <strong>{{ config('maplead.admin.email') }}</strong> / <strong>{{ config('maplead.admin.password') }}</strong>
                </p>
            @endif
        </div>
    </div>

    <script src="{{ asset('js/app.js') }}?v={{ filemtime(public_path('js/app.js')) }}" defer></script>
</body>
</html>
