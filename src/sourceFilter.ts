/** Shared by the browser upload and the CLI, so both pick the same files. */
export const MAX_FILE_SIZE = 1_000_000

const SKIP_DIR = /(^|\/)(node_modules|dist|build|coverage|\.[^/]+)(\/|$)/

export const isSkippedDir = (path: string) => SKIP_DIR.test(path)

export const isSource = (path: string) =>
  /\.[jt]sx?$/.test(path) && !/\.(d|test|spec|stories|config)\.[jt]sx?$/.test(path) && !isSkippedDir(path)
