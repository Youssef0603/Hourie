import type { MaintenanceSchedule } from "../maintenance/types";
export type NamedReference = {
  id: number;
  name: string;
};

export type EquipmentCondition = string;
export type CatalogOption = {
  id: number;
  group:
    | "equipment_condition"
    | "maintenance_type"
    | "fuel_type"
    | "project_status"
    | "employee_job_title";
  code: string;
  label_fr: string;
  label_ar: string | null;
  color: string | null;
  sort_order: number;
  is_active?: boolean;
};

export type EquipmentSummary = {
  id: number;
  display_id: string;
  asset_code: string;
  category: NamedReference & { code: string };
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  registration_number: string | null;
  manufacture_year: number | null;
  purchase_date: string | null;
  supplier: string | null;
  origin: string | null;
  asset_details: Record<string, string | number | null> | null;
  condition: EquipmentCondition | null;
  /** An open breakdown keeps it from working. */
  is_broken_down?: boolean;
  usage_status: "in_use" | "not_in_use" | null;
  current_location:
    | (NamedReference & {
        parent: NamedReference | null;
        project: NamedReference | null;
      })
    | null;
  current_project_assignment: {
    id: number;
    project: NamedReference;
  } | null;
  custodian: NamedReference | null;
  power: {
    apparent_kva: string | null;
    active_kw: string | null;
  } | null;
  fuel_type: string | null;
};

export type GeneratorDetails = {
  apparent_power_kva: string | null;
  active_power_kw: string | null;
  phases: number | null;
  voltage_rating: string | null;
  frequency_hz: string | null;
  current_rating: string | null;
  fuel_type: string | null;
  tank_capacity_litres: string | null;
  current_engine_hours: string | null;
  purchase_price_fcfa: string | null;
  purchase_price_currency?: "XOF" | "EUR" | "USD" | null;
  sold_to: string | null;
};

export type EquipmentMaintenance = {
  id: number;
  maintenance_date: string;
  /** Counter reading, in meter_unit (km for vehicles, hours for machines). */
  engine_hours: string | null;
  meter_unit: FuelMeterUnit | null;
  maintenance_interval_hours: string | null;
  next_maintenance_engine_hours: string | null;
  intervention_type: MaintenanceType;
  oil_changed: boolean | null;
  oil_quantity_litres: string | null;
  oil_filter_changed: boolean | null;
  fuel_filter_changed: boolean | null;
  air_filter_changed: boolean | null;
  battery_serviced: boolean | null;
  coolant_serviced: boolean | null;
  tyres_serviced: boolean | null;
  brakes_serviced: boolean | null;
  hydraulic_oil_changed: boolean | null;
  greasing_done: boolean | null;
  technician: NamedReference | null;
  technician_name: string | null;
  external_technician_phone: string | null;
  next_maintenance_date: string | null;
  cost: string | null;
  cost_currency: string | null;
  observations: string | null;
  created_by: NamedReference;
  created_at: string;
};

/** Counter read at each fill-up: kilometres for vehicles, engine hours for machines. */
export type FuelMeterUnit = "km" | "hours";

export type EquipmentFuelLog = {
  id: number;
  filled_on: string;
  litres: string;
  unit_price: string | null;
  total_cost: number | null;
  meter_reading: string;
  meter_unit: FuelMeterUnit;
  project: NamedReference | null;
  operator: NamedReference | null;
  notes: string | null;
  /** Km or hours worked since the previous fill-up; null for the first one. */
  usage_since_previous: number | null;
  /** Km per litre for vehicles, litres per hour for machines. */
  rate: number | null;
  /** Burnt far more than the machine's average on this fill-up. */
  is_abnormal: boolean;
  created_by: NamedReference | null;
  created_at: string;
};

export type FuelSummary = {
  meter_unit: FuelMeterUnit;
  fill_count: number;
  total_litres: number;
  total_cost: number | null;
  usage: number | null;
  average_rate: number | null;
  litres_per_100_km: number | null;
  average_unit_price: number | null;
  cost_per_unit: number | null;
  last_reading: number | null;
};

export type FuelLogPayload = {
  filled_on: string;
  litres: number;
  unit_price: number | null;
  meter_reading: number;
  operator_employee_id: number | null;
  notes: string | null;
};

export type MaintenanceType = string;

export type MaintenancePayload = {
  maintenance_date: string;
  engine_hours: number | null;
  maintenance_interval_hours: number | null;
  intervention_type: MaintenanceType;
  oil_changed: boolean | null;
  oil_quantity_litres: number | null;
  oil_filter_changed: boolean | null;
  fuel_filter_changed: boolean | null;
  air_filter_changed: boolean | null;
  battery_serviced: boolean | null;
  coolant_serviced: boolean | null;
  tyres_serviced: boolean | null;
  brakes_serviced: boolean | null;
  hydraulic_oil_changed: boolean | null;
  greasing_done: boolean | null;
  technician_employee_id: number | null;
  technician_name: string | null;
  external_technician_phone: string | null;
  next_maintenance_date: string | null;
  cost: number | null;
  cost_currency: string | null;
  observations: string | null;
};

export type Equipment = EquipmentSummary & {
  observations: string | null;
  generator_details: GeneratorDetails | null;
  maintenances: EquipmentMaintenance[];
  has_breakdowns?: boolean;
  has_fuel_logs?: boolean;
  /** The next service by date and counter; null when none is planned. */
  maintenance_schedule?: MaintenanceSchedule | null;
  changes: EquipmentChange[];
  images: EquipmentImage[];
  invoices: EquipmentInvoice[];
  vehicle_documents: EquipmentVehicleDocument[];
  generator_documents: EquipmentGeneratorDocument[];
  /** Not sent to a Chef de chantier: insurance and customs are closed to them. */
  insurance_policies?: EquipmentInsurancePolicy[];
  temporary_admissions?: EquipmentTemporaryAdmission[];
};

export type EquipmentInsurancePolicy = {
  id: number;
  policy_number: string;
  source: string | null;
  starts_on: string | null;
  ends_on: string | null;
  cancelled_on?: string | null;
  total_amount: string | number | null;
  documents: Array<{
    id: number;
    url: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
  }>;
};

export type EquipmentTemporaryAdmission = {
  id: number;
  customs_reference: string;
  entered_on: string | null;
  validity_months: number;
  expires_on: string | null;
  status: "active" | "returned" | "cleared" | "expired";
  cleared_on: string | null;
  customs_duty_amount: string | null;
};

export type EquipmentImage = {
  id: number;
  url: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
};

export type EquipmentInvoice = {
  id: number;
  url: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: NamedReference | null;
  created_at: string;
};

export type EquipmentVehicleDocument = {
  id: number;
  url: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: NamedReference | null;
  created_at: string;
};

export type EquipmentGeneratorDocument = {
  id: number;
  url: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: NamedReference | null;
  created_at: string;
};

export type EquipmentChange = {
  id: number;
  type:
    | "initial_import"
    | "identity_updated"
    | "specifications_updated"
    | "condition_changed"
    | "location_changed"
    | "custodian_changed"
    | "project_assignment_changed"
    | "maintenance_recorded"
    | "maintenance_updated"
    | "maintenance_deleted"
    | "fuel_recorded"
    | "fuel_updated"
    | "fuel_deleted"
    | "image_added"
    | "image_deleted"
    | "invoice_added"
    | "invoice_deleted"
    | "vehicle_document_added"
    | "vehicle_document_deleted"
    | "generator_document_added"
    | "generator_document_deleted"
    | "archived";
  source: "import" | "manual" | "transfer" | "maintenance" | "fuel";
  actor: NamedReference | null;
  occurred_at: string;
  can_remove: boolean;
  /** The transfer this move closed, when it came from one. */
  transfer_id?: number | null;
  transfer: {
    from: { project: string | null; location: string | null };
    to: { project: string | null; location: string | null };
  } | null;
};

export type EquipmentFilters = {
  q: string;
  category: string;
  condition: string;
  usage_status: string;
  project_id: string;
  location_id: string;
  custodian_employee_id: string;
  brand: string;
  model: string;
  serial_number: string;
  registration_number: string;
  manufacture_year_from: string;
  manufacture_year_to: string;
  apparent_power_kva_min: string;
  apparent_power_kva_max: string;
  active_power_kw_min: string;
  active_power_kw_max: string;
  frequency_hz_min: string;
  frequency_hz_max: string;
  engine_hours_min: string;
  engine_hours_max: string;
  tank_capacity_litres_min: string;
  tank_capacity_litres_max: string;
  phases: string;
  voltage_rating: string;
  current_rating: string;
  fuel_type: string;
  equipment_type: string;
  sub_category: string;
  asset_fuel_type: string;
  inspection_status: "" | "expired" | "upcoming";
  odometer_km_min: string;
  odometer_km_max: string;
  unassigned: string;
  missing_serial: string;
  missing_usage_status: string;
  bungalow_type: string;
  bungalow_group: "" | "office" | "sanitary" | "guard";
  air_conditioning: string;
  with_toilet: string;
  with_shower: string;
  without_invoice: string;
  supplier: string;
  length_m_min: string;
  length_m_max: string;
  width_m_min: string;
  width_m_max: string;
  height_m_min: string;
  height_m_max: string;
  asset_field: string;
  asset_value: string;
  page: number;
  per_page: number;
  sort: "manufacture_year_desc" | "manufacture_year_asc";
};

export type EquipmentListResponse = {
  data: EquipmentSummary[];
  category_counts?: Record<string, number>;
  meta: {
    current_page: number;
    from: number | null;
    last_page: number;
    per_page: number;
    to: number | null;
    total: number;
  };
};


export type EquipmentImportResult = {
  id: number;
  original_filename: string;
  status: "completed";
  imported_at: string;
  summary: {
    imported_rows: number;
    warning_rows: number;
    skipped_rows?: number;
    categories?: Record<string, number>;
  };
};

export type EquipmentFilterOptions = {
  categories: Array<NamedReference & { code: string; equipment_count: number }>;
  projects: Array<
    NamedReference & { code: string | null; responsible: NamedReference | null }
  >;
  locations: Array<
    NamedReference & {
      project_id: number | null;
      parent_id: number | null;
      location_type: string | null;
      project: NamedReference | null;
    }
  >;
  employees: NamedReference[];
  fuel_types: string[];
  catalogs: CatalogOption[];
  asset_filter_values: Record<string, Record<string, string[]>>;
};
