<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateSyncToken
{
    /**
     * Allow extension API requests (lead sync and email relay) that carry the configured bearer token.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('maplead.sync.token');
        $provided = (string) $request->bearerToken();

        if ($expected === '' || $provided === '' || ! hash_equals($expected, $provided)) {
            return response()->json([
                'message' => 'Invalid or missing sync token. Copy the token from the Lead Manager Extension Sync page.',
            ], 401);
        }

        return $next($request);
    }
}
