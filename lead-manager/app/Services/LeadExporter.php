<?php

namespace App\Services;

use App\Models\Lead;
use App\Support\LeadNormalizer;
use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;

class LeadExporter
{
    /**
     * @var array<int, array{header: string, key: string, width: float}>
     */
    public const COLUMNS = [
        ['header' => '#', 'key' => 'index', 'width' => 5.5],
        ['header' => 'Company Name', 'key' => 'name', 'width' => 30],
        ['header' => 'Category', 'key' => 'category', 'width' => 20],
        ['header' => 'Phone', 'key' => 'phone', 'width' => 18],
        ['header' => 'Email(s)', 'key' => 'emails', 'width' => 28],
        ['header' => 'Has Website', 'key' => 'hasWebsite', 'width' => 11],
        ['header' => 'Website', 'key' => 'website', 'width' => 28],
        ['header' => 'Logo', 'key' => 'logo', 'width' => 9.5],
        ['header' => 'Description', 'key' => 'description', 'width' => 46],
        ['header' => 'Address', 'key' => 'address', 'width' => 34],
        ['header' => 'Rating', 'key' => 'rating', 'width' => 8],
        ['header' => 'Reviews', 'key' => 'reviews', 'width' => 9],
        ['header' => 'Google Maps', 'key' => 'maps', 'width' => 14],
        ['header' => 'Social Profiles', 'key' => 'socials', 'width' => 32],
        ['header' => 'Business Status', 'key' => 'businessStatus', 'width' => 18],
        ['header' => 'Latitude', 'key' => 'latitude', 'width' => 11],
        ['header' => 'Longitude', 'key' => 'longitude', 'width' => 11],
        ['header' => 'Place ID', 'key' => 'placeId', 'width' => 26],
        ['header' => 'Source', 'key' => 'source', 'width' => 18],
        ['header' => 'Searched Category', 'key' => 'searchCategory', 'width' => 19],
        ['header' => 'Searched Location', 'key' => 'searchLocation', 'width' => 22],
        ['header' => 'Collected At', 'key' => 'collectedAt', 'width' => 18],
        ['header' => 'Logo URL', 'key' => 'logoUrl', 'width' => 40],
        ['header' => 'Status', 'key' => 'status', 'width' => 14],
        ['header' => 'Contacted Via', 'key' => 'contactMethod', 'width' => 16],
        ['header' => 'WhatsApp', 'key' => 'whatsappStatus', 'width' => 15],
        ['header' => 'Tags', 'key' => 'tags', 'width' => 22],
        ['header' => 'Follow Up', 'key' => 'followUp', 'width' => 13],
        ['header' => 'Starred', 'key' => 'starred', 'width' => 9],
        ['header' => 'Notes', 'key' => 'notes', 'width' => 34],
    ];

    private const HEADER_BG = 'FF0E3B2E';

    private const ACCENT = 'FF1F8A5B';

    private const INK = 'FF102A20';

    private const MUTED = 'FF66756E';

    private const BORDER = 'FFDDE5E0';

    private const ZEBRA = 'FFF5F8F6';

    private const LINK = 'FF0B63CE';

    /**
     * @param  Collection<int, Lead>  $leads
     * @return array{filename: string, content: string}
     */
    public function export(Collection $leads, string $format = 'xlsx'): array
    {
        $leads->loadMissing(['tags', 'notes']);

        if ($format === 'csv') {
            return [
                'filename' => $this->filename('csv'),
                'content' => $this->toCsv($leads),
            ];
        }

        return [
            'filename' => $this->filename('xlsx'),
            'content' => $this->toXlsx($leads),
        ];
    }

    public function filename(string $format = 'xlsx'): string
    {
        return 'maplead-leads-'.now()->format('Ymd-Hi').'.'.$format;
    }

    /**
     * @param  Collection<int, Lead>  $leads
     */
    public function toXlsx(Collection $leads): string
    {
        $spreadsheet = $this->buildSpreadsheet($leads);
        $path = tempnam(sys_get_temp_dir(), 'maplead-xlsx-');
        if ($path === false) {
            throw new \RuntimeException('Unable to create a temporary file for the Excel export.');
        }

        try {
            (new XlsxWriter($spreadsheet))->save($path);
            $content = (string) file_get_contents($path);
        } finally {
            if (is_file($path)) {
                @unlink($path);
            }
            $spreadsheet->disconnectWorksheets();
        }

        return $content;
    }

    /**
     * @param  Collection<int, Lead>  $leads
     */
    public function toCsv(Collection $leads): string
    {
        $columns = self::COLUMNS;
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            throw new \RuntimeException('Unable to open a temporary stream for the CSV export.');
        }

        fwrite($handle, "\xEF\xBB\xBF");
        fputcsv($handle, array_column($columns, 'header'), ',', '"', '');

        foreach ($leads->values() as $index => $lead) {
            $record = $this->record($lead, $index);
            $row = [];

            foreach ($columns as $column) {
                $value = $record[$column['key']] ?? '';
                if ($column['key'] === 'collectedAt') {
                    $value = $lead->collected_at?->format('Y-m-d H:i:s') ?? '';
                }
                if (in_array($column['key'], ['emails', 'socials', 'notes'], true)) {
                    $value = str_replace(["\r\n", "\r", "\n"], '; ', (string) $value);
                }
                $row[] = $value;
            }

            fputcsv($handle, $row, ',', '"', '');
        }

        rewind($handle);
        $content = (string) stream_get_contents($handle);
        fclose($handle);

        return $content;
    }

    /**
     * @param  Collection<int, Lead>  $leads
     */
    private function buildSpreadsheet(Collection $leads): Spreadsheet
    {
        $spreadsheet = new Spreadsheet;
        $spreadsheet->getProperties()
            ->setCreator('MapLead Manager')
            ->setLastModifiedBy('MapLead Manager')
            ->setTitle('Google Maps leads')
            ->setSubject('Local business leads managed in MapLead Manager');

        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Leads');
        $sheet->freezePane('C2');

        foreach (self::COLUMNS as $index => $column) {
            $sheet->getColumnDimension(Coordinate::stringFromColumnIndex($index + 1))->setWidth($column['width']);
            $sheet->setCellValue(Coordinate::stringFromColumnIndex($index + 1).'1', $column['header']);
        }

        $lastColumn = Coordinate::stringFromColumnIndex(count(self::COLUMNS));
        $sheet->getRowDimension(1)->setRowHeight(30);
        $sheet->getStyle("A1:{$lastColumn}1")->applyFromArray([
            'font' => ['bold' => true, 'size' => 10.5, 'color' => ['argb' => 'FFFFFFFF']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => self::HEADER_BG]],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER, 'horizontal' => Alignment::HORIZONTAL_CENTER, 'wrapText' => true],
            'borders' => [
                'allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => self::BORDER]],
                'bottom' => ['borderStyle' => Border::BORDER_MEDIUM, 'color' => ['argb' => self::ACCENT]],
            ],
        ]);

        foreach ($leads->values() as $index => $lead) {
            $rowNumber = $index + 2;
            $record = $this->record($lead, $index);

            foreach (self::COLUMNS as $columnIndex => $column) {
                $coordinate = Coordinate::stringFromColumnIndex($columnIndex + 1).$rowNumber;
                $key = $column['key'];

                if ($key === 'collectedAt' && $lead->collected_at !== null) {
                    $sheet->setCellValue($coordinate, ExcelDate::PHPToExcel($lead->collected_at));
                } elseif ($key === 'rating' && $lead->rating !== null) {
                    $sheet->setCellValue($coordinate, (float) $lead->rating);
                } elseif ($key === 'reviews' && $lead->reviews !== null) {
                    $sheet->setCellValue($coordinate, $lead->reviews);
                } elseif (in_array($key, ['latitude', 'longitude'], true) && $lead->getAttribute($key) !== null) {
                    $sheet->setCellValue($coordinate, (float) $lead->getAttribute($key));
                } elseif ($key === 'name' && $record['maps'] !== '') {
                    $this->writeHyperlink($sheet, $coordinate, $record['name'], $record['maps']);
                    $sheet->getStyle($coordinate)->getFont()->setBold(true);
                } elseif ($key === 'website') {
                    if ($record['website'] !== '') {
                        $this->writeHyperlink($sheet, $coordinate, LeadNormalizer::displayDomain($record['website']), $record['website']);
                    } else {
                        $sheet->setCellValue($coordinate, '');
                    }
                } elseif ($key === 'emails') {
                    $emails = $lead->emails ?? [];
                    if (count($emails) === 1) {
                        $this->writeHyperlink($sheet, $coordinate, $emails[0], 'mailto:'.$emails[0]);
                    } elseif (count($emails) > 1) {
                        $sheet->setCellValueExplicit($coordinate, implode("\n", $emails), DataType::TYPE_STRING);
                    }
                } elseif ($key === 'maps') {
                    if ($record['maps'] !== '') {
                        $this->writeHyperlink($sheet, $coordinate, 'Open in Maps', $record['maps']);
                    }
                } elseif ($key === 'logoUrl') {
                    if ($record['logoUrl'] !== '') {
                        $this->writeHyperlink($sheet, $coordinate, $record['logoUrl'], $record['logoUrl']);
                    }
                } else {
                    $sheet->setCellValueExplicit($coordinate, $record[$key] ?? '', DataType::TYPE_STRING);
                }
            }

            $this->styleRow($sheet, $rowNumber, $lead, $record);
        }

        $lastRow = max(1, $leads->count() + 1);
        $sheet->setAutoFilter("A1:{$lastColumn}{$lastRow}");

        return $spreadsheet;
    }

    /**
     * @return array<string, mixed>
     */
    private function record(Lead $lead, int $index): array
    {
        $website = LeadNormalizer::normalizeWebsiteUrl((string) ($lead->website ?? ''));
        $maps = LeadNormalizer::isHttpUrl($lead->google_maps_url) ? $lead->google_maps_url : '';

        return [
            'index' => $index + 1,
            'name' => LeadNormalizer::cleanText($lead->name),
            'category' => (string) ($lead->category ?? ''),
            'phone' => (string) ($lead->phone ?? ''),
            'emails' => implode("\n", $lead->emails ?? []),
            'hasWebsite' => $website !== '' ? 'Yes' : 'No',
            'website' => $website,
            'logo' => '',
            'description' => (string) ($lead->description ?? ''),
            'address' => (string) ($lead->address ?? ''),
            'rating' => $lead->rating,
            'reviews' => $lead->reviews,
            'maps' => $maps,
            'socials' => LeadNormalizer::socialLines($lead->socials),
            'businessStatus' => (string) ($lead->business_status ?? ''),
            'latitude' => $lead->latitude,
            'longitude' => $lead->longitude,
            'placeId' => (string) ($lead->place_id ?? ''),
            'source' => (string) ($lead->source ?? ''),
            'searchCategory' => (string) ($lead->search_category ?? ''),
            'searchLocation' => (string) ($lead->search_location ?? ''),
            'collectedAt' => $lead->collected_at,
            'logoUrl' => LeadNormalizer::isHttpUrl($lead->logo_url) ? $lead->logo_url : '',
            'status' => $lead->status->label(),
            'contactMethod' => $lead->contact_method?->label() ?? '',
            'whatsappStatus' => $lead->whatsapp_status?->label() ?? '',
            'tags' => $lead->tags->pluck('name')->implode(', '),
            'followUp' => $lead->follow_up_at?->format('Y-m-d') ?? '',
            'starred' => $lead->is_starred ? 'Yes' : 'No',
            'notes' => $lead->notes->pluck('body')->implode("\n"),
        ];
    }

    private function writeHyperlink(Worksheet $sheet, string $coordinate, string $text, string $url): void
    {
        $sheet->setCellValueExplicit($coordinate, $text, DataType::TYPE_STRING);
        $sheet->getCell($coordinate)->getHyperlink()->setUrl($url);
        $sheet->getStyle($coordinate)->getFont()->applyFromArray([
            'color' => ['argb' => self::LINK],
            'underline' => 'single',
        ]);
    }

    /**
     * @param  array<string, mixed>  $record
     */
    private function styleRow(Worksheet $sheet, int $rowNumber, Lead $lead, array $record): void
    {
        $lastColumn = Coordinate::stringFromColumnIndex(count(self::COLUMNS));
        $contentLines = max(
            1,
            (int) ceil(mb_strlen((string) $record['description']) / 62),
            (int) ceil(mb_strlen((string) $record['address']) / 48),
            count(explode("\n", (string) $record['socials'])),
            count(explode("\n", (string) $record['emails'])),
            (int) ceil(mb_strlen((string) $record['notes']) / 50),
        );
        $sheet->getRowDimension($rowNumber)->setRowHeight(min(126, max(28, $contentLines * 14 + 10)));

        $sheet->getStyle("A{$rowNumber}:{$lastColumn}{$rowNumber}")->applyFromArray([
            'font' => ['size' => 10, 'color' => ['argb' => self::INK]],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => self::BORDER]]],
        ]);

        if ($rowNumber % 2 === 1) {
            $sheet->getStyle("A{$rowNumber}:{$lastColumn}{$rowNumber}")->getFill()->applyFromArray([
                'fillType' => Fill::FILL_SOLID,
                'startColor' => ['argb' => self::ZEBRA],
            ]);
        }

        $sheet->getStyle("F{$rowNumber}")->getFont()->applyFromArray([
            'bold' => true,
            'color' => ['argb' => $record['hasWebsite'] === 'Yes' ? 'FF067647' : 'FFB42318'],
        ]);
        $sheet->getStyle("R{$rowNumber}")->getFont()->applyFromArray(['size' => 9, 'color' => ['argb' => self::MUTED]]);

        if ($lead->rating !== null) {
            $sheet->getStyle("K{$rowNumber}")->getNumberFormat()->setFormatCode('0.0');
            $sheet->getStyle("K{$rowNumber}")->getFont()->setBold(true);
        }
        if ($lead->reviews !== null) {
            $sheet->getStyle("L{$rowNumber}")->getNumberFormat()->setFormatCode('#,##0');
        }
        if ($lead->latitude !== null) {
            $sheet->getStyle("P{$rowNumber}")->getNumberFormat()->setFormatCode('0.000000');
        }
        if ($lead->longitude !== null) {
            $sheet->getStyle("Q{$rowNumber}")->getNumberFormat()->setFormatCode('0.000000');
        }
        if ($lead->collected_at !== null) {
            $sheet->getStyle("V{$rowNumber}")->getNumberFormat()->setFormatCode('yyyy-mm-dd hh:mm');
        }
    }
}
