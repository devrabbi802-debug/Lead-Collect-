<?php

namespace App\Http\Controllers;

use App\Models\Tag;
use App\Support\LeadNormalizer;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class TagController extends Controller
{
    public function index(): View
    {
        return view('tags.index', [
            'tags' => Tag::query()->withCount('leads')->orderBy('name')->get(),
            'colors' => Tag::COLORS,
        ]);
    }

    /**
     * @throws ValidationException
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $this->validateTag($request);
        $this->ensureUniqueName($validated['name']);

        Tag::query()->create($validated);

        return back()->with('status', "Tag \"{$validated['name']}\" created.");
    }

    /**
     * @throws ValidationException
     */
    public function update(Request $request, Tag $tag): RedirectResponse
    {
        $validated = $this->validateTag($request);
        $this->ensureUniqueName($validated['name'], $tag->getKey());

        $tag->update($validated);

        return back()->with('status', "Tag \"{$tag->name}\" updated.");
    }

    public function destroy(Tag $tag): RedirectResponse
    {
        $tag->leads()->detach();
        $tag->delete();

        return back()->with('status', "Tag \"{$tag->name}\" deleted.");
    }

    /**
     * @return array{name: string, color: string}
     */
    private function validateTag(Request $request): array
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'color' => ['required', 'string', Rule::in(Tag::COLORS)],
        ]);

        $validated['name'] = LeadNormalizer::cleanText($validated['name']);

        if ($validated['name'] === '') {
            throw ValidationException::withMessages(['name' => 'Enter a tag name.']);
        }

        return $validated;
    }

    /**
     * @throws ValidationException
     */
    private function ensureUniqueName(string $name, ?int $ignoreId = null): void
    {
        $query = Tag::query()->whereRaw('LOWER(name) = ?', [mb_strtolower($name)]);

        if ($ignoreId !== null) {
            $query->whereKeyNot($ignoreId);
        }

        if ($query->exists()) {
            throw ValidationException::withMessages(['name' => 'A tag with this name already exists.']);
        }
    }
}
