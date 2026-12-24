#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { name, version } from '../package.json'
import { readProject, resolveTarget } from './project'
import { createAppServer, listen } from './server'

const DEFAULT_PORT = 4870

const HELP = `Usage: ${name} [path] [options]

Shows the render tree of your React components as a diagram in the browser.

  path               Folder or component file to show (default: current folder)

Options:
  -p, --port <port>  Port to use (default: ${DEFAULT_PORT}, or the next free one)
      --no-open      Do not open the browser
  -h, --help         Show this help
  -v, --version      Show the version

Examples:
  npx ${name} src
  npx ${name} src/components/Cart.tsx
`

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]]
  const child = spawn(command as string, args as string[], { stdio: 'ignore', detached: true })
  // The address is printed anyway, so a missing browser is not an error.
  child.on('error', () => {})
  child.unref()
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string', short: 'p' },
      'no-open': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  })
  if (values.help) return void process.stdout.write(HELP)
  if (values.version) return console.log(version)
  if (positionals.length > 1) throw new Error('Only one path can be given')

  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535 || values.port === '') {
    throw new Error(`Invalid port: ${values.port}`)
  }

  const target = await resolveTarget(positionals[0] ?? '.', process.cwd())
  const { files } = await readProject(target)
  if (!files.length) throw new Error(`No .tsx, .jsx, .ts or .js files found in ${target.root}`)

  // Read again on every page load, so refreshing the browser shows the latest code.
  const appDir = fileURLToPath(new URL('./app', import.meta.url))
  const server = createAppServer(appDir, () => readProject(target))
  const url = `http://localhost:${await listen(server, port, values.port === undefined ? 20 : 0)}`

  console.log(`\n  ${files.length} files read from ${target.root}\n  ${url}\n\n  Refresh the page after changing code. Press Ctrl+C to stop.\n`)
  if (!values['no-open']) openBrowser(url)
}

main().catch((error: unknown) => {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
