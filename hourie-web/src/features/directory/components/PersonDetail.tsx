import { fr } from "../../../i18n/fr";
import { workplaceLabel } from "../workplace";
import "./site-assignments.css";
import { DetailIconButton } from "../../../shared/components/DetailIconButton";
import { operationPhrase } from "../../../i18n/operations";
import { formatDate } from "../../../shared/format";
import { ActionIcon } from "../../../shared/components/ActionIcon";
import { EmptyState } from "../../../shared/components/EmptyState";
import { catalogLabel } from "../../equipment/catalogs";
import type { CatalogOption } from "../../equipment/types";
import { EquipmentInsuranceCoverage } from "../../equipment/components/EquipmentCoverageDetails";
import { EquipmentDetailSection } from "../../equipment/components/EquipmentDetailSection";
import type { EmployeeDetails } from "../types";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
function date(value: string | null) {
  return formatDate(value, { fallback: fr.common.notAssigned });
}

export function PersonDetail({
  person,
  catalogs,
  canEdit,
  onEdit,
  onDelete,
  onOpenEquipment,
  onOpenInsurance,
}: {
  person: EmployeeDetails;
  catalogs?: CatalogOption[];
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onOpenEquipment: (equipmentId: number) => void;
  onOpenInsurance?: (policyId: number) => void;
}) {
  const assignments = person.project_assignments ?? [];
  const openAssignments = assignments.filter((assignment) => assignment.ended_on === null);

  return (
    <div className="person-detail">
      {canEdit && (
        <div className="detail-primary-actions person-detail-toolbar">
          <DetailIconButton icon="edit" label={fr.common.edit} onClick={onEdit} />
          <button
            className="danger-button detail-delete-button"
            type="button"
            onClick={onDelete}
            aria-label={fr.directory.deletePerson}
            title={fr.directory.deletePerson}
          >
            <ActionIcon name="delete" />
          </button>
        </div>
      )}
      <section className="person-profile-summary">
        <div className="person-profile-identity">
          <span className="person-profile-avatar">{initials(person.name)}</span>
          <div>
            <h3>{person.name}</h3>
            <p>{catalogLabel(catalogs, "employee_job_title", person.job_title)}</p>
            <small>{person.user ? `@${person.user.username} · ${fr.roles[person.user.role]}` : fr.directory.noSystemAccess}</small>
            {person.user && !person.user.is_active && <span className="person-access-cut">{operationPhrase("Accès coupé : ne peut plus se connecter")}</span>}
          </div>
        </div>
        <dl className="person-profile-facts">
          <div>
            <dt>{fr.directory.phoneNumber}</dt>
            <dd>{person.phone_number ?? fr.common.notAssigned}</dd>
          </div>
          <div>
            <dt>{fr.directory.assignedAssets}</dt>
            <dd>
              {fr.directory.assetCount(person.equipment_in_custody.length)}
            </dd>
          </div>
          <div>
            <dt>{fr.directory.employmentDate}</dt>
            <dd>{date(person.employment_date)}</dd>
          </div>
          <div>
            <dt>{operationPhrase("Date de naissance")}</dt>
            <dd>{date(person.birth_date)}</dd>
          </div>
          <div>
            <dt>{fr.directory.passportNumber}</dt>
            <dd>{person.passport_number ?? fr.common.notAssigned}</dd>
          </div>
          <div>
            <dt>{fr.directory.email}</dt>
            <dd>{person.email ?? fr.common.notAssigned}</dd>
          </div>
          <div>
            <dt>{fr.directory.workplace}</dt>
            {openAssignments.length > 1 ? (
              <dd>
                <ul className="person-current-sites">
                  {openAssignments.map((assignment) => (
                    <li key={assignment.id}>
                      <strong>{assignment.project.name}</strong>
                      <small>
                        {assignment.project_role}
                        {assignment.started_on ? ` · ${operationPhrase("depuis")} ${date(assignment.started_on)}` : ""}
                      </small>
                    </li>
                  ))}
                </ul>
              </dd>
            ) : (
              <dd>{workplaceLabel(person)}</dd>
            )}
          </div>
          {openAssignments.length === 1 && openAssignments[0].started_on && (
            <div>
              <dt>{operationPhrase("Affecté depuis")}</dt>
              <dd>{date(openAssignments[0].started_on)}</dd>
            </div>
          )}
        </dl>
      </section>
      <section className="person-assigned-assets-section">
        <h3><ActionIcon name="specifications" />{fr.directory.assignedEquipment}</h3>
        {person.equipment_in_custody.length > 0 ? (
          <div className="person-assigned-assets-list">
            {person.equipment_in_custody.map((equipment) => {
              const identification = [equipment.brand, equipment.model]
                .filter(Boolean)
                .join(" ");

              return (
                <button
                  className="person-assigned-asset-link"
                  key={equipment.id}
                  type="button"
                  onClick={() => onOpenEquipment(equipment.id)}
                  aria-label={`${identification || fr.common.notProvided} — ${equipment.asset_code}`}
                >
                  <div className="person-assigned-asset-copy">
                    <div>
                      <strong>{identification || fr.common.notProvided}</strong>
                      <span>{equipment.asset_code}</span>
                    </div>
                  </div>
                  <ActionIcon name="expand" />
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            icon="specifications"
            title={fr.directory.noAssignedEquipment}
          />
        )}
      </section>
      {person.health_insurance_policies && <EquipmentDetailSection
        title={operationPhrase("Assurance")}
        icon="invoice"
        defaultOpen={person.health_insurance_policies.length > 0}
      >
        <EquipmentInsuranceCoverage
          policies={person.health_insurance_policies}
          onOpenPolicy={onOpenInsurance}
          emptyTitle={operationPhrase("Aucune assurance santé liée")}
          emptyDescription={operationPhrase("La police apparaîtra ici lorsque cette personne sera ajoutée à une assurance santé groupe.")}
        />
      </EquipmentDetailSection>}
    </div>
  );
}
