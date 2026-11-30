import { fr } from "../../i18n/fr";
import type { Employee } from "./types";

/** Where a person works now: all his current sites, else his internal location. */
export function workplaceLabel(person: Pick<Employee, "current_project" | "current_projects" | "current_company_location">) {
  const sites = person.current_projects?.map((site) => site.name)
    ?? (person.current_project ? [person.current_project.name] : []);
  if (sites.length) return sites.join(", ");
  return person.current_company_location?.name ?? fr.common.notAssigned;
}

/** Whether the person works on the given site now. */
export function worksOnSite(person: Pick<Employee, "current_project" | "current_projects">, siteId: string) {
  const ids = person.current_projects?.map((site) => String(site.id))
    ?? (person.current_project ? [String(person.current_project.id)] : []);
  return ids.includes(siteId);
}
