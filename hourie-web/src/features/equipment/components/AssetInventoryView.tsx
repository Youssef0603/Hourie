import { useState } from 'react'
import { ClearFiltersButton } from '../../../shared/components/FilterDrawer'
import { fr, type Language } from '../../../i18n/fr'
import { operationPhrase as t } from '../../../i18n/operations'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { Modal } from '../../../shared/components/Modal'
import { Pagination } from '../../../shared/components/Pagination'
import { SearchField } from '../../../shared/components/SearchField'
import { FilterToggleButton, ToolbarIconButton } from '../../../shared/components/ToolbarButtons'
import { clickableRow } from '../../../shared/clickableRow'
import { assetCategory, assetCategoryLabel, assetFieldLabel, isAssetCategoryCode, type AssetView } from '../assetCategories'
import { catalogBadgeStyle, catalogLabel } from '../catalogs'
import { equipmentBrandLabel, equipmentTypeFieldKeys, locationName } from '../equipmentDisplay'
import { filterableLocationOptions } from '../locationLabel'
import type { Equipment, EquipmentFilterOptions, EquipmentFilters, EquipmentListResponse } from '../types'
import { AssetCategoryCards } from './AssetCategoryCards'
import { AssetForm } from './AssetForm'
import { AddGeneratorForm } from './AddGeneratorForm'
import { ImportGeneratorForm } from './ImportGeneratorForm'
import { ImportAssetInventoryForm } from './ImportAssetInventoryForm'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { TotalCount } from '../../../shared/components/TotalCount'
import { AssetFilterDrawer } from './AssetFilterDrawer'
import { EquipmentFilterDrawer } from './EquipmentFilterDrawer'
import { EquipmentInventoryTable } from './EquipmentInventoryTable'
import { EquipmentCreationPanel } from './EquipmentCreationPanel'
import { EmptyState } from '../../../shared/components/EmptyState'
import { getAllEquipment } from '../api'
import { assetExportFields, defaultAssetExportFields, downloadAssetInventoryExcel } from '../assetExport'
import { AssetExportDialog } from './AssetExportDialog'

type AssetInventoryViewProps = {
  category: Exclude<AssetView, 'generator'>
  language: Language
  options: EquipmentFilterOptions | null
  filters: EquipmentFilters
  search: string
  result: EquipmentListResponse | null
  isLoading: boolean
  error: string | null
  canManage: boolean
  onSearchChange: (value: string) => void
  onFilterChange: (name: keyof EquipmentFilters, value: string) => void
  onRefresh: () => void
  onPageChange: (page: number) => void
  onOpen: (id: number) => void
  onCreated: (equipment: Equipment) => void
  onClearFilters: () => void
  onCategorySelect: (category: AssetView) => void
  fixedProject?: boolean
  categoryCounts?: Record<string, number>
}

export function AssetInventoryView({ category, language, options, filters, search, result, isLoading, error, canManage, onSearchChange, onFilterChange, onRefresh, onPageChange, onOpen, onCreated, onClearFilters, onCategorySelect, fixedProject = false, categoryCounts }: AssetInventoryViewProps) {
  const [showAdd, setShowAdd] = useState(false)
  const [showAddGenerator, setShowAddGenerator] = useState(false)
  const [showImportGenerator, setShowImportGenerator] = useState(false)
  const [showAssetImport, setShowAssetImport] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [showAssetExport, setShowAssetExport] = useState(false)
  const [exportWithoutInvoices, setExportWithoutInvoices] = useState(false)
  const definition = category === 'all' ? null : assetCategory(category)
  const filterDefinition = definition ?? (isAssetCategoryCode(filters.category) ? assetCategory(filters.category) : undefined)
  const selectedCategory = category === 'all' ? filters.category : category
  const selectedAssetCategory = isAssetCategoryCode(selectedCategory) ? selectedCategory : null
  const isGeneratorSelected = selectedCategory === 'generator'
  const tableDefinition = definition ?? (selectedAssetCategory ? assetCategory(selectedAssetCategory) : null)
  const isAllAssetsTable = category === 'all' && selectedCategory === ''
  const hasModelColumn = tableDefinition !== null && !isGeneratorSelected
  const isCarTable = tableDefinition?.code === 'car'
  const isContainerTable = tableDefinition?.code === 'portacabin'
  const activeFilterCount = Object.entries(filters).filter(([key, value]) => !['page', 'per_page', 'sort', 'q', 'category', 'asset_field', ...(fixedProject ? ['project_id'] : [])].includes(key) && value !== '').length + (filters.asset_field !== '' && filters.asset_value !== '' ? 1 : 0)
  const generatorPhysicalLocations = filterableLocationOptions(options?.locations ?? [], filters.project_id)
  const title = category === 'all' ? fr.assets.all : assetCategoryLabel(category, language)
  const combinesTypeWithBrand = tableDefinition?.fields.some((field) => equipmentTypeFieldKeys.includes(field.key as (typeof equipmentTypeFieldKeys)[number])) ?? false
  const fields = tableDefinition?.fields.filter((field) => tableDefinition.columns.includes(field.key) && !equipmentTypeFieldKeys.includes(field.key as (typeof equipmentTypeFieldKeys)[number])) ?? []
  const displayedCategoryCounts = categoryCounts ?? Object.fromEntries((options?.categories ?? []).map((item) => [item.code, item.equipment_count]))
  const exportView: AssetView = isGeneratorSelected ? 'generator' : selectedAssetCategory ?? 'all'
  const exportFields = assetExportFields(exportView)
  const exportDefaultFields = defaultAssetExportFields(exportView)
  const exportTitle = exportView === 'all'
    ? fr.assets.all
    : exportView === 'generator'
      ? fr.navigation.generators
      : assetCategoryLabel(exportView, language)

  async function exportAssets(selectedFields: string[]) {
    setIsExporting(true)
    setExportError(null)
    try {
      const assets = await getAllEquipment({
        ...filters,
        category: exportView === 'all' ? '' : exportView,
        without_invoice: isGeneratorSelected && exportWithoutInvoices ? '1' : '',
      })
      const filename = isGeneratorSelected && exportWithoutInvoices ? 'generateurs-sans-facture' : `inventaire-${exportView}`
      downloadAssetInventoryExcel(assets, exportFields, selectedFields, language, filename, exportTitle, options?.catalogs)
      setShowAssetExport(false)
    } catch {
      setExportError(fr.assets.exportError)
    } finally {
      setIsExporting(false)
    }
  }

  return <main className="equipment-page asset-page">
    <section className="page-heading">
      <div><p className="section-label">{fr.assets.title}</p><h1>{title}</h1><p>{fr.assets.subtitle}</p></div>
      <div className="heading-actions">
        <TotalCount value={result?.meta.total} label={fr.assets.title} loading={isLoading} />
      </div>
    </section>

    {error && <div className="form-alert" role="alert">{error}</div>}
    {category === 'all' && <AssetCategoryCards selected={(filters.category || 'all') as AssetView} language={language} counts={displayedCategoryCounts} onSelect={onCategorySelect} />}

    <section className="inventory-panel" aria-label={title}>
      <div className="filter-bar">
        <SearchField id="asset-inventory-search" label={fr.equipment.search} value={search} onChange={onSearchChange} placeholder={fr.assets.searchPlaceholder} />
        <div className="filter-toolbar-actions">
          <FilterToggleButton label={fr.equipment.filters} active={showFilters} count={activeFilterCount} onClick={() => setShowFilters((value) => !value)} />
          <button className="table-refresh-button import-excel-action" type="button" onClick={() => { setExportError(null); setExportWithoutInvoices(false); setShowAssetExport(true) }}><ActionIcon name="download" /><span>{fr.assets.exportExcel}</span></button>
          {canManage && category === 'all' && !isGeneratorSelected && <button className="table-refresh-button import-excel-action" type="button" onClick={() => setShowAssetImport(true)}><ActionIcon name="upload" /><span>{fr.assets.importExcel}</span></button>}
          {canManage && isGeneratorSelected && <button className="table-refresh-button import-excel-action" type="button" onClick={() => setShowImportGenerator(true)}><ActionIcon name="upload" /><span>{fr.equipment.importExcel}</span></button>}
          {canManage && selectedCategory && options && <ToolbarIconButton icon="add" label={isGeneratorSelected ? fr.equipment.addGenerator : fr.assets.add} onClick={() => isGeneratorSelected ? setShowAddGenerator(true) : setShowAdd(true)} />}
          <ToolbarIconButton icon="refresh" label={fr.common.refresh} onClick={onRefresh} />
          <ClearFiltersButton count={activeFilterCount} onClear={onClearFilters} />
        </div>
      </div>
      {showFilters && (isGeneratorSelected
        ? <EquipmentFilterDrawer
            filters={filters}
            options={options}
            isSiteView={fixedProject}
            physicalLocationOptions={generatorPhysicalLocations}
            onChange={onFilterChange}
            onProjectChange={(projectId) => { onFilterChange('project_id', projectId); onFilterChange('location_id', '') }}
            onClose={() => setShowFilters(false)}
          />
        : <AssetFilterDrawer categoryCode={filterDefinition?.code} fields={filterDefinition?.fields ?? []} filters={filters} language={language} options={options} onChange={onFilterChange} onClose={() => setShowFilters(false)} fixedProject={fixedProject} />
      )}

      {isGeneratorSelected ? <EquipmentInventoryTable result={result} isLoading={isLoading} options={options} onOpenEquipment={onOpen} onChangePage={onPageChange} /> : <>
      <div className="equipment-table-wrap">
        <table className="equipment-table asset-inventory-table">
          <thead><tr>
            <th>{fr.equipment.number}</th>
            {isAllAssetsTable && <th>{fr.equipment.category}</th>}
            {hasModelColumn ? <><th>{combinesTypeWithBrand ? `${fr.assets.equipmentType} · ${fr.equipment.brand}` : fr.equipment.brand}</th><th>{fr.equipment.model}</th><th>{isContainerTable ? fr.assets.supplier : fr.equipment.serialNumber}</th>{isCarTable && <th>{fr.equipment.registrationNumber}</th>}</> : <th>{fr.equipment.identification}</th>}
            {fields.map((field) => <th key={field.key}>{assetFieldLabel(field, language)}</th>)}
            <th>{fr.equipment.condition}</th><th>{fr.equipment.project}</th><th>{isCarTable ? fr.equipment.driver : fr.equipment.locationShort}</th>
          </tr></thead>
          <tbody>{!isLoading && result?.data.map((item) => <tr key={item.id} {...clickableRow(() => onOpen(item.id))}>
            <td><strong>{item.display_id}</strong><span className="secondary-cell">{item.asset_code}</span>{item.is_broken_down && <em className="insurance-status expired">{t("En panne")}</em>}</td>
            {isAllAssetsTable && <td>{item.category.code === 'generator' ? fr.navigation.generators : isAssetCategoryCode(item.category.code) ? assetCategoryLabel(item.category.code, language) : item.category.name}</td>}
            {hasModelColumn
              ? <><td>{equipmentBrandLabel(item)}</td><td>{item.model ?? fr.common.notProvided}</td><td>{isContainerTable ? item.supplier ?? fr.common.toComplete : item.serial_number ?? fr.common.toComplete}</td>{isCarTable && <td>{item.registration_number ?? fr.common.toComplete}</td>}</>
              : <td><span className="primary-cell">{[equipmentBrandLabel(item), item.model].filter(Boolean).join(' ')}</span><span className="secondary-cell">{item.serial_number ?? fr.common.notProvided}</span></td>}
            {fields.map((field) => <td key={field.key}>{item.asset_details?.[field.key] == null ? fr.common.notProvided : `${item.asset_details[field.key]}${field.unit ? ` ${field.unit}` : ''}`}</td>)}
            <td>{item.condition ? <span className="status-badge" style={catalogBadgeStyle(options?.catalogs, 'equipment_condition', item.condition)}>{catalogLabel(options?.catalogs, 'equipment_condition', item.condition)}</span> : fr.common.notProvided}</td>
            <td>{item.current_project_assignment?.project.name ?? fr.common.notProvided}</td>
            <td>{isCarTable ? item.custodian?.name ?? fr.common.notProvided : locationName(item)}</td>
          </tr>)}</tbody>
        </table>
        {isLoading && <div className="table-state"><LoadingSpinner label={fr.common.loading} /></div>}
        {!isLoading && result?.data.length === 0 && <EmptyState title={fr.assets.noResults} description={t('Modifiez votre recherche ou vos filtres pour afficher d’autres actifs.')} />}
      </div>
      {result && <Pagination meta={result.meta} disabled={isLoading} onPageChange={onPageChange} />}
      </>}
    </section>
    {showAdd && selectedAssetCategory && options && <EquipmentCreationPanel eyebrow={assetCategoryLabel(selectedAssetCategory, language)} title={selectedAssetCategory === 'portacabin' ? fr.assets.addBungalow : fr.assets.add} action={<button className="primary-button" type="submit" form="create-asset-form">{fr.common.save}</button>} onClose={() => setShowAdd(false)}><AssetForm formId="create-asset-form" categoryCode={selectedAssetCategory} language={language} options={options} onSaved={(equipment) => { setShowAdd(false); onCreated(equipment) }} /></EquipmentCreationPanel>}
    {showAddGenerator && options && <EquipmentCreationPanel eyebrow={fr.equipment.section} title={fr.equipment.addGenerator} action={<button className="primary-button" type="submit" form="create-generator-form">{fr.common.save}</button>} onClose={() => setShowAddGenerator(false)}><AddGeneratorForm formId="create-generator-form" options={options} onCreated={(equipment) => { setShowAddGenerator(false); onCreated(equipment) }} /></EquipmentCreationPanel>}
    {showImportGenerator && <Modal title={fr.equipment.importTitle} onClose={() => setShowImportGenerator(false)}><ImportGeneratorForm onClose={() => setShowImportGenerator(false)} onImported={() => onRefresh()} /></Modal>}
    {showAssetImport && <Modal title={fr.assets.importTitle} onClose={() => setShowAssetImport(false)}><ImportAssetInventoryForm onClose={() => setShowAssetImport(false)} onImported={() => onRefresh()} /></Modal>}
    {showAssetExport && <AssetExportDialog
      title={exportWithoutInvoices ? fr.equipment.withoutInvoices : exportTitle}
      language={language}
      fields={exportFields}
      defaultFields={exportDefaultFields}
      isExporting={isExporting}
      error={exportError}
      scopeOption={isGeneratorSelected ? {
        label: fr.equipment.onlyWithoutInvoices,
        checked: exportWithoutInvoices,
        onChange: setExportWithoutInvoices,
      } : undefined}
      onClose={() => { if (!isExporting) setShowAssetExport(false) }}
      onExport={(selectedFields) => void exportAssets(selectedFields)}
    />}
  </main>
}
