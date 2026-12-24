import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { request, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { readProject, resolveTarget } from './project'
import { createAppServer, listen } from './server'

let dir: string
let server: Server
let port: number

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rcv-'))
  const files = {
    'project/src/App.tsx': 'export const App = () => <p/>',
    'project/src/App.test.tsx': '',
    'project/src/Card.stories.tsx': '',
    'project/src/note.md': '',
    'project/node_modules/lib/index.js': '',
    'project/.next/page.js': '',
    'app/index.html': '<h1>app</h1>',
    'secret.txt': 'secret',
  }
  for (const [path, code] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), code)
  }
  await symlink(join(dir, 'project'), join(dir, 'project/src/loop'), 'junction')
  server = createAppServer(join(dir, 'app'), () => readProject({ root: join(dir, 'project') }))
  port = await listen(server, 0, 0)
})
afterAll(async () => {
  server.close()
  await rm(dir, { recursive: true })
})

/** Raw request: fetch would normalize the path and forbid setting Host. */
const get = (path: string, host = `localhost:${port}`) =>
  new Promise<{ status?: number; body: string }>((ok, fail) => {
    request({ host: '127.0.0.1', port, path, headers: { host } }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => ok({ status: res.statusCode, body }))
    })
      .on('error', fail)
      .end()
  })

it('reads only source files and does not follow links', async () => {
  const { files } = await readProject(await resolveTarget('project', dir))
  expect(files).toEqual([{ path: 'src/App.tsx', code: 'export const App = () => <p/>' }])
})

it('reads the surrounding project for a single file', async () => {
  const cwd = join(dir, 'project')
  expect(await resolveTarget('src/App.tsx', cwd)).toEqual({ root: cwd, entry: 'src/App.tsx' })
  expect(await resolveTarget('../project/src/App.tsx', join(dir, 'app'))).toEqual({ root: join(cwd, 'src'), entry: 'App.tsx' })
  const { files } = await readProject(await resolveTarget('src/Card.stories.tsx', cwd))
  expect(files.map((f) => f.path)).toEqual(['src/App.tsx', 'src/Card.stories.tsx'])
})

it('rejects missing paths and other file types', async () => {
  await expect(resolveTarget('nope', dir)).rejects.toThrow('Path not found')
  await expect(resolveTarget('secret.txt', dir)).rejects.toThrow('Not a .tsx')
})

it('serves the app and the project', async () => {
  expect((await get('/')).body).toBe('<h1>app</h1>')
  expect(JSON.parse((await get('/api/project')).body).files).toHaveLength(1)
})

it('does not serve files outside the app or requests for other hosts', async () => {
  for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%']) {
    const response = await get(path)
    expect(response.status).toBe(404)
    expect(response.body).not.toContain('secret')
  }
  expect((await get('/api/project', 'evil.example')).status).toBe(403)
})

it('moves to another port only when allowed', async () => {
  const other = createAppServer(dir, async () => ({ files: [] }))
  await expect(listen(other, port, 0)).rejects.toThrow('already in use')
  expect(await listen(other, port, 20)).toBeGreaterThan(port)
  other.close()
})
