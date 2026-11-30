import { operationPhrase } from "../../../i18n/operations";
import { ActionIcon } from "../../../shared/components/ActionIcon";
import { SearchableSelect } from "../../../shared/components/SearchableSelect";
import type { NamedReference } from "../../equipment/types";
import type { SiteAssignmentDraft } from "../siteAssignments";
import { newSiteAssignment } from "../siteAssignments";
import "./site-assignments.css";

/**
 * The sites a person works on now: one row per site with his role there and
 * the start date. Removing a row ends that assignment today; it stays in the
 * history.
 */
export function SiteAssignmentsEditor({
  rows,
  projects,
  onChange,
}: {
  rows: SiteAssignmentDraft[];
  projects: NamedReference[];
  onChange: (rows: SiteAssignmentDraft[]) => void;
}) {
  const update = (key: string, values: Partial<SiteAssignmentDraft>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...values } : row)));

  return (
    <div className="site-assignments field-wide">
      {rows.map((row, index) => {
        const takenElsewhere = new Set(rows.filter((other) => other.key !== row.key).map((other) => other.project_id));
        return (
          <div className="site-assignment-row" key={row.key}>
            <label>
              <span>{operationPhrase("Chantier")}</span>
              <SearchableSelect
                ariaLabel={`${operationPhrase("Chantier")} ${index + 1}`}
                value={row.project_id}
                onChange={(value) => update(row.key, { project_id: value })}
                placeholder={operationPhrase("Choisir un chantier")}
                includeEmpty={false}
                options={projects
                  .filter((project) => !takenElsewhere.has(String(project.id)))
                  .map((project) => ({ value: String(project.id), label: project.name }))}
              />
            </label>
            <label>
              <span>{operationPhrase("Fonction sur le chantier")}</span>
              <input
                required={Boolean(row.project_id)}
                aria-label={`${operationPhrase("Fonction sur le chantier")} ${index + 1}`}
                value={row.project_role}
                placeholder={operationPhrase("Ex. Ingénieur de chantier")}
                onChange={(event) => update(row.key, { project_role: event.target.value })}
              />
            </label>
            <label>
              <span>{operationPhrase("Début de l’affectation")}</span>
              <input
                type="date"
                aria-label={`${operationPhrase("Début de l’affectation")} ${index + 1}`}
                value={row.started_on}
                onChange={(event) => update(row.key, { started_on: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="site-assignment-remove"
              aria-label={`${operationPhrase("Retirer le chantier")} ${index + 1}`}
              title={operationPhrase("Retirer le chantier")}
              onClick={() => onChange(rows.filter((candidate) => candidate.key !== row.key))}
            >
              <ActionIcon name="delete" />
            </button>
          </div>
        );
      })}
      <button type="button" className="site-assignment-add" onClick={() => onChange([...rows, newSiteAssignment()])}>
        <ActionIcon name="add" />
        {operationPhrase("Ajouter un chantier")}
      </button>
    </div>
  );
}
