import type { AppStatus } from '../../../shared/api'

/** The Project's save status: saved, saving, or the save error. */
export function saveStatusText(status: AppStatus | null): string {
  return status?.lastError ? status.lastError : status?.dirty ? 'Saving…' : 'All changes saved'
}

/** The DM Screen's window title (ADR-0033): the Project's name and its save status, or the app's name before one is open. */
export function windowTitle(projectName: string | null, status: AppStatus | null): string {
  return projectName && status ? `${projectName} — ${saveStatusText(status)}` : 'DnD Splitter'
}
