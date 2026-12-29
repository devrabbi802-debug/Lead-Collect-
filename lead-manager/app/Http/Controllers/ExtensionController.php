<?php

namespace App\Http\Controllers;

use App\Models\Lead;
use Illuminate\View\View;

class ExtensionController extends Controller
{
    public function __invoke(): View
    {
        return view('extension.index', [
            'serverUrl' => rtrim(url('/'), '/'),
            'endpoint' => url('/api/leads'),
            'pingEndpoint' => url('/api/ping'),
            'token' => (string) config('maplead.sync.token'),
            'leadCount' => Lead::query()->count(),
        ]);
    }
}
