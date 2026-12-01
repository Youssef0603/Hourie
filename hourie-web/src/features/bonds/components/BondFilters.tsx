import { FilterDrawer, FilterGroup } from "../../../shared/components/FilterDrawer";
import { SearchableSelect } from "../../../shared/components/SearchableSelect";
import { bondTypeLabel, bondTypeOptions } from "../bondDisplay";
import { operationPhrase } from "../../../i18n/operations";
import type { BondSite as Site, BondStatus, BondType } from "../types";

export function BondFilters({
  sites,
  status,
  type,
  siteId,
  onStatus,
  onType,
  onSite,
  onClose,
}: {
  sites: Site[];
  status: BondStatus | "all";
  type: BondType | "all";
  siteId: string;
  onStatus: (value: BondStatus | "all") => void;
  onType: (value: BondType | "all") => void;
  onSite: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <FilterDrawer section={operationPhrase("Cautions")} onClose={onClose}>
      <FilterGroup>
        <label>
          <span>{operationPhrase("État")}</span>
          <SearchableSelect
            ariaLabel={operationPhrase("État")}
            value={status}
            onChange={(value) => onStatus(value as BondStatus | "all")}
            placeholder={operationPhrase("Tous les états")}
            includeEmpty={false}
            options={[
              { value: "all", label: operationPhrase("Tous les états") },
              { value: "active", label: operationPhrase("Active") },
              { value: "soon", label: operationPhrase("Expire bientôt") },
              { value: "expired", label: operationPhrase("Expirée") },
              { value: "closed", label: operationPhrase("Libérée") },
            ]}
          />
        </label>
        <label>
          <span>{operationPhrase("Type de caution")}</span>
          <SearchableSelect
            ariaLabel={operationPhrase("Type de caution")}
            value={type}
            onChange={(value) => onType(value as BondType | "all")}
            placeholder={operationPhrase("Tous les types")}
            includeEmpty={false}
            options={[
              { value: "all", label: operationPhrase("Tous les types") },
              ...bondTypeOptions.map((option) => ({ ...option, label: bondTypeLabel(option.value) })),
            ]}
          />
        </label>
        <label>
          <span>{operationPhrase("Chantier")}</span>
          <SearchableSelect
            ariaLabel={operationPhrase("Chantier")}
            value={siteId}
            onChange={onSite}
            placeholder={operationPhrase("Tous les chantiers")}
            options={sites.map((site) => ({
              value: String(site.id),
              label: site.name,
            }))}
          />
        </label>
      </FilterGroup>
    </FilterDrawer>
  );
}
