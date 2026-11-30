/** One site the person works on now, as edited in the form. */
export type SiteAssignmentDraft = {
  key: string;
  project_id: string;
  project_role: string;
  started_on: string;
};

export function newSiteAssignment(): SiteAssignmentDraft {
  return { key: `new-${Math.random().toString(36).slice(2)}`, project_id: "", project_role: "", started_on: "" };
}

/** The payload the API expects: only rows with a site chosen. */
export function siteAssignmentsPayload(rows: SiteAssignmentDraft[]) {
  return rows
    .filter((row) => row.project_id)
    .map((row) => ({
      project_id: Number(row.project_id),
      project_role: row.project_role.trim(),
      started_on: row.started_on || null,
    }));
}
