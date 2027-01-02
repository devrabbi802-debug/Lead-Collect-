<?php

use App\Http\Controllers\Api\MailController;
use App\Http\Controllers\Api\SyncLeadController;
use Illuminate\Support\Facades\Route;

Route::middleware('sync.token')->group(function (): void {
    Route::get('/ping', [SyncLeadController::class, 'ping'])->name('api.ping');
    Route::get('/leads', [SyncLeadController::class, 'leads'])->name('api.leads');
    Route::post('/mail/send', [MailController::class, 'send'])->name('api.mail.send');
});
