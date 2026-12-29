<?php

namespace App\Services;

use App\Enums\LeadStatus;
use App\Exceptions\LeadImportException;
use App\Models\Import;
use App\Models\Lead;
use App\Support\LeadNormalizer;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\Cell\Cell;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Reader\Csv;
use PhpOffice\PhpSpreadsheet\Reader\Xlsx;
use PhpOffice\PhpSpreadsheet\RichText\RichText;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use Throwable;

class LeadImportService
{
    /**
     * MapLead export headers (plus friendly aliases) mapped to internal fields.
     *
     * @var array<string, string>
     */
    private const HEADER_ALIASES = [
        'company name' => 'name',
        'company' => 'name',
        'business name' => 'name',
        'name' => 'name',
        'category' => 'category',
        'phone' => 'phone',
        'phone number' => 'phone',
        'email(s)' => 'emails',
        'email (s)' => 'emails',
        'emails' => 'emails',
        'email' => 'emails',
        'e-mail(s)' => 'emails',
        'website' => 'website',
        'description' => 'description',
        'address' => 'address',
        'rating' => 'rating',
        'reviews' => 'reviews',
        'review count' => 'reviews',
        'google maps' => 'google_maps_url',
        'google maps url' => 'google_maps_url',
        'google maps link' => 'google_maps_url',
        'maps url' => 'google_maps_url',
        'social profiles' => 'socials',
        'socials' => 'socials',
        'social links' => 'socials',
        'business status' => 'business_status',
        'latitude' => 'latitude',
        'lat' => 'latitude',
        'longitude' => 'longitude',
        'lng' => 'longitude',
        'lon' => 'longitude',
        'place id' => 'place_id',
        'placeid' => 'place_id',
        'source' => 'source',
        'searched category' => 'search_category',
        'searched location' => 'search_location',
        'collected at' => 'collected_at',
        'logo url' => 'logo_url',
    ];

    /**
     * Text columns that are merged into (or overwritten on) existing leads.
     *
     * @var array<int, string>
     */
    private const TEXT_FIELDS = [
        'place_id',
        'category',
        'phone',
        'website',
        'logo_url',
        'description',
        'address',
        'google_maps_url',
        'business_status',
        'source',
        'search_category',
        'search_location',
    ];

    /**
     * Numeric / date columns handled separately because 0 is a valid value.
     *
     * @var array<int, string>
     */
    private const SCALAR_FIELDS = ['rating', 'reviews', 'latitude', 'longitude', 'collected_at'];

    /**
     * Parse and store a MapLead Excel/CSV export.
     */
    public function import(string $path, string $originalFilename, bool $overwriteExisting = false, ?int $userId = null): Import
    {
        $format = strtolower(pathinfo($originalFilename, PATHINFO_EXTENSION));
        $format = $format === 'txt' ? 'csv' : $format;

        try {
            if (! in_array($format, ['xlsx', 'csv'], true)) {
                throw new LeadImportException('Unsupported file type. Upload an .xlsx or .csv export from MapLead.');
            }

            $parsed = $this->parseFile($path, $format);
        } catch (LeadImportException $exception) {
            Import::query()->create([
                'user_id' => $userId,
                'original_filename' => $originalFilename,
                'format' => $format !== '' ? $format : 'unknown',
                'status' => 'failed',
                'error_message' => $exception->getMessage(),
            ]);

            throw $exception;
        }

        return DB::transaction(function () use ($parsed, $originalFilename, $format, $overwriteExisting, $userId): Import {
            $import = Import::query()->create([
                'user_id' => $userId,
                'original_filename' => $originalFilename,
                'format' => $format,
                'status' => 'completed',
                'total_rows' => count($parsed['rows']) + count($parsed['failed']),
                'failed_count' => count($parsed['failed']),
                'row_errors' => $parsed['failed'] !== [] ? array_values($parsed['failed']) : null,
            ]);

            $imported = 0;
            $updated = 0;
            $unchanged = 0;

            foreach ($parsed['rows'] as $data) {
                $existing = $this->findExisting($data);

                if ($existing === null) {
                    $this->createLead($data, $import->id);
                    $imported++;

                    continue;
                }

                if ($this->mergeIntoExisting($existing, $data, $overwriteExisting, $import->id)) {
                    $updated++;
                } else {
                    $unchanged++;
                }
            }

            $import->update([
                'imported_count' => $imported,
                'updated_count' => $updated,
                'skipped_count' => $unchanged,
            ]);

            return $import->refresh();
        });
    }

    /**
     * Read the file into normalized lead payloads.
     *
     * @return array{rows: array<int, array<string, mixed>>, failed: array<int, string>}
     */
    public function parseFile(string $path, string $format): array
    {
        $spreadsheet = $this->loadSpreadsheet($path, $format);

        try {
            $sheet = $this->pickSheet($spreadsheet, $format);
            [$headerRow, $columnMap] = $this->locateHeader($sheet);
            $highestRow = $sheet->getHighestDataRow();

            $rows = [];
            $failed = [];

            for ($rowNumber = $headerRow + 1; $rowNumber <= $highestRow; $rowNumber++) {
                $raw = [];
                $links = [];

                foreach ($columnMap as $columnIndex => $field) {
                    $cell = $sheet->getCell(Coordinate::stringFromColumnIndex($columnIndex).$rowNumber);
                    $raw[$field] = $this->cellValue($cell);
                    $links[$field] = $this->cellHyperlink($cell);
                }

                if ($this->rowIsBlank($raw)) {
                    continue;
                }

                $result = $this->normalizeRow($raw, $links);
                if (isset($result['error'])) {
                    $failed[] = "Row {$rowNumber}: {$result['error']}";

                    continue;
                }

                $rows[] = $result;
            }

            return ['rows' => $rows, 'failed' => $failed];
        } finally {
            $spreadsheet->disconnectWorksheets();
        }
    }

    private function loadSpreadsheet(string $path, string $format): Spreadsheet
    {
        try {
            if ($format === 'xlsx') {
                $reader = new Xlsx;
                $reader->setReadDataOnly(false);

                return $reader->load($path);
            }

            if ($format === 'csv') {
                $reader = new Csv;
                $reader->setInputEncoding(Csv::guessEncoding($path));
                $reader->setSheetIndex(0);

                return $reader->load($path);
            }
        } catch (Throwable $exception) {
            throw new LeadImportException(
                'Could not read the file. Make sure it is a valid Excel (.xlsx) or CSV export from MapLead.',
                $exception,
            );
        }

        throw new LeadImportException('Unsupported file type. Upload an .xlsx or .csv export from MapLead.');
    }

    private function pickSheet(Spreadsheet $spreadsheet, string $format): Worksheet
    {
        if ($format === 'xlsx') {
            foreach ($spreadsheet->getAllSheets() as $sheet) {
                if (strtolower(trim($sheet->getTitle())) === 'leads') {
                    return $sheet;
                }
            }
        }

        $sheet = $spreadsheet->getActiveSheet();
        if ($sheet->getHighestDataRow() === 1 && $this->rowIsBlank([$this->cellValue($sheet->getCell('A1'))])) {
            throw new LeadImportException('The uploaded file is empty.');
        }

        return $sheet;
    }

    /**
     * Find the header row and map spreadsheet column indexes to internal fields.
     *
     * @return array{0: int, 1: array<int, string>}
     */
    private function locateHeader(Worksheet $sheet): array
    {
        $highestRow = min(10, $sheet->getHighestDataRow());
        $highestColumnIndex = Coordinate::columnIndexFromString($sheet->getHighestDataColumn());

        for ($row = 1; $row <= $highestRow; $row++) {
            $map = [];

            for ($columnIndex = 1; $columnIndex <= $highestColumnIndex; $columnIndex++) {
                $text = $this->cellText($sheet->getCell(Coordinate::stringFromColumnIndex($columnIndex).$row));
                $header = $this->normalizeHeader($text);

                if ($header !== '' && isset(self::HEADER_ALIASES[$header])) {
                    $field = self::HEADER_ALIASES[$header];
                    if (! in_array($field, $map, true)) {
                        $map[$columnIndex] = $field;
                    }
                }
            }

            if (in_array('name', $map, true)) {
                return [$row, $map];
            }
        }

        throw new LeadImportException(
            'No MapLead header row found. The file must contain a "Company Name" column, like the Excel/CSV exported by the MapLead extension.',
        );
    }

    private function normalizeHeader(string $header): string
    {
        $header = str_replace("\u{FEFF}", '', $header);
        $header = mb_strtolower(trim($header));
        $header = (string) preg_replace('/\s+/u', ' ', $header);

        return $header;
    }

    /**
     * @param  array<string, mixed>  $raw
     */
    private function rowIsBlank(array $raw): bool
    {
        foreach ($raw as $value) {
            if ($value instanceof RichText) {
                $value = $value->getPlainText();
            }
            if ($value !== null && trim((string) $value) !== '') {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  array<string, mixed>  $raw
     * @param  array<string, string>  $links
     * @return array<string, mixed>
     */
    private function normalizeRow(array $raw, array $links): array
    {
        $name = LeadNormalizer::cleanText($this->scalarText($raw['name'] ?? ''));
        if ($name === '') {
            return ['error' => 'missing Company Name'];
        }

        $placeId = $this->nullableText($raw['place_id'] ?? null);
        $phone = $this->phoneText($raw['phone'] ?? null);
        $website = $this->websiteValue($raw['website'] ?? null, $links['website'] ?? '');
        $googleMapsUrl = $this->mapsValue($raw['google_maps_url'] ?? null, $links['google_maps_url'] ?? '', $links['name'] ?? '', $placeId);

        $rating = LeadNormalizer::toNumber($raw['rating'] ?? null);
        if ($rating !== null && ($rating < 0 || $rating > 5)) {
            $rating = null;
        }

        $reviews = LeadNormalizer::toInt($raw['reviews'] ?? null);
        if ($reviews !== null && $reviews < 0) {
            $reviews = null;
        }

        $latitude = LeadNormalizer::toNumber($raw['latitude'] ?? null);
        if ($latitude !== null && ($latitude < -90 || $latitude > 90)) {
            $latitude = null;
        }

        $longitude = LeadNormalizer::toNumber($raw['longitude'] ?? null);
        if ($longitude !== null && ($longitude < -180 || $longitude > 180)) {
            $longitude = null;
        }

        return [
            'name' => $name,
            'category' => $this->nullableText($raw['category'] ?? null),
            'phone' => $phone,
            'emails' => $this->emailsValue($raw['emails'] ?? null, $links['emails'] ?? ''),
            'website' => $website,
            'logo_url' => $this->logoValue($raw['logo_url'] ?? null, $links['logo_url'] ?? ''),
            'description' => $this->nullableText($raw['description'] ?? null),
            'address' => $this->nullableText($raw['address'] ?? null),
            'rating' => $rating !== null ? round($rating, 1) : null,
            'reviews' => $reviews,
            'google_maps_url' => $googleMapsUrl,
            'socials' => $this->socialsValue($raw['socials'] ?? null),
            'business_status' => $this->nullableText($raw['business_status'] ?? null),
            'latitude' => $latitude,
            'longitude' => $longitude,
            'place_id' => $placeId,
            'source' => $this->nullableText($raw['source'] ?? null),
            'search_category' => $this->nullableText($raw['search_category'] ?? null),
            'search_location' => $this->nullableText($raw['search_location'] ?? null),
            'collected_at' => $this->dateValue($raw['collected_at'] ?? null),
        ];
    }

    private function cellValue(Cell $cell): mixed
    {
        if ($cell->getDataType() === DataType::TYPE_FORMULA) {
            try {
                return $cell->getCalculatedValue();
            } catch (Throwable) {
                return $cell->getValue();
            }
        }

        return $cell->getValue();
    }

    private function cellHyperlink(Cell $cell): string
    {
        if (! $cell->hasHyperlink()) {
            return '';
        }

        $url = trim($cell->getHyperlink()->getUrl());

        return str_starts_with($url, '#') ? '' : $url;
    }

    private function cellText(Cell $cell): string
    {
        $value = $this->cellValue($cell);

        if ($value instanceof RichText) {
            return trim($value->getPlainText());
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        if ($value === null) {
            return '';
        }

        return trim((string) $value);
    }

    private function scalarText(mixed $value): string
    {
        if ($value instanceof RichText) {
            return trim($value->getPlainText());
        }

        if ($value === null || is_array($value)) {
            return '';
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        return trim((string) $value);
    }

    private function nullableText(mixed $value): ?string
    {
        $text = LeadNormalizer::cleanText($this->scalarText($value));

        return $text !== '' ? $text : null;
    }

    private function phoneText(mixed $value): ?string
    {
        if (is_float($value)) {
            $value = number_format($value, 0, '.', '');
        } elseif (is_int($value)) {
            $value = (string) $value;
        }

        return $this->nullableText($value);
    }

    private function websiteValue(mixed $raw, string $link): ?string
    {
        $link = trim($link);
        if (LeadNormalizer::isHttpUrl($link)) {
            return LeadNormalizer::normalizeWebsiteUrl($link) ?: null;
        }

        $value = $this->scalarText($raw);
        if ($value === '' || in_array(strtolower($value), ['no', 'n/a', '-'], true)) {
            return null;
        }

        $normalized = LeadNormalizer::normalizeWebsiteUrl($value);

        return $normalized !== '' ? $normalized : null;
    }

    private function mapsValue(mixed $raw, string $link, string $nameLink, ?string $placeId): ?string
    {
        $candidates = [$link, $nameLink, $this->scalarText($raw)];

        foreach ($candidates as $candidate) {
            $candidate = trim($candidate);
            if ($candidate !== '' && LeadNormalizer::isHttpUrl($candidate)) {
                return $candidate;
            }
        }

        $fallback = LeadNormalizer::buildMapsLink($placeId);

        return $fallback !== '' ? $fallback : null;
    }

    private function logoValue(mixed $raw, string $link): ?string
    {
        $link = trim($link);
        if (LeadNormalizer::isHttpUrl($link)) {
            return $link;
        }

        $value = trim($this->scalarText($raw));

        return LeadNormalizer::isHttpUrl($value) ? $value : null;
    }

    /**
     * @return array<int, string>
     */
    private function emailsValue(mixed $raw, string $link): array
    {
        $emails = [];

        $link = trim($link);
        if (stripos($link, 'mailto:') === 0) {
            $address = rawurldecode(substr($link, 7));
            $address = explode('?', $address)[0];
            $emails = array_merge($emails, LeadNormalizer::normalizeEmails([$address]));
        }

        $text = $this->scalarText($raw);
        if ($text !== '') {
            preg_match_all('/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i', $text, $matches);
            $emails = array_merge($emails, LeadNormalizer::normalizeEmails($matches[0]));
        }

        return array_values(array_unique($emails));
    }

    /**
     * @return array<string, string>
     */
    private function socialsValue(mixed $raw): array
    {
        $text = $this->scalarText($raw);
        if ($text === '') {
            return [];
        }

        $labelMap = [
            'facebook' => 'facebook',
            'fb' => 'facebook',
            'instagram' => 'instagram',
            'ig' => 'instagram',
            'linkedin' => 'linkedin',
            'x / twitter' => 'twitter',
            'x/twitter' => 'twitter',
            'twitter' => 'twitter',
            'x' => 'twitter',
            'youtube' => 'youtube',
            'tiktok' => 'tiktok',
        ];

        $socials = [];
        $parts = preg_split('/\r\n|\r|\n|;\s+/', $text) ?: [];

        foreach ($parts as $part) {
            $part = trim($part);
            if ($part === '') {
                continue;
            }

            $label = null;
            $url = null;

            if (preg_match('/^([A-Za-z0-9 \/&._-]+?)\s*:\s*(https?:\/\/\S+)$/i', $part, $matches)) {
                $label = strtolower(trim($matches[1]));
                $url = rtrim(trim($matches[2]), '.,;');
            } elseif (LeadNormalizer::isHttpUrl($part)) {
                $url = $part;
            } else {
                continue;
            }

            if (! LeadNormalizer::isHttpUrl($url)) {
                continue;
            }

            $key = $label !== null ? ($labelMap[$label] ?? null) : null;
            if ($key === null) {
                $host = strtolower((string) parse_url($url, PHP_URL_HOST));
                $key = match (true) {
                    str_contains($host, 'facebook.com') => 'facebook',
                    str_contains($host, 'instagram.com') => 'instagram',
                    str_contains($host, 'linkedin.com') => 'linkedin',
                    str_contains($host, 'twitter.com'), str_contains($host, 'x.com') => 'twitter',
                    str_contains($host, 'youtube.com'), str_contains($host, 'youtu.be') => 'youtube',
                    str_contains($host, 'tiktok.com') => 'tiktok',
                    default => null,
                };
            }

            if ($key !== null && ! isset($socials[$key])) {
                $socials[$key] = $url;
            }
        }

        return $socials;
    }

    private function dateValue(mixed $value): ?string
    {
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d H:i:s');
        }

        $value = $this->scalarText($value);
        if ($value === '') {
            return null;
        }

        if (is_numeric($value) && (float) $value > 1 && (float) $value < 2958466) {
            try {
                return Carbon::instance(ExcelDate::excelToDateTimeObject((float) $value))
                    ->roundSecond()
                    ->format('Y-m-d H:i:s');
            } catch (Throwable) {
                return null;
            }
        }

        try {
            return Carbon::parse($value)->format('Y-m-d H:i:s');
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * Match by Place ID first, then by the lead's loose name/phone/address rules.
     *
     * @param  array<string, mixed>  $data
     */
    private function findExisting(array $data): ?Lead
    {
        return Lead::findDuplicate($data);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function createLead(array $data, int $importId): Lead
    {
        $lead = new Lead;
        $lead->fill([
            'import_id' => $importId,
            'name' => $data['name'],
            'category' => $data['category'],
            'phone' => $data['phone'],
            'emails' => $data['emails'],
            'website' => $data['website'],
            'logo_url' => $data['logo_url'],
            'description' => $data['description'],
            'address' => $data['address'],
            'rating' => $data['rating'],
            'reviews' => $data['reviews'],
            'google_maps_url' => $data['google_maps_url'],
            'socials' => $data['socials'],
            'business_status' => $data['business_status'],
            'latitude' => $data['latitude'],
            'longitude' => $data['longitude'],
            'place_id' => $data['place_id'],
            'source' => $data['source'],
            'search_category' => $data['search_category'],
            'search_location' => $data['search_location'],
            'collected_at' => $data['collected_at'],
            'status' => LeadStatus::New,
        ]);
        $lead->save();

        return $lead;
    }

    /**
     * Fill missing fields (or overwrite them when requested) without touching management data.
     *
     * @param  array<string, mixed>  $data
     */
    private function mergeIntoExisting(Lead $lead, array $data, bool $overwrite, int $importId): bool
    {
        $changed = false;

        $incomingName = (string) ($data['name'] ?? '');
        if ($incomingName !== '' && ($lead->name === null || $lead->name === '' || ($overwrite && $lead->name !== $incomingName))) {
            $lead->name = $incomingName;
            $changed = true;
        }

        foreach (self::TEXT_FIELDS as $field) {
            $incoming = $data[$field] ?? null;
            if ($incoming === null || $incoming === '') {
                continue;
            }

            $current = $lead->getAttribute($field);
            $isBlank = $current === null || $current === '';
            if (($overwrite || $isBlank) && $current !== $incoming) {
                $lead->setAttribute($field, $incoming);
                $changed = true;
            }
        }

        foreach (self::SCALAR_FIELDS as $field) {
            $incoming = $data[$field] ?? null;
            if ($incoming === null) {
                continue;
            }

            $current = $lead->getAttribute($field);
            if (($overwrite || $current === null) && ! $this->scalarMatches($lead, $field, $incoming)) {
                $lead->setAttribute($field, $incoming);
                $changed = true;
            }
        }

        $currentEmails = $lead->emails ?? [];
        $incomingEmails = $data['emails'] ?? [];
        if ($incomingEmails !== []) {
            if ($overwrite) {
                if ($currentEmails !== $incomingEmails) {
                    $lead->emails = $incomingEmails;
                    $changed = true;
                }
            } else {
                $merged = array_values(array_unique(array_merge($currentEmails, $incomingEmails)));
                if ($merged !== $currentEmails) {
                    $lead->emails = $merged;
                    $changed = true;
                }
            }
        }

        $currentSocials = $lead->socials ?? [];
        $incomingSocials = $data['socials'] ?? [];
        if ($incomingSocials !== []) {
            if ($overwrite) {
                if ($currentSocials !== $incomingSocials) {
                    $lead->socials = $incomingSocials;
                    $changed = true;
                }
            } else {
                $merged = $currentSocials;
                foreach ($incomingSocials as $network => $url) {
                    if (empty($merged[$network])) {
                        $merged[$network] = $url;
                    }
                }
                if ($merged !== $currentSocials) {
                    $lead->socials = $merged;
                    $changed = true;
                }
            }
        }

        if (! $changed) {
            return false;
        }

        if ($lead->import_id === null) {
            $lead->import_id = $importId;
        }

        $lead->save();

        return true;
    }

    private function scalarMatches(Lead $lead, string $field, mixed $incoming): bool
    {
        if ($field === 'collected_at') {
            return $lead->collected_at?->format('Y-m-d H:i:s') === $incoming;
        }

        $current = $lead->getAttribute($field);

        return $current !== null && (float) $current === (float) $incoming;
    }
}
