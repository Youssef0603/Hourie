import { useState, type FormEvent } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ApiError } from '../../../shared/api/http'
import { createEquipment, uploadEquipmentImages, uploadEquipmentInvoices } from '../api'
import { locationOptionLabel } from '../locationLabel'
import type { Equipment, EquipmentFilterOptions } from '../types'
import { catalogLabel, catalogOptions } from '../catalogs'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { DocumentUploadDropzone, ImageUploadDropzone } from '../../../shared/components/DocumentUploadDropzone'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { InventoryFormSection } from './AssetForm'

type AddGeneratorFormProps = {
  options: EquipmentFilterOptions
  initialProjectId?: number
  onCreated: (equipment: Equipment) => void
  formId?: string
}

function formConditionIsSold(options: EquipmentFilterOptions['catalogs'], condition: string) {
  return condition === 'sold' || catalogOptions(options, 'equipment_condition').some((option) =>
    option.code === condition && option.label_fr.trim().toLocaleLowerCase('fr-FR') === 'vendu',
  )
}

export function AddGeneratorForm({ options, initialProjectId, onCreated, formId }: AddGeneratorFormProps) {
  const defaultCondition = catalogOptions(options.catalogs, 'equipment_condition')[0]?.code ?? ''
  const [form, setForm] = useState({
    brand: '', model: '', serial_number: '', manufacture_year: '', purchase_date: '', supplier: '', origin: '', condition: defaultCondition, usage_status: '',
    project_id: initialProjectId?.toString() ?? '', current_location_id: '', custodian_employee_id: '',
    apparent_power_kva: '', active_power_kw: '', phases: '', voltage_rating: '', frequency_hz: '',
    current_rating: '', fuel_type: '', tank_capacity_litres: '', current_engine_hours: '', observations: '',
    purchase_price_fcfa: '', purchase_price_currency: 'XOF', sold_to: '',
  })
  const [, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [photos, setPhotos] = useState<File[]>([])
  const [invoices, setInvoices] = useState<File[]>([])
  const [createdEquipment, setCreatedEquipment] = useState<Equipment | null>(null)
  const physicalLocationOptions = options.locations.filter((location) => form.project_id
    ? location.parent_id !== null && String(location.project_id) === form.project_id
    : location.location_type === 'company_location' && location.project_id === null)

  function update(name: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [name]: value }))
  }

  function updateProject(projectId: string) {
    setForm((current) => ({
      ...current,
      project_id: projectId,
      // A physical location belongs to a site. Do not keep a location from the
      // previously selected site when the assignment changes.
      current_location_id: '',
    }))
  }

  const number = (value: string) => value === '' ? null : Number(value)
  const text = (value: string) => value.trim() === '' ? null : value.trim()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setError(null)
    let savedEquipment = createdEquipment
    let uploadStage: 'photos' | 'invoices' | null = null
    try {
      const equipment = createdEquipment ?? await createEquipment({
        brand: text(form.brand), model: text(form.model), serial_number: text(form.serial_number),
        manufacture_year: number(form.manufacture_year), purchase_date: text(form.purchase_date), supplier: text(form.supplier), origin: text(form.origin), condition: text(form.condition), usage_status: text(form.usage_status),
        project_id: number(form.project_id), current_location_id: number(form.current_location_id),
        custodian_employee_id: number(form.custodian_employee_id), observations: text(form.observations),
        generator_details: {
          apparent_power_kva: number(form.apparent_power_kva), active_power_kw: number(form.active_power_kw),
          phases: text(form.phases), voltage_rating: text(form.voltage_rating), frequency_hz: number(form.frequency_hz),
          current_rating: text(form.current_rating), fuel_type: text(form.fuel_type),
          tank_capacity_litres: number(form.tank_capacity_litres), current_engine_hours: number(form.current_engine_hours),
          purchase_price_fcfa: number(form.purchase_price_fcfa), purchase_price_currency: form.purchase_price_currency,
          sold_to: formConditionIsSold(options.catalogs, form.condition) ? text(form.sold_to) : null,
        },
      })
      savedEquipment = equipment
      setCreatedEquipment(equipment)
      uploadStage = 'photos'
      const images = photos.length > 0 ? await uploadEquipmentImages(equipment.id, photos) : equipment.images
      uploadStage = 'invoices'
      const savedInvoices = invoices.length > 0 ? await uploadEquipmentInvoices(equipment.id, invoices) : equipment.invoices
      onCreated({ ...equipment, images, invoices: savedInvoices })
    } catch (caught) {
      const fallback = !savedEquipment
        ? fr.equipment.createError
        : uploadStage === 'invoices'
          ? fr.invoices.createdUploadError
          : fr.images.createdUploadError
      setError(caught instanceof ApiError ? Object.values(caught.errors)[0]?.[0] ?? fallback : fallback)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form id={formId} className="generator-create-form" onSubmit={submit}>
      <div className="inventory-form-note"><ActionIcon name="identification" /><span>{fr.equipment.automaticId}</span></div>
      {error && <div className="form-alert" role="alert">{error}</div>}
      <div className="asset-form-layout">
      <InventoryFormSection title={fr.equipment.assignment} icon="location"><div className="maintenance-form-grid asset-form-grid-3">
        <label><span>{fr.equipment.project}</span><SearchableSelect ariaLabel={fr.equipment.project} value={form.project_id} onChange={updateProject} placeholder={fr.common.toComplete} options={options.projects.map((project) => ({ value: String(project.id), label: project.name }))} /></label>
        <label><span>{fr.equipment.location}</span><SearchableSelect ariaLabel={fr.equipment.location} value={form.current_location_id} onChange={(value) => update('current_location_id', value)} placeholder={fr.common.toComplete} options={physicalLocationOptions.map((location) => ({ value: String(location.id), label: form.project_id === '' ? locationOptionLabel(location) : location.name }))} /></label>
        <label><span>{fr.equipment.custodian}</span><SearchableSelect ariaLabel={fr.equipment.custodian} value={form.custodian_employee_id} onChange={(value) => update('custodian_employee_id', value)} placeholder={fr.common.notAssigned} options={options.employees.map((employee) => ({ value: String(employee.id), label: employee.name }))} /></label>
      </div></InventoryFormSection>
      <InventoryFormSection title={fr.equipment.identification} icon="identification"><div className="maintenance-form-grid asset-form-grid-3">
        <label><span>{fr.equipment.brand}</span><input required value={form.brand} onChange={(event) => update('brand', event.target.value)} /></label>
        <label><span>{fr.equipment.model}</span><input value={form.model} onChange={(event) => update('model', event.target.value)} /></label>
        <label><span>{fr.equipment.serialNumber}</span><input value={form.serial_number} onChange={(event) => update('serial_number', event.target.value)} /></label>
        <label><span>{fr.equipment.manufactureYear}</span><input type="number" min="1900" max="2100" value={form.manufacture_year} onChange={(event) => update('manufacture_year', event.target.value)} /></label>
        <label><span>{fr.equipment.purchaseDate}</span><input type="date" value={form.purchase_date} onChange={(event) => update('purchase_date', event.target.value)} /></label>
        <label><span>{fr.assets.supplier}</span><input value={form.supplier} onChange={(event) => update('supplier', event.target.value)} /></label>
        <label><span>{fr.equipment.origin}</span><input value={form.origin} onChange={(event) => update('origin', event.target.value)} /></label>
        <label><span>{fr.equipment.condition}</span><SearchableSelect ariaLabel={fr.equipment.condition} value={form.condition} onChange={(value) => update('condition', value)} placeholder={fr.common.toComplete} includeEmpty={false} options={catalogOptions(options.catalogs, 'equipment_condition').map((option) => ({ value: option.code, label: catalogLabel(options.catalogs, 'equipment_condition', option.code) }))} /></label>
        <label><span>{fr.equipment.usageStatus}</span><SearchableSelect ariaLabel={fr.equipment.usageStatus} value={form.usage_status} onChange={(value) => update('usage_status', value)} placeholder={fr.common.toComplete} options={[{ value: 'in_use', label: fr.equipment.usageInUse }, { value: 'not_in_use', label: fr.equipment.usageNotInUse }]} /></label>
        {formConditionIsSold(options.catalogs, form.condition) && <label><span>{t('Acheteur')} <em>*</em></span><input required value={form.sold_to} onChange={(event) => update('sold_to', event.target.value)} placeholder={t('Nom de l’acheteur')} /></label>}
      </div></InventoryFormSection>
      <InventoryFormSection title={fr.equipment.technicalDetails} icon="specifications"><div className="maintenance-form-grid asset-form-grid-3">
        <label><span>{fr.equipment.apparentPower}</span><input type="number" min="0" step="0.01" value={form.apparent_power_kva} onChange={(event) => update('apparent_power_kva', event.target.value)} /></label>
        <label><span>{fr.equipment.activePower}</span><input type="number" min="0" step="0.01" value={form.active_power_kw} onChange={(event) => update('active_power_kw', event.target.value)} /></label>
        <label><span>{fr.equipment.phases}</span><input value={form.phases} onChange={(event) => update('phases', event.target.value)} /></label>
        <label><span>{fr.equipment.voltage}</span><input value={form.voltage_rating} onChange={(event) => update('voltage_rating', event.target.value)} /></label>
        <label><span>{fr.equipment.frequency}</span><input type="number" min="0" step="0.01" value={form.frequency_hz} onChange={(event) => update('frequency_hz', event.target.value)} /></label>
        <label><span>{fr.equipment.current}</span><input value={form.current_rating} onChange={(event) => update('current_rating', event.target.value)} /></label>
        <label><span>{fr.equipment.fuel}</span><SearchableSelect ariaLabel={fr.equipment.fuel} value={form.fuel_type} onChange={(value) => update('fuel_type', value)} placeholder={fr.common.toComplete} options={catalogOptions(options.catalogs, 'fuel_type').map((option) => ({ value: option.code, label: catalogLabel(options.catalogs, 'fuel_type', option.code) }))} /></label>
        <label><span>{fr.equipment.tank}</span><input type="number" min="0" step="0.01" value={form.tank_capacity_litres} onChange={(event) => update('tank_capacity_litres', event.target.value)} /></label>
        <label><span>{fr.equipment.purchasePrice}</span><span className="price-input"><input type="number" min="0" step="0.01" value={form.purchase_price_fcfa} onChange={(event) => update('purchase_price_fcfa', event.target.value)} /><SearchableSelect ariaLabel={localized(`${fr.equipment.purchasePrice} currency`, `${fr.equipment.purchasePrice} — العملة`)} value={form.purchase_price_currency} onChange={(value) => update('purchase_price_currency', value)} placeholder="FCFA" includeEmpty={false} options={[{ value: 'XOF', label: 'FCFA' }, { value: 'EUR', label: 'EUR' }, { value: 'USD', label: 'USD' }]} /></span></label>
        <label><span>{fr.equipment.engineHours}</span><input type="number" min="0" step="0.01" value={form.current_engine_hours} onChange={(event) => update('current_engine_hours', event.target.value)} /></label>
      </div></InventoryFormSection>
      <InventoryFormSection title={fr.equipment.observations} icon="note"><div className="maintenance-form-grid"><label className="field-wide"><span>{fr.equipment.observations}</span><textarea maxLength={5000} rows={3} value={form.observations} onChange={(event) => update('observations', event.target.value)} /></label></div></InventoryFormSection>
      <InventoryFormSection title={fr.assets.photos} icon="photo"><div className="maintenance-form-grid">
        <div className="field-wide"><ImageUploadDropzone compact title={photos.length > 0 ? fr.images.selected(photos.length) : fr.images.add} description={fr.images.formats} onFiles={(files) => setPhotos((current) => [...current, ...files])} />{photos.length > 0 && <div className="selected-photo-list">{photos.map((photo) => <span key={`${photo.name}-${photo.lastModified}`}>{photo.name}</span>)}</div>}</div>
      </div></InventoryFormSection>
      <InventoryFormSection title={fr.assets.invoices} icon="invoice"><div className="maintenance-form-grid">
        <div className="field-wide"><DocumentUploadDropzone compact title={invoices.length > 0 ? fr.invoices.count(invoices.length) : fr.invoices.add} description={fr.invoices.formats} onFiles={(files) => setInvoices((current) => [...current, ...files])} />{invoices.length > 0 && <div className="selected-photo-list">{invoices.map((invoice) => <span key={`${invoice.name}-${invoice.lastModified}`}>{invoice.name}</span>)}</div>}</div>
      </div></InventoryFormSection></div>
    </form>
  )
}
