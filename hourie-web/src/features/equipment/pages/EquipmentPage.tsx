import { ClearFiltersButton } from "../../../shared/components/FilterDrawer";
import {
  lazy,
  startTransition,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import type { AuthenticatedUser } from "../../auth/types";
import { AddGeneratorForm } from "../components/AddGeneratorForm";
import { EquipmentCreationPanel } from "../components/EquipmentCreationPanel";
import { ImportGeneratorForm } from "../components/ImportGeneratorForm";
import { EquipmentDetailPanel } from "../components/EquipmentDetailPanel";
import { EquipmentInventoryTable } from "../components/EquipmentInventoryTable";
import { EquipmentFilterDrawer } from "../components/EquipmentFilterDrawer";
import { AssetInventoryView } from "../components/AssetInventoryView";
import { AssetExportDialog } from "../components/AssetExportDialog";
import {
  assetExportFields,
  defaultAssetExportFields,
  downloadGeneratorInventoryExcel,
} from "../assetExport";
import { advancedFilterKeys, initialFilters } from "../filters";
import { filterableLocationOptions } from "../locationLabel";
import { SiteEditForm } from "../../directory/components/SiteEditForm";
import { getSite } from "../../directory/api";
import type { Site } from "../../directory/types";
import { fr, type Language } from "../../../i18n/fr";
import { operationPhrase } from "../../../i18n/operations";
import {
  WorkspaceHeader,
  WorkspaceSidebar,
} from "../../../app/WorkspaceNavigation";
import { ActionIcon } from "../../../shared/components/ActionIcon";
import { SearchField } from "../../../shared/components/SearchField";
import {
  FilterToggleButton,
  ToolbarIconButton,
} from "../../../shared/components/ToolbarButtons";
import { Modal } from "../../../shared/components/Modal";
import { LoadingSpinner } from "../../../shared/components/LoadingSpinner";
import { TotalCount } from "../../../shared/components/TotalCount";
import { EmptyState } from "../../../shared/components/EmptyState";
import {
  deleteEquipment,
  getAllEquipment,
  getEquipment,
  getEquipmentFilterOptions,
  getEquipmentItem,
} from "../api";
import {
  parseWorkspaceRoute,
  workspacePath,
  type WorkspaceRoute,
} from "../../../app/routes";
import type {
  Equipment,
  EquipmentFilterOptions,
  EquipmentFilters,
  EquipmentListResponse,
} from "../types";
import { equipmentAuditLabel } from "../equipmentAudit";
import { formatDateTime } from "../../../shared/format";
import "./equipment-page.css";

const SettingsPage = lazy(() =>
  import("../../settings/pages/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);
const PeoplePage = lazy(() =>
  import("../../directory/pages/PeoplePage").then((module) => ({
    default: module.PeoplePage,
  })),
);
const SitesPage = lazy(() =>
  import("../../directory/pages/SitesPage").then((module) => ({
    default: module.SitesPage,
  })),
);
const InsurancePage = lazy(() =>
  import("../../insurance/pages/InsurancePage").then((module) => ({
    default: module.InsurancePage,
  })),
);
const BondsPage = lazy(() =>
  import("../../bonds/pages/BondsPage").then((module) => ({
    default: module.BondsPage,
  })),
);
const TemporaryAdmissionsPage = lazy(() =>
  import("../../temporary-admissions/pages/TemporaryAdmissionsPage").then(
    (module) => ({
      default: module.TemporaryAdmissionsPage,
    }),
  ),
);
const DashboardPage = lazy(() =>
  import("../../dashboard/pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const SubcontractsPage = lazy(() =>
  import("../../subcontracts/pages/SubcontractsPage").then((module) => ({
    default: module.SubcontractsPage,
  })),
);
const BreakdownsPage = lazy(() =>
  import("../../breakdowns/pages/BreakdownsPage").then((module) => ({
    default: module.BreakdownsPage,
  })),
);
const MaintenancePage = lazy(() =>
  import("../../maintenance/pages/MaintenancePage").then((module) => ({
    default: module.MaintenancePage,
  })),
);
const TransfersPage = lazy(() =>
  import("../../transfers/pages/TransfersPage").then((module) => ({
    default: module.TransfersPage,
  })),
);
const PurchaseOrdersPage = lazy(() =>
  import("../../purchase-orders/pages/PurchaseOrdersPage").then((module) => ({
    default: module.PurchaseOrdersPage,
  })),
);

type EquipmentPageProps = {
  user: AuthenticatedUser;
  isLoggingOut: boolean;
  logoutError: string | null;
  onLogout: () => void;
  language: Language;
  onToggleLanguage: () => void;
};

function FeaturePageLoading() {
  return (
    <main className="equipment-page">
      <div className="table-state">
        <LoadingSpinner label={fr.common.loading} />
      </div>
    </main>
  );
}


function qualityFiltersFromSearch(search: string): Partial<EquipmentFilters> {
  const parameters = new URLSearchParams(search);

  return {
    without_invoice: parameters.get("without_invoice") === "1" ? "1" : "",
    missing_serial: parameters.get("missing_serial") === "1" ? "1" : "",
    unassigned: parameters.get("unassigned") === "1" ? "1" : "",
    missing_usage_status:
      parameters.get("missing_usage_status") === "1" ? "1" : "",
  };
}

const qualityFilterKeys: Array<keyof EquipmentFilters> = [
  "without_invoice",
  "missing_serial",
  "unassigned",
  "missing_usage_status",
];

export function EquipmentPage({
  user,
  isLoggingOut,
  logoutError,
  onLogout,
  language,
  onToggleLanguage,
}: EquipmentPageProps) {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [filterQuery, setFilterQuery] = useState(() => window.location.search);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const route = parseWorkspaceRoute(pathname);
  const previousSiteId = useRef(route.siteId);
  const previousAssetCategory = useRef(
    route.section === "assets" ? route.assetCategory : "generator",
  );
  const previousFilterQuery = useRef(filterQuery);
  const activeSection = route.section;
  const usesInventory =
    route.section === "generators" ||
    route.section === "assets" ||
    route.siteId !== null;
  const needsCategoryCounts =
    route.section === "assets" || route.siteId !== null;
  const [filters, setFilters] = useState(() => ({
    ...initialFilters,
    ...qualityFiltersFromSearch(window.location.search),
    category: route.siteId
      ? ""
      : route.section === "assets"
        ? route.assetCategory === "all"
          ? ""
          : route.assetCategory
        : "generator",
    project_id: route.siteId ? String(route.siteId) : "",
  }));
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<EquipmentListResponse | null>(null);
  const [options, setOptions] = useState<EquipmentFilterOptions | null>(null);
  const [selected, setSelected] = useState<Equipment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isEditingEquipment, setIsEditingEquipment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAddGenerator, setShowAddGenerator] = useState(false);
  const [showImportGenerator, setShowImportGenerator] = useState(false);
  const [showGeneratorExport, setShowGeneratorExport] = useState(false);
  const [generatorExportWithoutInvoices, setGeneratorExportWithoutInvoices] = useState(false);
  const [isExportingGenerators, setIsExportingGenerators] = useState(false);
  const [generatorExportError, setGeneratorExportError] = useState<string | null>(null);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [showHistory, setShowHistory] = useState<"equipment" | "site" | null>(
    null,
  );
  const [showEditSite, setShowEditSite] = useState(false);
  const [siteContext, setSiteContext] = useState<Site | null>(null);
  const [filteredCategoryCounts, setFilteredCategoryCounts] = useState<Record<
    string,
    number
  > | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const canonicalPath = workspacePath(
      parseWorkspaceRoute(window.location.pathname),
    );
    const historyState = window.history.state as {
      hourieWorkspace?: boolean;
      hourieHasPrevious?: boolean;
    } | null;
    window.history.replaceState(
      {
        ...historyState,
        hourieWorkspace: true,
        hourieHasPrevious: historyState?.hourieHasPrevious ?? false,
      },
      "",
      `${canonicalPath}${window.location.search}`,
    );
    const onPopState = () => {
      setPathname(window.location.pathname);
      setFilterQuery(window.location.search);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const currentRoute = parseWorkspaceRoute(pathname);
    if (currentRoute.section === "catalogs" && !user.permissions.manage_sites) {
      navigate("/assets/generator", true);
      return;
    }
    if (currentRoute.section === "subcontracts" && !user.features.subcontracts) {
      navigate("/dashboard", true);
      return;
    }
    // A Chef de chantier only works with the equipment of his site.
    if (user.site_scope && !["assets", "generators", "breakdowns"].includes(currentRoute.section)) {
      navigate("/assets/all", true);
      return;
    }
    const wasSiteId = previousSiteId.current;
    previousSiteId.current = currentRoute.siteId;
    const currentCategory =
      currentRoute.section === "assets"
        ? currentRoute.assetCategory
        : "generator";
    const wasAssetCategory = previousAssetCategory.current;
    previousAssetCategory.current = currentCategory;
    const filterQueryChanged = previousFilterQuery.current !== filterQuery;
    previousFilterQuery.current = filterQuery;
    // The browser history is an external source of navigation state. Reset
    // transient panels as a transition so a route render is never blocked.
    startTransition(() => {
      setShowHistory(null);
      setShowEditSite(false);
      setShowFilterDrawer(false);
      setShowAddGenerator(false);
      setShowImportGenerator(false);
      setShowGeneratorExport(false);
      setGeneratorExportWithoutInvoices(false);
      setIsEditingEquipment(false);
      setSelected(null);
      setIsLoadingDetail(currentRoute.equipmentId !== null);
    });

    if (currentRoute.siteId) {
      startTransition(() => {
        setSiteContext((current) =>
          current?.id === currentRoute.siteId ? current : null,
        );
        if (wasSiteId !== currentRoute.siteId) {
          setIsLoading(true);
          setResult(null);
          setFilters({
            ...initialFilters,
            category: "",
            project_id: String(currentRoute.siteId),
          });
        }
      });
      getSite(currentRoute.siteId)
        .then((site) => {
          if (!cancelled) setSiteContext(site);
        })
        .catch(() => {
          if (!cancelled) {
            setError(fr.directory.loadError);
            navigate("/sites", true);
          }
        });
    } else {
      startTransition(() => {
        setSiteContext(null);
        if (wasSiteId !== null) {
          setIsLoading(true);
          setResult(null);
          setSearch("");
          setFilters({
            ...initialFilters,
            ...qualityFiltersFromSearch(filterQuery),
            category: currentCategory === "all" ? "" : currentCategory,
          });
        } else if (
          wasAssetCategory !== currentCategory ||
          filterQueryChanged
        ) {
          setIsLoading(true);
          setResult(null);
          if (filterQueryChanged) setSearch("");
          setFilters((current) => ({
            ...current,
            ...(filterQueryChanged
              ? qualityFiltersFromSearch(filterQuery)
              : {}),
            category: currentCategory === "all" ? "" : currentCategory,
            page: 1,
          }));
        }
      });
    }

    if (currentRoute.equipmentId) {
      getEquipmentItem(currentRoute.equipmentId)
        .then((equipment) => {
          if (!cancelled) setSelected(equipment);
        })
        .catch(() => {
          if (!cancelled) setError(fr.equipment.detailError);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingDetail(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [filterQuery, pathname, user.permissions.manage_sites, user.features.subcontracts, user.site_scope]);

  function navigate(path: string, replace = false) {
    const nextUrl = new URL(path, window.location.origin);
    const nextPath = `${nextUrl.pathname}${nextUrl.search}`;
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (currentPath === nextPath) return;
    if (replace) {
      window.history.replaceState(window.history.state, "", nextPath);
    } else {
      window.history.pushState(
        { hourieWorkspace: true, hourieHasPrevious: true },
        "",
        nextPath,
      );
    }
    setPathname(nextUrl.pathname);
    setFilterQuery(nextUrl.search);
  }

  function clearQualityFilterQuery() {
    if (window.location.search === "") return;

    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
    previousFilterQuery.current = "";
    setFilterQuery("");
  }

  function navigateSection(section: WorkspaceRoute["section"]) {
    navigate(
      section === "catalogs"
        ? "/settings"
        : section === "assets"
          ? "/assets"
          : section === "generators"
            ? "/assets/generator"
            : `/${section}`,
    );
  }

  function closeEquipment() {
    const historyState = window.history.state as {
      hourieHasPrevious?: boolean;
    } | null;

    // Opening a detail pushes its URL after the inventory URL. Going back
    // removes that detail step instead of adding a second inventory entry,
    // which would make the breadcrumb Back button reopen the detail panel.
    if (historyState?.hourieHasPrevious) {
      window.history.back();
      return;
    }

    const inventoryPath = route.siteId
        ? `/sites/${route.siteId}`
        : route.section === "assets"
          ? `/assets/${route.assetCategory}`
          : "/assets/generator";

    navigate(`${inventoryPath}${window.location.search}`, true);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (filters.q !== search) {
        setIsLoading(true);
        setError(null);
        setFilters((current) => ({ ...current, q: search, page: 1 }));
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [filters.q, search]);

  useEffect(() => {
    let cancelled = false;

    getEquipmentFilterOptions()
      .then((filterOptions) => {
        if (!cancelled) {
          setOptions(filterOptions);
        }
      })
      .catch(() => {
        if (!cancelled) setError(fr.equipment.loadError);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!usesInventory) {
      return;
    }
    let cancelled = false;

    getEquipment(filters, needsCategoryCounts)
      .then((equipmentResult) => {
        if (!cancelled) {
          setResult(equipmentResult);
          setFilteredCategoryCounts(
            needsCategoryCounts
              ? (equipmentResult.category_counts ?? {})
              : null,
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(fr.equipment.loadError);
          setFilteredCategoryCounts(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, needsCategoryCounts, refreshToken, usesInventory]);

  function refreshInventory() {
    setIsLoading(true);
    setError(null);
    setRefreshToken((current) => current + 1);
    refreshFilterOptions();
  }

  function refreshFilterOptions() {
    getEquipmentFilterOptions()
      .then(setOptions)
      .catch(() => setError(fr.equipment.loadError));
  }

  async function exportGenerators(selectedFields: string[]) {
    setIsExportingGenerators(true);
    setGeneratorExportError(null);
    try {
      const exportFields = assetExportFields("generator");
      const generators = await getAllEquipment({
        ...filters,
        category: "generator",
        without_invoice: generatorExportWithoutInvoices ? "1" : "",
      });
      downloadGeneratorInventoryExcel(
        generators,
        exportFields,
        selectedFields,
        language,
        generatorExportWithoutInvoices
          ? "generateurs-sans-facture"
          : "inventaire-generator",
        options?.catalogs,
      );
      setShowGeneratorExport(false);
    } catch {
      setGeneratorExportError(fr.assets.exportError);
    } finally {
      setIsExportingGenerators(false);
    }
  }

  function updateFilter(name: keyof EquipmentFilters, value: string) {
    if (qualityFilterKeys.includes(name)) {
      const parameters = new URLSearchParams(window.location.search);
      if (value === "") parameters.delete(name);
      else parameters.set(name, value);
      const search = parameters.toString();
      const nextQuery = search === "" ? "" : `?${search}`;
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${nextQuery}`,
      );
      previousFilterQuery.current = nextQuery;
      setFilterQuery(nextQuery);
    }
    setIsLoading(true);
    setError(null);
    setFilters((current) => ({ ...current, [name]: value, page: 1 }));
  }

  function updateProjectFilter(projectId: string) {
    setIsLoading(true);
    setError(null);
    setFilters((current) => ({
      ...current,
      project_id: projectId,
      location_id: "",
      page: 1,
    }));
  }

  function changePage(page: number) {
    setIsLoading(true);
    setError(null);
    setFilters((current) => ({ ...current, page }));
  }

  function openEquipment(id: number) {
    const detailPath = route.siteId
        ? `/sites/${route.siteId}/generators/${id}`
        : route.section === "assets"
          ? `/assets/${route.assetCategory}/${id}`
          : `/assets/generator/${id}`;

    navigate(`${detailPath}${window.location.search}`);
  }

  const isSiteView = siteContext !== null;
  const hasFilters = Object.entries(filters).some(
    ([key, value]) =>
      ![
        "page",
        "per_page",
        "sort",
        "q",
        ...(!isSiteView ? ["category"] : []),
        ...(isSiteView ? ["project_id"] : []),
      ].includes(key) && value !== "",
  );
  const advancedFilterCount =
    advancedFilterKeys.filter((key) => filters[key] !== "").length +
    (isSiteView && filters.category !== "" ? 1 : 0);
  const physicalLocationOptions = filterableLocationOptions(
    options?.locations ?? [],
    filters.project_id,
  );
  function openSiteInventory(site: Site) {
    setSiteContext(site);
    navigate(`/sites/${site.id}`);
    setSearch("");
    setIsLoading(true);
    setResult(null);
    setFilters({
      ...initialFilters,
      category: "",
      project_id: String(site.id),
    });
  }

  function openSiteInsurance(site: Site) {
    setSiteContext(site);
    navigate(`/sites/${site.id}/insurance`);
  }

  function openSiteBonds(site: Site) {
    setSiteContext(null);
    navigate(`/bonds/sites/${site.id}`);
  }

  function openSitePeople(site: Site) {
    setSiteContext(null);
    navigate(`/people/sites/${site.id}`);
  }

  async function removeSelectedEquipment() {
    if (
      !selected ||
      !window.confirm(
        selected.category.code === "generator"
          ? fr.equipment.deleteConfirmation
          : fr.assets.deleteConfirmation,
      )
    )
      return;

    try {
      await deleteEquipment(selected.id);
      closeEquipment();
      refreshInventory();
    } catch {
      setError(fr.common.deleteError);
    }
  }

  if (route.siteId && siteContext?.id !== route.siteId) {
    return (
      <main className="session-loading" aria-live="polite">
        <LoadingSpinner label={fr.common.loading} />
      </main>
    );
  }

  return (
    <div className="workspace-shell">
      <WorkspaceSidebar
        activeSection={activeSection}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={(path) => navigate(path)}
        showSubcontracts={user.features.subcontracts}
        onlyAssets={user.site_scope !== null}
      />

      <div className="app-main">
      <WorkspaceHeader
        user={user}
        language={language}
        activeSection={activeSection}
        onToggleLanguage={onToggleLanguage}
        onNavigateSettings={() => navigateSection("catalogs")}
        onLogout={onLogout}
        isLoggingOut={isLoggingOut}
        isSidebarOpen={isSidebarOpen}
        onOpenSidebar={() => setIsSidebarOpen(true)}
      />

      <div className="workspace-layout">
        {activeSection === "dashboard" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <DashboardPage onNavigate={(path) => navigate(path)} />
          </Suspense>
        ) : activeSection === "generators" ? (
          <main className="equipment-page">
            {isSiteView && (
              <nav
                className="breadcrumbs"
                aria-label={fr.navigation.breadcrumbs}
              >
                <button
                  type="button"
                  onClick={() => navigateSection("generators")}
                >
                  {fr.equipment.section}
                </button>
                <span aria-hidden="true">/</span>
                <button type="button" onClick={() => navigateSection("sites")}>
                  {fr.directory.sites}
                </button>
                <span aria-hidden="true">/</span>
                <strong aria-current="page">{siteContext.name}</strong>
              </nav>
            )}
            <section className="page-heading">
              <div>
                {!isSiteView && (
                  <p className="section-label">{fr.navigation.assets}</p>
                )}
                {isSiteView ? (
                  <div className="site-page-title-row">
                    <button
                      className="table-refresh-button"
                      type="button"
                      onClick={() => navigateSection("sites")}
                    >
                      <ActionIcon name="collapse" />
                      <span>{fr.navigation.sites}</span>
                    </button>
                    <h1>{siteContext.name}</h1>
                  </div>
                ) : (
                  <h1>{fr.equipment.title}</h1>
                )}
                {(!isSiteView || siteContext?.address) && (
                  <p>
                    {isSiteView ? siteContext?.address : fr.equipment.subtitle}
                  </p>
                )}
              </div>
              <div className="heading-actions">
                {isSiteView && (
                  <button
                    className="table-refresh-button"
                    type="button"
                    onClick={() => setShowHistory("site")}
                  >
                    <ActionIcon name="history" />
                    <span>{fr.audit.button}</span>
                  </button>
                )}
                {isSiteView && user.permissions.manage_sites && (
                  <button
                    className="table-refresh-button"
                    type="button"
                    onClick={() => setShowEditSite(true)}
                  >
                    <ActionIcon name="edit" />
                    <span>{fr.common.edit}</span>
                  </button>
                )}
                {!isSiteView && user.permissions.create_equipment && (
                  <button
                    className="table-refresh-button import-excel-action"
                    type="button"
                    onClick={() => setShowImportGenerator(true)}
                  >
                    <ActionIcon name="upload" />
                    <span>{fr.equipment.importExcel}</span>
                  </button>
                )}
                <TotalCount
                  value={result?.meta.total}
                  label={fr.equipment.items}
                  loading={isLoading}
                />
              </div>
            </section>

            {(error || logoutError) && (
              <div className="form-alert" role="alert">
                {error ?? logoutError}
              </div>
            )}

            {showAddGenerator && options && (
              <EquipmentCreationPanel
                eyebrow={fr.equipment.section}
                title={fr.equipment.addGenerator}
                action={
                  <button
                    className="primary-button"
                    type="submit"
                    form="create-generator-form"
                  >
                    {fr.common.save}
                  </button>
                }
                onClose={() => setShowAddGenerator(false)}
              >
                <AddGeneratorForm
                  formId="create-generator-form"
                  options={options}
                  initialProjectId={siteContext?.id}
                  onCreated={(equipment) => {
                    setShowAddGenerator(false);
                    openEquipment(equipment.id);
                    setFilters((current) => ({ ...current, page: 1 }));
                    refreshInventory();
                  }}
                />
              </EquipmentCreationPanel>
            )}
            {showImportGenerator && (
              <Modal
                title={fr.equipment.importTitle}
                onClose={() => setShowImportGenerator(false)}
              >
                <ImportGeneratorForm
                  onClose={() => setShowImportGenerator(false)}
                  onImported={() => {
                    refreshInventory();
                    refreshFilterOptions();
                  }}
                />
              </Modal>
            )}
            {showEditSite && siteContext && (
              <Modal
                title={fr.directory.editSite}
                size="wide"
                onClose={() => setShowEditSite(false)}
              >
                <SiteEditForm
                  site={siteContext}
                  catalogs={options?.catalogs}
                  employees={options?.employees ?? []}
                  onSaved={(site) => {
                    setSiteContext(site);
                    setShowEditSite(false);
                    refreshFilterOptions();
                    refreshInventory();
                  }}
                />
              </Modal>
            )}

            <section
              className="inventory-panel"
              aria-label={fr.equipment.title}
            >
              <div className="filter-bar">
                <SearchField
                  id="equipment-search"
                  label={fr.equipment.search}
                  value={search}
                  onChange={setSearch}
                  placeholder={fr.equipment.searchPlaceholder}
                />
                <div className="filter-toolbar-actions">
                  <FilterToggleButton
                    label={fr.equipment.filters}
                    active={showFilterDrawer}
                    count={hasFilters ? advancedFilterCount || 1 : 0}
                    onClick={() => setShowFilterDrawer(true)}
                  />
                  <button
                    className="table-refresh-button import-excel-action"
                    type="button"
                    onClick={() => {
                      setGeneratorExportError(null);
                      setGeneratorExportWithoutInvoices(false);
                      setShowGeneratorExport(true);
                    }}
                  >
                    <ActionIcon name="download" />
                    <span>{fr.assets.exportExcel}</span>
                  </button>
                  {!isSiteView && (
                    <button
                      className="table-refresh-button import-excel-action"
                      type="button"
                      onClick={() => {
                        setGeneratorExportError(null);
                        setGeneratorExportWithoutInvoices(true);
                        setShowGeneratorExport(true);
                      }}
                    >
                      <ActionIcon name="invoice" />
                      <span>{fr.equipment.exportWithoutInvoices}</span>
                    </button>
                  )}
                  {user.permissions.create_equipment && (
                    <ToolbarIconButton
                      icon="add"
                      label={fr.equipment.addGenerator}
                      onClick={() => setShowAddGenerator(true)}
                    />
                  )}
                  <ToolbarIconButton
                    icon="refresh"
                    label={fr.common.refresh}
                    onClick={refreshInventory}
                  />
                  <ClearFiltersButton
                    count={hasFilters ? 1 : 0}
                    onClear={() => {
                      setIsLoading(true);
                      setError(null);
                      setFilters({
                        ...initialFilters,
                        q: search,
                        category: isSiteView ? "" : "generator",
                        project_id: isSiteView ? String(siteContext?.id) : "",
                      });
                    }}
                  />
                </div>
              </div>

              <EquipmentInventoryTable
                result={result}
                isLoading={isLoading}
                options={options}
                mixedCategories={isSiteView}
                language={language}
                onOpenEquipment={openEquipment}
                onChangePage={changePage}
              />
            </section>
            {showGeneratorExport && (
              <AssetExportDialog
                title={generatorExportWithoutInvoices
                  ? fr.equipment.withoutInvoices
                  : fr.navigation.generators}
                language={language}
                fields={assetExportFields("generator")}
                defaultFields={defaultAssetExportFields("generator")}
                isExporting={isExportingGenerators}
                error={generatorExportError}
                scopeOption={{
                  label: fr.equipment.onlyWithoutInvoices,
                  checked: generatorExportWithoutInvoices,
                  onChange: setGeneratorExportWithoutInvoices,
                }}
                onClose={() => {
                  if (!isExportingGenerators) setShowGeneratorExport(false);
                }}
                onExport={(selectedFields) => void exportGenerators(selectedFields)}
              />
            )}
            {showFilterDrawer && (
              <EquipmentFilterDrawer
                filters={filters}
                options={options}
                isSiteView={isSiteView}
                physicalLocationOptions={physicalLocationOptions}
                onChange={updateFilter}
                onProjectChange={updateProjectFilter}
                onClose={() => setShowFilterDrawer(false)}
              />
            )}
          </main>
        ) : isSiteView &&
          route.section === "sites" &&
          route.siteView === "insurance" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <InsurancePage
              key={`site-${siteContext.id}`}
              initialSiteId={siteContext.id}
            />
          </Suspense>
        ) : isSiteView ? (
          <AssetInventoryView
            category="all"
            language={language}
            options={options}
            filters={filters}
            search={search}
            result={result}
            isLoading={isLoading}
            error={error}
            canManage={user.permissions.create_equipment}
            fixedProject
            categoryCounts={filteredCategoryCounts ?? undefined}
            onSearchChange={setSearch}
            onFilterChange={updateFilter}
            onRefresh={refreshInventory}
            onPageChange={changePage}
            onOpen={openEquipment}
            onCreated={(equipment) => {
              refreshInventory();
              openEquipment(equipment.id);
            }}
            onClearFilters={() => {
              clearQualityFilterQuery();
              setIsLoading(true);
              setError(null);
              setFilters({
                ...initialFilters,
                q: search,
                category: filters.category,
                project_id: String(siteContext.id),
              });
            }}
            onCategorySelect={(selectedCategory) => {
              setIsLoading(true);
              setError(null);
              setFilters((current) => ({
                ...current,
                category: selectedCategory === "all" ? "" : selectedCategory,
                page: 1,
              }));
            }}
          />
        ) : activeSection === "assets" ? (
          <AssetInventoryView
            category={route.assetCategory}
            language={language}
            options={options}
            filters={filters}
            search={search}
            result={result}
            isLoading={isLoading}
            error={error}
            canManage={user.permissions.create_equipment}
            categoryCounts={filteredCategoryCounts ?? undefined}
            onSearchChange={setSearch}
            onFilterChange={updateFilter}
            onRefresh={refreshInventory}
            onPageChange={changePage}
            onOpen={openEquipment}
            onCreated={(equipment) => {
              refreshInventory();
              openEquipment(equipment.id);
            }}
            onClearFilters={() => {
              clearQualityFilterQuery();
              setIsLoading(true);
              setError(null);
              setFilters({
                ...initialFilters,
                q: search,
                category:
                  route.assetCategory === "all"
                    ? filters.category
                    : route.assetCategory,
              });
            }}
            onCategorySelect={(selectedCategory) => {
              setIsLoading(true);
              setError(null);
              setFilters((current) => ({
                ...current,
                category: selectedCategory === "all" ? "" : selectedCategory,
                page: 1,
              }));
            }}
          />
        ) : activeSection === "insurance" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <InsurancePage
              key={
                route.section === "insurance"
                  ? `${route.insuranceProjectId ?? "all"}-${route.insurancePolicyId ?? "none"}`
                  : "all"
              }
              initialSiteId={
                route.section === "insurance" ? route.insuranceProjectId : null
              }
              initialPolicyId={
                route.section === "insurance" ? route.insurancePolicyId : null
              }
              relatedEquipmentContext={{ user, language, options }}
              canManage={user.permissions.manage_sites}
            />
          </Suspense>
        ) : activeSection === "bonds" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <BondsPage
              initialSiteId={route.section === "bonds" ? route.bondProjectId : null}
              canManage={user.permissions.manage_sites}
            />
          </Suspense>
        ) : activeSection === "temporary-admissions" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <TemporaryAdmissionsPage
              canManage={user.permissions.manage_temporary_admissions}
              initialAdmissionId={route.temporaryAdmissionId}
              relatedEquipmentContext={{ user, language, options }}
            />
          </Suspense>
        ) : activeSection === "subcontracts" && user.features.subcontracts ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <SubcontractsPage
              canManage={user.permissions.manage_subcontracts}
              projects={options?.projects ?? []}
              initialSubcontractId={route.section === "subcontracts" ? route.subcontractId : null}
              onSelect={(id) => navigate(id ? `/subcontracts/${id}` : "/subcontracts", true)}
            />
          </Suspense>
        ) : activeSection === "breakdowns" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <BreakdownsPage
              canReport={user.permissions.manage_maintenance}
              canRepair={user.permissions.manage_maintenance && user.site_scope === null}
              options={options}
              initialBreakdownId={route.section === "breakdowns" ? route.breakdownId : null}
              onSelect={(id) => navigate(id ? `/breakdowns/${id}` : "/breakdowns", true)}
              relatedEquipmentContext={{ user, language, options }}
            />
          </Suspense>
        ) : activeSection === "maintenance" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <MaintenancePage relatedEquipmentContext={{ user, language, options }} />
          </Suspense>
        ) : activeSection === "transfers" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <TransfersPage
              key={filterQuery}
              canManage={user.permissions.transfer_equipment}
              options={options}
              initialTransferId={route.section === "transfers" ? route.transferId : null}
              initialEquipmentId={Number(new URLSearchParams(filterQuery).get("equipment")) || null}
              onSelect={(id) => navigate(`/transfers${id ? `/${id}` : ""}${filterQuery}`, true)}
              relatedEquipmentContext={{ user, language, options }}
            />
          </Suspense>
        ) : activeSection === "purchase-orders" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <PurchaseOrdersPage
              defaultPreparedBy={user.name}
              canManage={user.permissions.manage_purchase_orders}
              projects={options?.projects ?? []}
              linkSubcontractMaterials={user.features.subcontracts}
            />
          </Suspense>
        ) : activeSection === "sites" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <SitesPage
              canAdd={user.permissions.manage_sites}
              catalogs={options?.catalogs}
              employees={options?.employees}
              onOpenSite={openSiteInventory}
              onOpenInsurance={openSiteInsurance}
              onOpenBonds={openSiteBonds}
              onOpenPeople={openSitePeople}
            />
          </Suspense>
        ) : activeSection === "catalogs" ? (
          <Suspense fallback={<FeaturePageLoading />}>
            <SettingsPage onChanged={refreshFilterOptions} />
          </Suspense>
        ) : (
          <Suspense fallback={<FeaturePageLoading />}>
            <PeoplePage
              canAdd={user.permissions.manage_users}
              initialProjectId={route.section === "people" ? route.peopleProjectId : null}
              canManageManagerAccounts={user.permissions.manage_manager_accounts}
              currentUserId={user.id}
              catalogs={options?.catalogs}
              projects={options?.projects}
              companyLocations={options?.locations.filter(
                (location) =>
                  location.project_id === null &&
                  location.location_type === "company_location",
              )}
              relatedEquipmentContext={{ user, language, options }}
            />
          </Suspense>
        )}
      </div>
      </div>

      {(activeSection === "generators" ||
        activeSection === "assets" ||
        isSiteView) && (
        <EquipmentDetailPanel
          user={user}
          language={language}
          selected={selected}
          options={options}
          isLoadingDetail={isLoadingDetail}
          isEditingEquipment={isEditingEquipment}
          onClose={closeEquipment}
          onDelete={removeSelectedEquipment}
          onEditingChange={setIsEditingEquipment}
          onChanged={(equipment) => {
            setSelected(equipment);
            refreshInventory();
          }}
          onRefreshSelected={async () => {
            if (selected) setSelected(await getEquipmentItem(selected.id));
          }}
          onMaintenanceChanged={async () => {
            if (selected) setSelected(await getEquipmentItem(selected.id));
          }}
        />
      )}
      {showHistory && (
        <Modal title={fr.audit.title} onClose={() => setShowHistory(null)}>
          {showHistory === "equipment" ? (
            selected && selected.changes.length > 0 ? (
              <div className="audit-list audit-modal-list">
                {selected.changes.map((change) => (
                  <article key={change.id}>
                    <span className="audit-dot" aria-hidden="true" />
                    <div>
                      <strong>
                        {equipmentAuditLabel(
                          change.type,
                          selected.category.code,
                          language,
                        )}
                      </strong>
                      <p>
                        {fr.audit.by(change.actor?.name ?? fr.audit.system)} ·{" "}
                        <time dateTime={change.occurred_at}>
                          {formatDateTime(change.occurred_at)}
                        </time>
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon="history"
                title={fr.audit.empty}
                description={operationPhrase("Les modifications de cet actif apparaîtront ici.")}
              />
            )
          ) : siteContext?.changes?.length ? (
            <div className="audit-list audit-modal-list">
              {siteContext.changes.map((change) => (
                <article key={change.id}>
                  <span className="audit-dot" aria-hidden="true" />
                  <div>
                    <strong>{fr.audit.siteActions[change.action]}</strong>
                    <p>
                      {fr.audit.by(change.actor?.name ?? fr.audit.system)} ·{" "}
                      <time dateTime={change.occurred_at}>
                        {formatDateTime(change.occurred_at)}
                      </time>
                    </p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon="history"
              title={fr.audit.empty}
              description={operationPhrase("Les modifications de ce chantier apparaîtront ici.")}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
