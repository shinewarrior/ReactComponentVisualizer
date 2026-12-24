import type { SourceFile } from './analyzer/types'

/** What the CLI server sends to the page. */
export interface CliProject {
  files: SourceFile[]
  /** Set when the CLI was given a single file: its component becomes the root. */
  entry?: string
}

export const PROJECT_URL = '/api/project'

/** Returns null when the page is not served by the CLI (e.g. `npm run dev`). */
export async function loadCliProject(): Promise<CliProject | null> {
  try {
    const response = await fetch(PROJECT_URL)
    // Vite's dev server answers unknown paths with index.html.
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null
    return (await response.json()) as CliProject
  } catch {
    return null
  }
}
