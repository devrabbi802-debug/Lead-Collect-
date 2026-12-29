<?php

use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ExtensionController;
use App\Http\Controllers\ImportController;
use App\Http\Controllers\LeadController;
use App\Http\Controllers\TagController;
use Illuminate\Support\Facades\Route;

Route::middleware('guest')->group(function (): void {
    Route::get('/login', [LoginController::class, 'showLoginForm'])->name('login');
    Route::post('/login', [LoginController::class, 'store'])->name('login.store');
});

Route::middleware('auth')->group(function (): void {
    Route::post('/logout', [LoginController::class, 'destroy'])->name('logout');

    Route::get('/', DashboardController::class)->name('dashboard');

    Route::get('/leads/export', [LeadController::class, 'export'])->name('leads.export');
    Route::get('/leads/create', [LeadController::class, 'create'])->name('leads.create');
    Route::post('/leads', [LeadController::class, 'store'])->name('leads.store');
    Route::post('/leads/bulk', [LeadController::class, 'bulk'])->name('leads.bulk');
    Route::post('/leads/whatsapp-check', [LeadController::class, 'checkWhatsApp'])->name('leads.whatsapp-check');
    Route::get('/leads', [LeadController::class, 'index'])->name('leads.index');
    Route::get('/leads/{lead}', [LeadController::class, 'show'])->name('leads.show');
    Route::get('/leads/{lead}/edit', [LeadController::class, 'edit'])->name('leads.edit');
    Route::put('/leads/{lead}', [LeadController::class, 'update'])->name('leads.update');
    Route::delete('/leads/{lead}', [LeadController::class, 'destroy'])->name('leads.destroy');
    Route::patch('/leads/{lead}/status', [LeadController::class, 'updateStatus'])->name('leads.status');
    Route::patch('/leads/{lead}/contact-method', [LeadController::class, 'updateContactMethod'])->name('leads.contact-method');
    Route::patch('/leads/{lead}/whatsapp-status', [LeadController::class, 'updateWhatsAppStatus'])->name('leads.whatsapp-status');
    Route::patch('/leads/{lead}/star', [LeadController::class, 'toggleStar'])->name('leads.star');
    Route::patch('/leads/{lead}/follow-up', [LeadController::class, 'updateFollowUp'])->name('leads.follow-up');
    Route::post('/leads/{lead}/notes', [LeadController::class, 'storeNote'])->name('leads.notes.store');
    Route::delete('/leads/{lead}/notes/{note}', [LeadController::class, 'destroyNote'])->name('leads.notes.destroy');
    Route::post('/leads/{lead}/tags', [LeadController::class, 'attachTag'])->name('leads.tags.attach');
    Route::delete('/leads/{lead}/tags/{tag}', [LeadController::class, 'detachTag'])->name('leads.tags.detach');

    Route::get('/imports', [ImportController::class, 'index'])->name('imports.index');
    Route::post('/imports', [ImportController::class, 'store'])->name('imports.store');
    Route::get('/imports/sample/{format}', [ImportController::class, 'sample'])
        ->whereIn('format', ['xlsx', 'csv'])
        ->name('imports.sample');

    Route::resource('tags', TagController::class)->except(['show', 'create', 'edit']);

    Route::get('/extension', ExtensionController::class)->name('extension.index');
});
