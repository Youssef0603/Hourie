import {
  isAssetCategoryCode,
  type AssetCategoryCode,
} from "../features/equipment/assetCategories";

export type WorkspaceRoute =
  | { section: "dashboard"; equipmentId: null; siteId: null }
  | { section: "generators"; equipmentId: number | null; siteId: null }
  | {
      section: "assets";
      assetCategory: AssetCategoryCode | "all";
      equipmentId: number | null;
      siteId: null;
    }
  | {
      section: "sites";
      siteView: "assets" | "insurance";
      equipmentId: number | null;
      siteId: number | null;
    }
  | {
      section: "insurance";
      insuranceProjectId: number | null;
      insurancePolicyId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "temporary-admissions";
      temporaryAdmissionId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "people";
      peopleProjectId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "bonds";
      bondProjectId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "catalogs";
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "subcontracts";
      subcontractId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | { section: "maintenance"; equipmentId: null; siteId: null }
  | { section: "breakdowns"; breakdownId: number | null; equipmentId: null; siteId: null }
  | {
      section: "transfers";
      transferId: number | null;
      equipmentId: null;
      siteId: null;
    }
  | {
      section: "purchase-orders";
      equipmentId: null;
      siteId: null;
    };

export function parseWorkspaceRoute(pathname: string): WorkspaceRoute {
  const parts = pathname.split("/").filter(Boolean);
  const id = (value: string | undefined) =>
    value && /^[1-9]\d*$/.test(value) ? Number(value) : null;

  if ((parts[0] === "dashboard" && parts.length === 1) || parts.length === 0)
    return { section: "dashboard", siteId: null, equipmentId: null };

  if (
    parts[0] === "sites" &&
    id(parts[1]) &&
    parts[2] === "insurance" &&
    parts.length === 3
  ) {
    return {
      section: "sites",
      siteView: "insurance",
      siteId: id(parts[1]),
      equipmentId: null,
    };
  }
  if (
    parts[0] === "sites" &&
    id(parts[1]) &&
    (parts.length === 2 ||
      (parts[2] === "generators" && id(parts[3]) && parts.length === 4))
  ) {
    return {
      section: "sites",
      siteView: "assets",
      siteId: id(parts[1]),
      equipmentId: id(parts[3]),
    };
  }
  if (parts[0] === "sites" && parts.length === 1)
    return {
      section: "sites",
      siteView: "assets",
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "generators" &&
    (parts.length === 1 || (id(parts[1]) && parts.length === 2))
  ) {
    return { section: "generators", siteId: null, equipmentId: id(parts[1]) };
  }
  if (parts[0] === "assets" && parts.length === 1)
    return {
      section: "assets",
      assetCategory: "all",
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "assets" &&
    parts[1] === "generator" &&
    (parts.length === 2 || (id(parts[2]) && parts.length === 3))
  ) {
    return { section: "generators", siteId: null, equipmentId: id(parts[2]) };
  }
  if (
    parts[0] === "assets" &&
    (parts[1] === "all" || isAssetCategoryCode(parts[1] ?? "")) &&
    (parts.length === 2 || (id(parts[2]) && parts.length === 3))
  ) {
    return {
      section: "assets",
      assetCategory: parts[1] as AssetCategoryCode | "all",
      siteId: null,
      equipmentId: id(parts[2]),
    };
  }
  if (
    parts[0] === "people" &&
    parts[1] === "sites" &&
    id(parts[2]) &&
    parts.length === 3
  )
    return {
      section: "people",
      peopleProjectId: id(parts[2]),
      siteId: null,
      equipmentId: null,
    };
  if (parts[0] === "people" && parts.length === 1)
    return {
      section: "people",
      peopleProjectId: null,
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "insurance" &&
    parts[1] === "sites" &&
    id(parts[2]) &&
    parts.length === 3
  )
    return {
      section: "sites",
      siteView: "insurance",
      siteId: id(parts[2]),
      equipmentId: null,
    };
  if (parts[0] === "insurance" && parts.length === 1)
    return {
      section: "insurance",
      insuranceProjectId: null,
      insurancePolicyId: null,
      siteId: null,
      equipmentId: null,
    };
  if (parts[0] === "insurance" && id(parts[1]) && parts.length === 2)
    return {
      section: "insurance",
      insuranceProjectId: null,
      insurancePolicyId: id(parts[1]),
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "bonds" &&
    parts[1] === "sites" &&
    id(parts[2]) &&
    parts.length === 3
  )
    return {
      section: "bonds",
      bondProjectId: id(parts[2]),
      siteId: null,
      equipmentId: null,
    };
  if (parts[0] === "bonds" && parts.length === 1)
    return {
      section: "bonds",
      bondProjectId: null,
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "temporary-admissions" &&
    (parts.length === 1 || (id(parts[1]) && parts.length === 2))
  )
    return {
      section: "temporary-admissions",
      temporaryAdmissionId: id(parts[1]),
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "subcontracts" &&
    (parts.length === 1 || (id(parts[1]) && parts.length === 2))
  )
    return {
      section: "subcontracts",
      subcontractId: id(parts[1]),
      siteId: null,
      equipmentId: null,
    };
  if (
    parts[0] === "transfers" &&
    (parts.length === 1 || (id(parts[1]) && parts.length === 2))
  )
    return {
      section: "transfers",
      transferId: id(parts[1]),
      siteId: null,
      equipmentId: null,
    };
  if (parts[0] === "breakdowns" && (parts.length === 1 || (id(parts[1]) && parts.length === 2)))
    return { section: "breakdowns", breakdownId: id(parts[1]), siteId: null, equipmentId: null };
  if (parts[0] === "maintenance" && parts.length === 1)
    return { section: "maintenance", siteId: null, equipmentId: null };
  if (parts[0] === "settings" && parts.length === 1)
    return { section: "catalogs", siteId: null, equipmentId: null };
  if (
    (parts[0] === "purchase-orders" && parts.length === 1) ||
    // Purchase orders used to live under Documents; old links still open them.
    (parts[0] === "documents" &&
      (parts.length === 1 || (parts[1] === "purchase-orders" && parts.length === 2)))
  )
    return { section: "purchase-orders", siteId: null, equipmentId: null };

  return { section: "dashboard", siteId: null, equipmentId: null };
}

export function workspacePath(route: WorkspaceRoute): string {
  if (route.section === "dashboard") return "/dashboard";
  if (route.section === "sites" && route.siteId)
    return `/sites/${route.siteId}${route.siteView === "insurance" ? "/insurance" : route.equipmentId ? `/generators/${route.equipmentId}` : ""}`;
  if (route.section === "generators")
    return `/assets/generator${route.equipmentId ? `/${route.equipmentId}` : ""}`;
  if (route.section === "assets")
    return `/assets/${route.assetCategory}${route.equipmentId ? `/${route.equipmentId}` : ""}`;
  if (route.section === "catalogs") return "/settings";
  if (route.section === "insurance")
    return route.insurancePolicyId
      ? `/insurance/${route.insurancePolicyId}`
      : route.insuranceProjectId
      ? `/insurance/sites/${route.insuranceProjectId}`
      : "/insurance";
  if (route.section === "bonds")
    return route.bondProjectId
      ? `/bonds/sites/${route.bondProjectId}`
      : "/bonds";
  if (route.section === "temporary-admissions")
    return `/temporary-admissions${route.temporaryAdmissionId ? `/${route.temporaryAdmissionId}` : ""}`;
  if (route.section === "people")
    return route.peopleProjectId
      ? `/people/sites/${route.peopleProjectId}`
      : "/people";
  if (route.section === "breakdowns")
    return `/breakdowns${route.breakdownId ? `/${route.breakdownId}` : ""}`;
  if (route.section === "transfers")
    return `/transfers${route.transferId ? `/${route.transferId}` : ""}`;
  if (route.section === "subcontracts")
    return `/subcontracts${route.subcontractId ? `/${route.subcontractId}` : ""}`;
  return `/${route.section}`;
}
