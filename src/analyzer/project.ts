import { parseFile, type FileModule, type Ref } from './parseFile'
import type { ComponentDef, Flow, JsxNode, ParseIssue, SourceFile, TreeNode } from './types'

export interface Project {
  /** Components that can be drawn; those not used elsewhere come first. */
  components: ComponentDef[]
  rootIds: Set<string>
  issues: ParseIssue[]
  resolve: (file: string, name: string) => ComponentDef | undefined
}

const EXTENSIONS = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js']
export const MAX_NODES = 2000

function joinPath(fromFile: string, relative: string): string {
  const parts = fromFile.split('/').slice(0, -1)
  for (const part of relative.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.' && part !== '') parts.push(part)
  }
  return parts.join('/')
}

export function analyzeProject(files: SourceFile[]): Project {
  const modules = new Map<string, FileModule>()
  const issues: ParseIssue[] = []
  for (const file of files) {
    try {
      modules.set(file.path, parseFile(file))
    } catch (error) {
      issues.push({ file: file.path, message: error instanceof Error ? error.message : String(error) })
    }
  }

  function findModule(from: string, source: string): FileModule | undefined {
    const candidates = (base: string) =>
      // TypeScript ESM projects write './X.js' and mean X.tsx.
      [base, base.replace(/\.jsx?$/, '')].flatMap((b) => EXTENSIONS.map((ext) => b + ext))
    if (source.startsWith('.')) {
      for (const path of candidates(joinPath(from, source))) {
        const found = modules.get(path)
        if (found) return found
      }
      return undefined
    }
    // Aliased paths such as '@/components/X': match against the end of the file path.
    const alias = source.match(/^[@~]\/(.+)$/)
    if (!alias) return undefined
    for (const path of candidates(alias[1])) {
      for (const mod of modules.values()) {
        if (mod.path === path || mod.path.endsWith(`/${path}`)) return mod
      }
    }
    return undefined
  }

  function follow(mod: FileModule, ref: Ref, seen: Set<string>): ComponentDef | undefined {
    if (!ref.source) return lookup(mod, ref.name, seen)
    const target = findModule(mod.path, ref.source)
    return target && lookupExport(target, ref.name, seen)
  }

  function lookup(mod: FileModule, name: string, seen: Set<string>): ComponentDef | undefined {
    const key = `${mod.path}|${name}`
    if (seen.has(key)) return undefined
    seen.add(key)

    const own = mod.components.get(name)
    if (own) return own
    const alias = mod.aliases.get(name)
    if (alias) return follow(mod, alias, seen)

    const dot = name.indexOf('.')
    if (dot === -1) return undefined
    // <UI.Button> (import * as UI) or <Menu.Item> (Menu.Item = ...)
    const member = name.slice(dot + 1)
    const owner = mod.aliases.get(name.slice(0, dot))
    if (!owner?.source) return undefined
    const target = findModule(mod.path, owner.source)
    if (!target) return undefined
    if (owner.name === '*') return lookupExport(target, member, seen)
    const ownerDef = lookupExport(target, owner.name, new Set())
    const ownerModule = ownerDef && modules.get(ownerDef.file)
    return ownerModule && lookup(ownerModule, `${ownerDef.name}.${member}`, seen)
  }

  function lookupExport(mod: FileModule, name: string, seen: Set<string>): ComponentDef | undefined {
    const key = `${mod.path}|export|${name}`
    if (seen.has(key)) return undefined
    seen.add(key)
    const ref = mod.exports.get(name)
    if (ref) return follow(mod, ref, seen)
    if (name === 'default') return undefined
    for (const source of mod.starExports) {
      const target = findModule(mod.path, source)
      const found = target && lookupExport(target, name, seen)
      if (found) return found
    }
    return undefined
  }

  const resolve = (file: string, name: string) => {
    const mod = modules.get(file)
    return mod && lookup(mod, name, new Set())
  }

  const all = [...modules.values()].flatMap((m) => [...m.components.values()])
  const used = new Set<string>()
  for (const def of all) {
    const visit = (node: JsxNode) => {
      const target = node.kind === 'tag' ? resolve(node.file, node.name) : undefined
      if (target && target !== def) used.add(target.id)
      node.children.forEach(visit)
    }
    def.jsx.forEach(visit)
  }
  // PascalCase functions that produce no JSX and are never used are not components.
  const components = all.filter((d) => d.jsx.length > 0 || used.has(d.id))
  const rootIds = new Set(components.filter((d) => !used.has(d.id)).map((d) => d.id))
  const rank = (d: ComponentDef) => (rootIds.has(d.id) ? 0 : 2) + (d.name === 'App' ? 0 : 1)
  components.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))

  return { components, rootIds, issues, resolve }
}

const mergeFlow = (outer: Flow, inner: Flow): Flow => ({
  conditional: outer.conditional || inner.conditional,
  list: outer.list || inner.list,
  viaProp: inner.viaProp ?? outer.viaProp,
})

/** Starts at the root component and expands every component it uses with its own contents. */
export function buildTree(project: Project, root: ComponentDef): { tree: TreeNode; truncated: boolean } {
  let count = 1
  let truncated = false

  function render(nodes: JsxNode[], stack: string[], passed: TreeNode[], slot: { used: boolean }): TreeNode[] {
    return nodes.flatMap((node): TreeNode[] => {
      if (node.kind === 'children') {
        slot.used = true
        return passed.map((child) => ({ ...child, ...mergeFlow(node, child) }))
      }
      const def = project.resolve(node.file, node.name)
      const ownChildren = render(node.children, stack, passed, slot)
      if (!def && /^(React\.)?(Fragment|StrictMode)$/.test(node.name)) {
        return ownChildren.map((child) => ({ ...child, ...mergeFlow(node, child) }))
      }
      if (count >= MAX_NODES) {
        truncated = true
        return []
      }
      count++
      const recursive = Boolean(def && stack.includes(def.id))
      let children = ownChildren
      if (def && !recursive) {
        // JSX passed via props attaches to the component itself; the rest goes where {children} is.
        const viaProps = ownChildren.filter((c) => c.viaProp)
        const inner = ownChildren.filter((c) => !c.viaProp)
        const innerSlot = { used: false }
        const body = render(def.jsx, [...stack, def.id], inner, innerSlot)
        children = [...viaProps, ...body, ...(innerSlot.used ? [] : inner)]
      }
      return [
        {
          id: '',
          kind: def ? 'component' : /^[a-z][^.]*$/.test(node.name) ? 'html' : 'external',
          name: node.name,
          file: node.file,
          line: node.line,
          props: node.props,
          conditional: node.conditional,
          list: node.list,
          viaProp: node.viaProp,
          def,
          recursive,
          children,
        },
      ]
    })
  }

  // If {children} is used twice, the same node sits in two places; copy it and assign ids.
  let total = 0
  const withIds = (node: TreeNode, id: string): TreeNode => {
    total++
    const children: TreeNode[] = []
    node.children.forEach((c, i) => {
      if (total < MAX_NODES) children.push(withIds(c, `${id}.${i}`))
      else truncated = true
    })
    return { ...node, id, children }
  }

  const tree = withIds(
    {
      id: '',
      kind: 'component',
      name: root.name,
      file: root.file,
      line: root.line,
      props: [],
      conditional: false,
      list: false,
      def: root,
      recursive: false,
      children: render(root.jsx, [root.id], [], { used: false }),
    },
    '0',
  )
  return { tree, truncated }
}

/** Removes HTML tags and attaches the components inside them to the parent node. */
export function hideHtml(node: TreeNode): TreeNode {
  const lift = (child: TreeNode): TreeNode[] => {
    const clean = hideHtml(child)
    if (child.kind !== 'html') return [clean]
    return clean.children.map((c) => ({ ...c, ...mergeFlow(child, c) }))
  }
  return { ...node, children: node.children.flatMap(lift) }
}
