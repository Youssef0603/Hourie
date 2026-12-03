/**
 * Opens another page of the workspace from anywhere (a panel, a nested
 * component) without a full reload: the workspace shell listens to popstate.
 */
export function openWorkspacePath(path: string): void {
  window.history.pushState({ hourieWorkspace: true, hourieHasPrevious: true }, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
