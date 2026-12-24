import type { SourceFile } from './analyzer/types'

const MAX_SIZE = 1_000_000
const SKIP_DIR = /(^|\/)(node_modules|dist|build|coverage|\.[^/]+)(\/|$)/
const isSource = (path: string) =>
  /\.[jt]sx?$/.test(path) && !/\.(d|test|spec|stories|config)\.[jt]sx?$/.test(path) && !SKIP_DIR.test(path)

async function read(entries: { path: string; file: File }[]): Promise<SourceFile[]> {
  const wanted = entries.filter(({ path, file }) => isSource(path) && file.size <= MAX_SIZE)
  const files = await Promise.all(wanted.map(async ({ path, file }) => ({ path, code: await file.text() })))
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

export function readFileList(list: FileList): Promise<SourceFile[]> {
  return read([...list].map((file) => ({ path: file.webkitRelativePath || file.name, file })))
}

/** Reads dropped files and folders; never enters folders such as node_modules. */
export async function readDrop(data: DataTransfer): Promise<SourceFile[]> {
  // Entries become invalid once the event ends, so collect them before the first await.
  const roots = [...data.items].map((i) => i.webkitGetAsEntry()).filter((e) => e !== null)
  const found: { path: string; file: File }[] = []

  async function visit(entry: FileSystemEntry): Promise<void> {
    const path = entry.fullPath.replace(/^\//, '')
    if (entry.isFile) {
      if (!isSource(path)) return
      const file = await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail))
      found.push({ path, file })
      return
    }
    if (SKIP_DIR.test(path)) return
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // readEntries returns at most 100 entries per call.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail))
      if (!batch.length) break
      await Promise.all(batch.map(visit))
    }
  }

  await Promise.all(roots.map(visit))
  return read(found)
}
