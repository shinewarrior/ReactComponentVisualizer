import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SourceFile } from '../src/analyzer/types'
import type { CliProject } from '../src/cliProject'
import { isSkippedDir, isSource, MAX_FILE_SIZE } from '../src/sourceFilter'

export interface Target {
  root: string
  entry?: string
}

const toPosix = (path: string) => path.split(sep).join('/')

/** A folder is read as is. For a file, the surrounding project is read so its imports resolve. */
export async function resolveTarget(input: string, cwd: string): Promise<Target> {
  const path = resolve(cwd, input)
  const info = await stat(path).catch(() => null)
  if (!info) throw new Error(`Path not found: ${input}`)
  if (info.isDirectory()) return { root: path }
  if (!/\.[jt]sx?$/.test(path)) throw new Error(`Not a .tsx, .jsx, .ts or .js file: ${input}`)

  const fromCwd = relative(cwd, path)
  const outside = fromCwd.startsWith('..') || isAbsolute(fromCwd)
  return outside ? { root: dirname(path), entry: basename(path) } : { root: cwd, entry: toPosix(fromCwd) }
}

export async function readProject({ root, entry }: Target): Promise<CliProject> {
  const paths: string[] = []
  async function visit(dir: string): Promise<void> {
    for (const item of await readdir(join(root, dir), { withFileTypes: true })) {
      const path = dir ? `${dir}/${item.name}` : item.name
      // Symbolic links are neither, so they are not followed.
      if (item.isDirectory() && !isSkippedDir(path)) await visit(path)
      else if (item.isFile() && isSource(path)) paths.push(path)
    }
  }
  await visit('')
  // The requested file counts even if its name would normally be skipped (e.g. *.stories.tsx).
  if (entry && !paths.includes(entry)) paths.push(entry)

  const files: SourceFile[] = []
  for (const path of paths.sort((a, b) => a.localeCompare(b))) {
    const full = join(root, path)
    if ((await stat(full)).size <= MAX_FILE_SIZE) files.push({ path, code: await readFile(full, 'utf8') })
  }
  return { files, entry }
}
