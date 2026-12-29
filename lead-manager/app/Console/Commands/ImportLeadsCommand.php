<?php

namespace App\Console\Commands;

use App\Exceptions\LeadImportException;
use App\Services\LeadImportService;
use Illuminate\Console\Command;

class ImportLeadsCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'leads:import
                            {file : Path to a MapLead .xlsx or .csv export}
                            {--overwrite : Overwrite existing lead fields with non-empty values from the file}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Import leads from a MapLead Excel (.xlsx) or CSV export';

    public function handle(LeadImportService $importService): int
    {
        $path = (string) $this->argument('file');
        if (! is_file($path)) {
            $this->error("File not found: {$path}");

            return self::FAILURE;
        }

        try {
            $import = $importService->import($path, basename($path), (bool) $this->option('overwrite'));
        } catch (LeadImportException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        $this->info(sprintf(
            'Imported %s: %d added, %d updated, %d unchanged, %d failed.',
            $import->original_filename,
            $import->imported_count,
            $import->updated_count,
            $import->skipped_count,
            $import->failed_count,
        ));

        foreach ($import->row_errors ?? [] as $error) {
            $this->warn($error);
        }

        return self::SUCCESS;
    }
}
