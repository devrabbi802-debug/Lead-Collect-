<?php

namespace App\Http\Controllers;

use App\Exceptions\LeadImportException;
use App\Models\Import;
use App\Services\LeadImportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ImportController extends Controller
{
    public function __construct(private readonly LeadImportService $importService) {}

    public function index(): View
    {
        return view('imports.index', [
            'imports' => Import::query()->with('user')->latest()->paginate(10),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,csv,txt', 'extensions:xlsx,csv,txt', 'max:20480'],
            'overwrite' => ['nullable', 'boolean'],
        ]);

        $file = $request->file('file');
        $originalName = $file->getClientOriginalName();

        try {
            $import = $this->importService->import(
                $file->getRealPath(),
                $originalName,
                $request->boolean('overwrite'),
                $request->user()->id,
            );
        } catch (LeadImportException $exception) {
            return redirect()->route('imports.index')->with('error', $exception->getMessage());
        }

        $summary = sprintf(
            'Import finished: %d added, %d updated, %d unchanged, %d failed.',
            $import->imported_count,
            $import->updated_count,
            $import->skipped_count,
            $import->failed_count,
        );

        return redirect()->route('imports.index')->with('status', $summary);
    }

    public function sample(string $format): BinaryFileResponse
    {
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 404);

        $path = resource_path("samples/sample-leads.{$format}");
        abort_unless(is_file($path), 404);

        return response()->download($path, "maplead-sample-leads.{$format}");
    }
}
