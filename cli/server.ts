import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve, sep } from 'node:path'
import { PROJECT_URL, type CliProject } from '../src/cliProject'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
}

/** Serves the built app and the project's source code, to this computer only. */
export function createAppServer(appDir: string, load: () => Promise<CliProject>): Server {
  const base = resolve(appDir)
  return createServer(async (req, res) => {
    const send = (status: number, type: string, body: string | Buffer) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(body)
    }
    // Stops other websites from reading the source code through DNS rebinding.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, 'text/plain', 'Forbidden')
    if (req.method !== 'GET') return send(405, 'text/plain', 'Method not allowed')

    try {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost')
      if (pathname === PROJECT_URL) {
        return send(200, 'application/json; charset=utf-8', JSON.stringify(await load()))
      }
      const file = join(base, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
      if (!file.startsWith(base + sep)) return send(404, 'text/plain', 'Not found')
      send(200, TYPES[extname(file)] ?? 'application/octet-stream', await readFile(file))
    } catch {
      send(404, 'text/plain', 'Not found')
    }
  })
}

/** Resolves with the port in use. Tries the following ports when `retries` is above zero. */
export function listen(server: Server, port: number, retries: number): Promise<number> {
  return new Promise((ok, fail) => {
    const onError = (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE' && retries > 0) listen(server, port + 1, retries - 1).then(ok, fail)
      else fail(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is already in use`) : error)
    }
    server.once('error', onError)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError)
      ok((server.address() as AddressInfo).port)
    })
  })
}
