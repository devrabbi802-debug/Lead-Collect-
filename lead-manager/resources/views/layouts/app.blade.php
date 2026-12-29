<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" data-theme="dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark light">
    <meta name="theme-color" content="#0a1412">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <script>
        (function () {
            try {
                var saved = window.localStorage.getItem('maplead-theme');
                document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
            } catch (error) { /* keep the default dark theme */ }
        })();
    </script>
    <title>@yield('title', 'Dashboard') · {{ config('app.name', 'MapLead Manager') }}</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    <link rel="stylesheet" href="{{ asset('css/app.css') }}?v={{ filemtime(public_path('css/app.css')) }}">
    @stack('head')
</head>
<body class="app-body">
    <div class="app-shell">
        <aside class="sidebar" id="sidebar">
            <a class="brand" href="{{ route('dashboard') }}">
                <span class="brand-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
                        <circle cx="12" cy="10" r="2.6"/>
                    </svg>
                </span>
                <span class="brand-text">
                    <strong>MapLead</strong>
                    <small>Lead Manager</small>
                </span>
            </a>

            <nav class="nav" aria-label="Main navigation">
                <span class="nav-label">Workspace</span>
                <a href="{{ route('dashboard') }}" class="nav-link {{ request()->routeIs('dashboard') ? 'is-active' : '' }}">
                    <x-icon name="dashboard" /> Dashboard
                </a>
                <a href="{{ route('leads.index') }}" class="nav-link {{ request()->routeIs('leads.*') ? 'is-active' : '' }}">
                    <x-icon name="leads" /> Leads
                </a>
                <a href="{{ route('imports.index') }}" class="nav-link {{ request()->routeIs('imports.*') ? 'is-active' : '' }}">
                    <x-icon name="import" /> Import Excel
                </a>
                <a href="{{ route('tags.index') }}" class="nav-link {{ request()->routeIs('tags.*') ? 'is-active' : '' }}">
                    <x-icon name="tag" /> Tags
                </a>
                <a href="{{ route('extension.index') }}" class="nav-link {{ request()->routeIs('extension.*') ? 'is-active' : '' }}">
                    <x-icon name="sync" /> Extension Sync
                </a>
            </nav>

            <div class="sidebar-foot">
                <div class="user-chip">
                    <span class="avatar">{{ mb_strtoupper(mb_substr(auth()->user()->name ?? 'A', 0, 1)) }}</span>
                    <span class="user-meta">
                        <strong>{{ auth()->user()->name }}</strong>
                        <small>{{ auth()->user()->email }}</small>
                    </span>
                </div>
                <form method="POST" action="{{ route('logout') }}">
                    @csrf
                    <button type="submit" class="btn btn-sidebar btn-block">
                        <x-icon name="logout" /> Log out
                    </button>
                </form>
            </div>
        </aside>

        <div class="sidebar-backdrop" data-close-sidebar></div>

        <div class="main">
            <header class="topbar">
                <button type="button" class="icon-btn mobile-menu" data-toggle-sidebar aria-label="Toggle navigation">
                    <x-icon name="menu" />
                </button>
                <h2 class="topbar-title">@yield('heading', 'Dashboard')</h2>
                <div class="topbar-actions">
                    <button type="button" class="icon-btn theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode">
                        <span class="theme-icon theme-icon--dark"><x-icon name="sun" /></span>
                        <span class="theme-icon theme-icon--light"><x-icon name="moon" /></span>
                    </button>
                    @yield('actions')
                </div>
            </header>

            <main class="content">
                @if (session('status'))
                    <div class="flash flash-success" role="status">
                        <x-icon name="check" />
                        <span>{{ session('status') }}</span>
                        <button type="button" class="flash-close" data-dismiss aria-label="Dismiss"><x-icon name="x" /></button>
                    </div>
                @endif

                @if (session('error'))
                    <div class="flash flash-error" role="alert">
                        <x-icon name="x" />
                        <span>{{ session('error') }}</span>
                        <button type="button" class="flash-close" data-dismiss aria-label="Dismiss"><x-icon name="x" /></button>
                    </div>
                @endif

                @if ($errors->any())
                    <div class="flash flash-error" role="alert">
                        <x-icon name="x" />
                        <div>
                            <strong>Please fix the following:</strong>
                            <ul class="flash-list">
                                @foreach ($errors->all() as $error)
                                    <li>{{ $error }}</li>
                                @endforeach
                            </ul>
                        </div>
                        <button type="button" class="flash-close" data-dismiss aria-label="Dismiss"><x-icon name="x" /></button>
                    </div>
                @endif

                @yield('content')
            </main>
        </div>
    </div>

    <div class="toast-stack" id="toastStack" aria-live="polite" aria-atomic="true"></div>

    <script src="{{ asset('js/app.js') }}?v={{ filemtime(public_path('js/app.js')) }}" defer></script>
    @stack('scripts')
</body>
</html>
