<?php

use App\Http\Controllers\Api\V1\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Api\V1\Auth\PasswordController;
use App\Http\Controllers\Api\V1\BondController;
use App\Http\Controllers\Api\V1\CatalogOptionController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\EmployeeController;
use App\Http\Controllers\Api\V1\Equipment\AssetImportController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentFilterOptionsController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentFuelLogController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentGeneratorDocumentController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentImageController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentImportController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentInvoiceController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentMaintenanceController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentTransferController;
use App\Http\Controllers\Api\V1\Equipment\EquipmentVehicleDocumentController;
use App\Http\Controllers\Api\V1\Equipment\MaintenanceWarningController;
use App\Http\Controllers\Api\V1\EquipmentBreakdownController;
use App\Http\Controllers\Api\V1\EquipmentTransferRequestController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\InsurancePolicyController;
use App\Http\Controllers\Api\V1\NotificationSettingsController;
use App\Http\Controllers\Api\V1\PurchaseOrderController;
use App\Http\Controllers\Api\V1\PurchaseOrderDeliveryNoteController;
use App\Http\Controllers\Api\V1\PurchaseOrderInvoiceController;
use App\Http\Controllers\Api\V1\SiteController;
use App\Http\Controllers\Api\V1\Subcontracts\SubcontractController;
use App\Http\Controllers\Api\V1\Subcontracts\SubcontractorController;
use App\Http\Controllers\Api\V1\Subcontracts\SubcontractValuationController;
use App\Http\Controllers\Api\V1\Subcontracts\SubcontractValuationDocumentController;
use App\Http\Controllers\Api\V1\Subcontracts\SubcontractVariationController;
use App\Http\Controllers\Api\V1\TemporaryAdmissionController;
use App\Http\Middleware\EnsureFeatureIsEnabled;
use App\Http\Middleware\EnsurePasswordWasChanged;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\RestrictSiteScopedAccess;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);

Route::prefix('v1/auth')->name('auth.')->group(function (): void {
    Route::post('/login', [AuthenticatedSessionController::class, 'store'])
        ->middleware('throttle:login')
        ->name('login');

    Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function (): void {
        Route::get('/user', [AuthenticatedSessionController::class, 'show'])->name('user');
        Route::put('/password', [PasswordController::class, 'update'])->name('password.update');
        Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout');
    });
});

Route::prefix('v1')->middleware(['auth:sanctum', EnsureUserIsActive::class, EnsurePasswordWasChanged::class, RestrictSiteScopedAccess::class])->group(function (): void {
    Route::post('purchase-orders/{purchaseOrder}/delivery-notes', [PurchaseOrderDeliveryNoteController::class, 'store']);
    Route::get('purchase-orders/{purchaseOrder}/delivery-notes/{deliveryNote}/file', [PurchaseOrderDeliveryNoteController::class, 'show'])
        ->name('purchase-orders.delivery-notes.show');
    Route::delete('purchase-orders/{purchaseOrder}/delivery-notes/{deliveryNote}', [PurchaseOrderDeliveryNoteController::class, 'destroy']);
    Route::post('purchase-orders/{purchaseOrder}/invoices', [PurchaseOrderInvoiceController::class, 'store']);
    Route::get('purchase-orders/{purchaseOrder}/invoices/{invoice}/file', [PurchaseOrderInvoiceController::class, 'show'])
        ->name('purchase-orders.invoices.show');
    Route::delete('purchase-orders/{purchaseOrder}/invoices/{invoice}', [PurchaseOrderInvoiceController::class, 'destroy']);

    Route::middleware(EnsureFeatureIsEnabled::class.':subcontracts')->group(function (): void {
        Route::apiResource('subcontractors', SubcontractorController::class)->only(['index', 'store', 'update']);
        Route::get('projects/{project}/next-subcontract-item-code', [SubcontractController::class, 'nextItemCode']);
        Route::get('projects/{project}/subcontract-materials', [SubcontractController::class, 'siteMaterials']);
        Route::apiResource('subcontracts', SubcontractController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
        Route::post('subcontracts/{subcontract}/variations', [SubcontractVariationController::class, 'store']);
        Route::post('subcontracts/{subcontract}/valuations', [SubcontractValuationController::class, 'store']);
        Route::get('subcontracts/{subcontract}/valuation-sheet', [SubcontractController::class, 'valuationSheet']);
        Route::post('subcontracts/{subcontract}/opening', [SubcontractValuationController::class, 'storeOpening']);
        Route::get('subcontract-valuations/{valuation}', [SubcontractValuationController::class, 'show']);
        Route::get('subcontract-valuations/{valuation}/pdf', [SubcontractValuationController::class, 'pdf'])
            ->name('subcontract-valuations.pdf');
        Route::put('subcontract-valuations/{valuation}', [SubcontractValuationController::class, 'update']);
        Route::delete('subcontract-valuations/{valuation}', [SubcontractValuationController::class, 'destroy']);
        Route::post('subcontract-valuations/{valuation}/submit', [SubcontractValuationController::class, 'submit']);
        Route::post('subcontract-valuations/{valuation}/return-to-draft', [SubcontractValuationController::class, 'returnToDraft']);
        Route::post('subcontract-valuations/{valuation}/approve', [SubcontractValuationController::class, 'approve']);
        Route::post('subcontract-valuations/{valuation}/payments', [SubcontractValuationController::class, 'storePayment']);
        Route::delete('subcontract-valuations/{valuation}/payments/{payment}', [SubcontractValuationController::class, 'destroyPayment']);
        Route::post('subcontract-valuations/{valuation}/invoice', [SubcontractValuationController::class, 'invoice']);
        Route::post('subcontract-valuations/{valuation}/documents', [SubcontractValuationDocumentController::class, 'store']);
        Route::get('subcontract-valuations/{valuation}/documents/{document}/file', [SubcontractValuationDocumentController::class, 'show'])
            ->name('subcontract-valuations.documents.show');
        Route::delete('subcontract-valuations/{valuation}/documents/{document}', [SubcontractValuationDocumentController::class, 'destroy']);
    });

    Route::get('purchase-orders/{purchaseOrder}/pdf', [PurchaseOrderController::class, 'pdf'])
        ->name('purchase-orders.pdf');
    Route::apiResource('purchase-orders', PurchaseOrderController::class);
    Route::get('dashboard', DashboardController::class)->name('dashboard');
    Route::apiResource('catalog-options', CatalogOptionController::class)->only(['index', 'store', 'update', 'destroy']);
    Route::get('notification-settings', [NotificationSettingsController::class, 'show']);
    Route::put('notification-settings', [NotificationSettingsController::class, 'update']);
    Route::get('equipment-filter-options', EquipmentFilterOptionsController::class)
        ->name('equipment.filter-options');
    Route::post('equipment-imports', [EquipmentImportController::class, 'store'])
        ->name('equipment.imports.store');
    Route::post('asset-imports', [AssetImportController::class, 'store'])
        ->name('assets.imports.store');
    Route::apiResource('equipment', EquipmentController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
    Route::post('equipment/{equipment}/transfer', EquipmentTransferController::class)
        ->name('equipment.transfer');
    Route::delete('equipment/{equipment}/transfers/{change}', [EquipmentTransferController::class, 'destroy'])
        ->name('equipment.transfers.destroy');
    Route::get('maintenance-warnings', MaintenanceWarningController::class)
        ->name('maintenance-warnings.index');
    Route::post('equipment/{equipment}/images', [EquipmentImageController::class, 'store']);
    Route::get('equipment/{equipment}/images/{image}/file', [EquipmentImageController::class, 'show'])->name('equipment.images.show');
    Route::delete('equipment/{equipment}/images/{image}', [EquipmentImageController::class, 'destroy']);
    Route::post('equipment/{equipment}/invoices', [EquipmentInvoiceController::class, 'store']);
    Route::get('equipment/{equipment}/invoices/{invoice}/file', [EquipmentInvoiceController::class, 'show'])->name('equipment.invoices.show');
    Route::delete('equipment/{equipment}/invoices/{invoice}', [EquipmentInvoiceController::class, 'destroy']);
    Route::post('equipment/{equipment}/vehicle-documents', [EquipmentVehicleDocumentController::class, 'store']);
    Route::get('equipment/{equipment}/vehicle-documents/{vehicleDocument}/file', [EquipmentVehicleDocumentController::class, 'show'])->name('equipment.vehicle-documents.show');
    Route::delete('equipment/{equipment}/vehicle-documents/{vehicleDocument}', [EquipmentVehicleDocumentController::class, 'destroy']);
    Route::post('equipment/{equipment}/generator-documents', [EquipmentGeneratorDocumentController::class, 'store']);
    Route::get('equipment/{equipment}/generator-documents/{generatorDocument}/file', [EquipmentGeneratorDocumentController::class, 'show'])->name('equipment.generator-documents.show');
    Route::delete('equipment/{equipment}/generator-documents/{generatorDocument}', [EquipmentGeneratorDocumentController::class, 'destroy']);
    Route::post('equipment/{equipment}/maintenances', [EquipmentMaintenanceController::class, 'store']);
    Route::patch('equipment/{equipment}/maintenances/{maintenance}', [EquipmentMaintenanceController::class, 'update']);
    Route::delete('equipment/{equipment}/maintenances/{maintenance}', [EquipmentMaintenanceController::class, 'destroy']);
    Route::get('equipment/{equipment}/fuel-logs', [EquipmentFuelLogController::class, 'index']);
    Route::post('equipment/{equipment}/fuel-logs', [EquipmentFuelLogController::class, 'store']);
    Route::patch('equipment/{equipment}/fuel-logs/{fuelLog}', [EquipmentFuelLogController::class, 'update']);
    Route::delete('equipment/{equipment}/fuel-logs/{fuelLog}', [EquipmentFuelLogController::class, 'destroy']);
    Route::get('breakdown-equipment-options', [EquipmentBreakdownController::class, 'equipmentOptions']);
    Route::get('breakdowns', [EquipmentBreakdownController::class, 'index']);
    Route::get('breakdowns/{breakdown}', [EquipmentBreakdownController::class, 'show']);
    Route::post('breakdowns/{breakdown}/take', [EquipmentBreakdownController::class, 'take']);
    Route::post('breakdowns/{breakdown}/repair', [EquipmentBreakdownController::class, 'repair']);
    Route::get('breakdowns/{breakdown}/photos/{photo}/file', [EquipmentBreakdownController::class, 'showPhoto']);
    Route::post('equipment/{equipment}/breakdowns', [EquipmentBreakdownController::class, 'store']);
    Route::get('transfer-availability', [EquipmentTransferRequestController::class, 'availability']);
    Route::get('transfers', [EquipmentTransferRequestController::class, 'index']);
    Route::post('transfers', [EquipmentTransferRequestController::class, 'store']);
    Route::get('transfers/{transfer}', [EquipmentTransferRequestController::class, 'show']);
    Route::post('transfers/{transfer}/plan', [EquipmentTransferRequestController::class, 'plan']);
    Route::post('transfers/{transfer}/depart', [EquipmentTransferRequestController::class, 'depart']);
    Route::post('transfers/{transfer}/receive', [EquipmentTransferRequestController::class, 'receive']);
    Route::post('transfers/{transfer}/close', [EquipmentTransferRequestController::class, 'close']);
    Route::apiResource('sites', SiteController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
    Route::apiResource('employees', EmployeeController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
    Route::post('bonds/{bond}/documents', [BondController::class, 'storeDocuments']);
    Route::post('bonds/{bond}/release', [BondController::class, 'release']);
    Route::post('bonds/{bond}/reopen', [BondController::class, 'reopen']);
    Route::post('bonds/{bond}/send-expiry-reminder', [BondController::class, 'sendExpiryReminder']);
    Route::get('bonds/{bond}/documents/{document}/file', [BondController::class, 'showDocument']);
    Route::delete('bonds/{bond}/documents/{document}', [BondController::class, 'destroyDocument']);
    Route::apiResource('bonds', BondController::class);
    Route::get('temporary-admission-equipment-options', [TemporaryAdmissionController::class, 'equipmentOptions']);
    Route::post('temporary-admissions/{temporaryAdmission}/return', [TemporaryAdmissionController::class, 'return']);
    Route::post('temporary-admissions/{temporaryAdmission}/clear-customs', [TemporaryAdmissionController::class, 'clearCustoms']);
    Route::post('temporary-admissions/{temporaryAdmission}/documents', [TemporaryAdmissionController::class, 'storeDocument']);
    Route::get('temporary-admissions/{temporaryAdmission}/documents/{document}/file', [TemporaryAdmissionController::class, 'showDocument']);
    Route::delete('temporary-admissions/{temporaryAdmission}/documents/{document}', [TemporaryAdmissionController::class, 'destroyDocument']);
    Route::apiResource('temporary-admissions', TemporaryAdmissionController::class)
        ->parameters(['temporary-admissions' => 'temporaryAdmission']);
    Route::get('insurance-equipment-options', [InsurancePolicyController::class, 'equipmentOptions']);
    Route::post('insurance-policies/{insurancePolicy}/documents', [InsurancePolicyController::class, 'storeDocuments']);
    Route::post('insurance-policies/{insurancePolicy}/cancel', [InsurancePolicyController::class, 'cancel']);
    Route::post('insurance-policies/{insurancePolicy}/reopen', [InsurancePolicyController::class, 'reopen']);
    Route::post('insurance-policies/{insurancePolicy}/send-expiry-reminder', [InsurancePolicyController::class, 'sendExpiryReminder']);
    Route::get('insurance-policies/{insurancePolicy}/documents/{document}/file', [InsurancePolicyController::class, 'showDocument']);
    Route::delete('insurance-policies/{insurancePolicy}/documents/{document}', [InsurancePolicyController::class, 'destroyDocument']);
    Route::apiResource('insurance-policies', InsurancePolicyController::class);
});
