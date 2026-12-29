<?php

namespace App\Http\Controllers;

use App\Enums\LeadStatus;
use App\Models\Import;
use App\Models\Lead;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function __invoke(): View
    {
        $totalLeads = Lead::query()->count();
        $withEmail = Lead::query()->whereNotNull('emails')->whereJsonLength('emails', '>', 0)->count();
        $withWebsite = Lead::query()->whereNotNull('website')->where('website', '!=', '')->count();
        $withPhone = Lead::query()->whereNotNull('phone')->where('phone', '!=', '')->count();
        $starred = Lead::query()->where('is_starred', true)->count();
        $newThisWeek = Lead::query()->where('created_at', '>=', now()->subDays(7))->count();

        $statusCounts = Lead::query()
            ->selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $statusBreakdown = [];
        foreach (LeadStatus::cases() as $status) {
            $count = (int) ($statusCounts[$status->value] ?? 0);
            $statusBreakdown[] = [
                'status' => $status,
                'count' => $count,
                'percent' => $totalLeads > 0 ? (int) round($count / $totalLeads * 100) : 0,
            ];
        }

        $followUpCount = Lead::query()
            ->whereNotNull('follow_up_at')
            ->whereDate('follow_up_at', '<=', today())
            ->whereNotIn('status', [LeadStatus::Converted->value, LeadStatus::Lost->value])
            ->count();

        $followUps = Lead::query()
            ->with('tags')
            ->whereNotNull('follow_up_at')
            ->whereDate('follow_up_at', '<=', today())
            ->whereNotIn('status', [LeadStatus::Converted->value, LeadStatus::Lost->value])
            ->orderBy('follow_up_at')
            ->limit(5)
            ->get();

        $recentLeads = Lead::query()->with('tags')->latest()->limit(6)->get();
        $recentImports = Import::query()->latest()->limit(5)->get();

        $topCategories = Lead::query()
            ->whereNotNull('category')
            ->where('category', '!=', '')
            ->selectRaw('category, count(*) as total')
            ->groupBy('category')
            ->orderByDesc('total')
            ->limit(6)
            ->get();

        $topLocations = Lead::query()
            ->whereNotNull('search_location')
            ->where('search_location', '!=', '')
            ->selectRaw('search_location, count(*) as total')
            ->groupBy('search_location')
            ->orderByDesc('total')
            ->limit(6)
            ->get();

        $averageRating = (float) Lead::query()->whereNotNull('rating')->avg('rating');

        return view('dashboard', [
            'totalLeads' => $totalLeads,
            'withEmail' => $withEmail,
            'withWebsite' => $withWebsite,
            'withoutWebsite' => max(0, $totalLeads - $withWebsite),
            'withPhone' => $withPhone,
            'starred' => $starred,
            'newThisWeek' => $newThisWeek,
            'statusBreakdown' => $statusBreakdown,
            'followUps' => $followUps,
            'followUpCount' => $followUpCount,
            'recentLeads' => $recentLeads,
            'recentImports' => $recentImports,
            'topCategories' => $topCategories,
            'topLocations' => $topLocations,
            'averageRating' => $averageRating,
        ]);
    }
}
