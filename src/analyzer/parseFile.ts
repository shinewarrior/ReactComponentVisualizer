import { parse } from '@babel/parser'
import type { ComponentDef, Flow, JsxNode, PropValue, SourceFile } from './types'

/** Babel AST'sine gevşek tipli bakış: yalnızca `type` alanına göre dallanıyoruz. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ast = { type: string; start: number; end: number; [key: string]: any }

/** Bir ismin başka bir yerdeki karşılığı. `source` yoksa aynı dosyadadır. */
export interface Ref {
  name: string
  source?: string
}

export interface FileModule {
  path: string
  components: Map<string, ComponentDef>
  /** Import'lar ve `const B = memo(A)` gibi takma adlar. */
  aliases: Map<string, Ref>
  exports: Map<string, Ref>
  starExports: string[]
}

interface Binding {
  node: Ast
  conditional: boolean
  list: boolean
}

interface Scope {
  vars: Map<string, Binding[]>
  parent?: Scope
}

const NO_FLOW: Flow = { conditional: false, list: false }
const isPascal = (name: string) => /^[A-Z]/.test(name)
const isAst = (v: unknown): v is Ast =>
  typeof v === 'object' && v !== null && typeof (v as Ast).type === 'string'
const isFunction = (n: Ast) =>
  n.type === 'FunctionDeclaration' ||
  n.type === 'FunctionExpression' ||
  n.type === 'ArrowFunctionExpression' ||
  n.type === 'ObjectMethod' ||
  n.type === 'ClassMethod'
const isClass = (n: Ast) => n.type === 'ClassDeclaration' || n.type === 'ClassExpression'

function childNodes(node: Ast): Ast[] {
  const out: Ast[] = []
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key.endsWith('Comments')) continue
    if (Array.isArray(value)) out.push(...value.filter(isAst))
    else if (isAst(value)) out.push(value)
  }
  return out
}

/** `visit` false dönerse alt düğümlere inilmez. */
function walk(node: Ast, visit: (n: Ast) => boolean | void): void {
  if (visit(node) === false) return
  for (const child of childNodes(node)) walk(child, visit)
}

function unwrapTs(node: Ast): Ast {
  let n = node
  while (
    ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(n.type)
  ) {
    n = n.expression
  }
  return n
}

function memberName(node: Ast): string {
  if (node.type === 'Identifier' || node.type === 'JSXIdentifier') return node.name
  if (node.type === 'ThisExpression') return 'this'
  if (node.type === 'JSXNamespacedName') return `${node.namespace.name}:${node.name.name}`
  if (/MemberExpression$/.test(node.type) && !node.computed) {
    return `${memberName(node.object)}.${memberName(node.property)}`
  }
  return ''
}

function defaultNameFor(path: string): string {
  const parts = path.split('/')
  let base = parts.pop()!.replace(/\.[^.]+$/, '')
  if (base === 'index' && parts.length) base = parts.pop()!
  const name = base.replace(/(^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_, __, c: string) => c.toUpperCase())
  return name || 'Default'
}

export function parseFile({ path, code }: SourceFile): FileModule {
  const ast = parse(code, {
    sourceType: 'module',
    plugins: /\.[mc]?ts$/.test(path)
      ? ['typescript', 'decorators']
      : ['jsx', 'typescript', 'decorators'],
  }) as unknown as Ast
  const program: Ast = ast.program

  const mod: FileModule = {
    path,
    components: new Map(),
    aliases: new Map(),
    exports: new Map(),
    starExports: [],
  }
  const lineOf = (n: Ast): number => n.loc?.start.line ?? 1
  const moduleScope: Scope = { vars: new Map() }
  collectVars(program.body, moduleScope, NO_FLOW)

  // --- JSX çıkarma -------------------------------------------------------

  /** Sonsuz döngüyü önler: kendini çağıran yardımcı fonksiyonlar gibi. */
  const active = new Set<Ast>()

  function mark(flow: Flow, extra: Partial<Flow>): Flow {
    return { ...flow, ...extra }
  }

  function evalAll(nodes: (Ast | null)[], scope: Scope, flow: Flow): JsxNode[] {
    return nodes.flatMap((n) => (n ? evalExpr(n, scope, flow) : []))
  }

  function evalBinding(name: string, scope: Scope, flow: Flow): JsxNode[] | undefined {
    for (let s: Scope | undefined = scope; s; s = s.parent) {
      const bindings = s.vars.get(name)
      if (!bindings) continue
      const owner = s
      return bindings.flatMap((b) => {
        if (active.has(b.node)) return []
        active.add(b.node)
        const result = evalExpr(b.node, owner, {
          ...flow,
          conditional: flow.conditional || b.conditional,
          list: flow.list || b.list,
        })
        active.delete(b.node)
        return result
      })
    }
    return undefined
  }

  /** Bir ifadenin üretebileceği tüm JSX düğümlerini döndürür. */
  function evalExpr(input: Ast, scope: Scope, flow: Flow): JsxNode[] {
    const node = unwrapTs(input)
    if (isFunction(node)) return evalFunction(node, scope, flow)

    switch (node.type) {
      case 'JSXElement':
        return [jsxElement(node, scope, flow)]
      case 'JSXFragment':
        return evalAll(node.children, scope, flow)
      case 'JSXExpressionContainer':
      case 'JSXSpreadChild':
      case 'SpreadElement':
        return evalExpr(node.expression ?? node.argument, scope, flow)
      case 'ConditionalExpression':
        return evalAll([node.consequent, node.alternate], scope, mark(flow, { conditional: true }))
      case 'LogicalExpression': {
        const right = evalExpr(node.right, scope, mark(flow, { conditional: true }))
        return node.operator === '&&' ? right : [...evalExpr(node.left, scope, flow), ...right]
      }
      case 'ArrayExpression':
        return evalAll(node.elements, scope, flow)
      case 'ObjectExpression':
        return evalAll(
          node.properties.map((p: Ast) => (p.type === 'ObjectProperty' ? p.value : p.type === 'ObjectMethod' ? p : null)),
          scope,
          flow,
        )
      case 'SequenceExpression':
        return evalExpr(node.expressions.at(-1), scope, flow)
      case 'AwaitExpression':
        return evalExpr(node.argument, scope, flow)
      case 'Identifier':
        return (
          evalBinding(node.name, scope, flow) ??
          (node.name === 'children' ? [childrenSlot(node, flow)] : [])
        )
      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        const name = memberName(node)
        if (name === 'props.children' || name === 'this.props.children') return [childrenSlot(node, flow)]
        return name.startsWith('this.') ? (evalBinding(name, scope, flow) ?? []) : []
      }
      case 'CallExpression':
      case 'OptionalCallExpression':
        return evalCall(node, scope, flow)
      default:
        return []
    }
  }

  function evalCall(node: Ast, scope: Scope, flow: Flow): JsxNode[] {
    const callee = unwrapTs(node.callee)
    const name = memberName(callee)

    if (/^(React\.)?createElement$/.test(name)) return createElementCall(node, scope, flow)
    if (isFunction(callee)) return evalFunction(callee, scope, flow)

    const isMember = /MemberExpression$/.test(callee.type)
    const method = isMember && !callee.computed ? callee.property.name : ''
    const isList = method === 'map' || method === 'flatMap' || name === 'Array.from'
    const args = evalAll(node.arguments, scope, isList ? mark(flow, { list: true }) : flow)

    // renderHeader() / this.renderHeader()
    if (!isMember || name.startsWith('this.')) {
      return [...(name ? (evalBinding(name, scope, flow) ?? []) : []), ...args]
    }
    // rows.map(...).filter(Boolean) zincirinde JSX soldadır; items.map(...)'ta ise items veri.
    return [...evalExpr(callee.object, scope, flow), ...args]
  }

  function evalFunction(fn: Ast, parent: Scope, flow: Flow): JsxNode[] {
    if (fn.body.type !== 'BlockStatement') return evalExpr(fn.body, parent, flow)
    const scope: Scope = { vars: new Map(), parent }
    collectVars(fn.body.body, scope, NO_FLOW)
    return evalReturns(fn.body, scope, flow)
  }

  function evalReturns(node: Ast, scope: Scope, flow: Flow): JsxNode[] {
    if (node.type === 'ReturnStatement') return node.argument ? evalExpr(node.argument, scope, flow) : []
    if (isFunction(node) || isClass(node) || /Expression$/.test(node.type)) return []
    const next =
      node.type === 'IfStatement' || node.type === 'SwitchStatement' || node.type === 'CatchClause'
        ? mark(flow, { conditional: true })
        : flow
    return childNodes(node).flatMap((c) => evalReturns(c, scope, next))
  }

  function childrenSlot(node: Ast, flow: Flow): JsxNode {
    return { ...flow, kind: 'children', name: 'children', file: path, line: lineOf(node), props: [], children: [] }
  }

  function snippet(node: Ast): string {
    const text = code.slice(node.start, node.end).replace(/\s+/g, ' ')
    return text.length > 80 ? `${text.slice(0, 79)}…` : text
  }

  function jsxElement(node: Ast, scope: Scope, flow: Flow): JsxNode {
    const props: PropValue[] = []
    const fromProps: JsxNode[] = []
    for (const attr of node.openingElement.attributes as Ast[]) {
      if (attr.type === 'JSXSpreadAttribute') {
        props.push({ name: `...${snippet(attr.argument)}`, value: '' })
        continue
      }
      const name = memberName(attr.name)
      const value: Ast | null = attr.value
      const inner = value?.type === 'JSXExpressionContainer' ? value.expression : value
      props.push({ name, value: inner ? snippet(inner) : 'true' })
      // Olay işleyicileri render sırasında çalışmaz.
      if (!inner || /^on[A-Z]/.test(name)) continue
      const viaProp = name === 'children' ? undefined : name
      fromProps.push(...evalExpr(inner, scope, { ...NO_FLOW, viaProp }))
    }
    return {
      ...flow,
      kind: 'tag',
      name: memberName(node.openingElement.name),
      file: path,
      line: lineOf(node),
      props,
      children: [...fromProps, ...evalAll(node.children, scope, NO_FLOW)],
    }
  }

  function createElementCall(node: Ast, scope: Scope, flow: Flow): JsxNode[] {
    const [type, propsArg, ...rest] = node.arguments as Ast[]
    if (!type) return []
    const children = evalAll(rest, scope, NO_FLOW)
    const name = type.type === 'StringLiteral' ? type.value : memberName(type)
    if (!name || /^(React\.)?Fragment$/.test(name)) return children
    const props: PropValue[] =
      propsArg?.type === 'ObjectExpression'
        ? propsArg.properties
            .filter((p: Ast) => p.type === 'ObjectProperty' && !p.computed)
            .map((p: Ast) => ({ name: p.key.name ?? String(p.key.value), value: snippet(p.value) }))
        : []
    return [{ ...flow, kind: 'tag', name, file: path, line: lineOf(node), props, children }]
  }

  // --- Bileşen tanımları -------------------------------------------------

  const typeMembers = new Map<string, string[]>()
  const namesOf = (members: Ast[]) =>
    members
      .filter((m) => (m.type === 'TSPropertySignature' || m.type === 'TSMethodSignature') && !m.computed)
      .map((m) => m.key.name ?? String(m.key.value))
  walk(program, (n) => {
    if (n.type === 'TSInterfaceDeclaration') typeMembers.set(n.id.name, namesOf(n.body.body))
    if (n.type === 'TSTypeAliasDeclaration' && n.typeAnnotation.type === 'TSTypeLiteral') {
      typeMembers.set(n.id.name, namesOf(n.typeAnnotation.members))
    }
  })

  function declaredProps(fn: Ast): string[] {
    let param: Ast | undefined = fn.params[0]
    if (param?.type === 'AssignmentPattern') param = param.left as Ast
    if (!param) return []
    if (param.type === 'ObjectPattern') {
      return param.properties.map((p: Ast) =>
        p.type === 'RestElement' ? `...${memberName(p.argument)}` : (p.key.name ?? String(p.key.value)),
      )
    }
    const type: Ast | undefined = param.typeAnnotation?.typeAnnotation
    if (type?.type === 'TSTypeLiteral') return namesOf(type.members)
    if (type?.type === 'TSTypeReference') return typeMembers.get(type.typeName.name) ?? []
    return []
  }

  function hooksIn(fn: Ast): string[] {
    const hooks = new Set<string>()
    walk(fn.body, (n) => {
      if (n.type !== 'CallExpression') return
      const name = memberName(n.callee).replace(/^React\./, '')
      if (/^use([A-Z]\w*)?$/.test(name)) hooks.add(name)
    })
    return [...hooks]
  }

  function addComponent(name: string, node: Ast): void {
    if (mod.components.has(name)) return
    const base = { id: `${path}#${name}`, name, file: path, line: lineOf(node) }
    if (isFunction(node)) {
      const jsx = evalFunction(node, moduleScope, NO_FLOW)
      mod.components.set(name, { ...base, props: declaredProps(node), hooks: hooksIn(node), jsx })
      return
    }
    // Sınıf: metodlar ve alanlar `this.x` olarak erişilebilir.
    const scope: Scope = { vars: new Map(), parent: moduleScope }
    let render: Ast | undefined
    for (const member of node.body.body as Ast[]) {
      const key = member.key?.name
      const value = member.type === 'ClassMethod' ? member : member.value
      if (!key || !value) continue
      if (key === 'render') render = value
      else scope.vars.set(`this.${key}`, [{ node: value, ...NO_FLOW }])
    }
    if (!render || !isFunction(render)) return
    mod.components.set(name, { ...base, props: [], hooks: [], jsx: evalFunction(render, scope, NO_FLOW) })
  }

  /** memo(...), forwardRef(...), connect(...)(X), lazy(() => import(...)) sarmalayıcılarını açar. */
  function registerValue(name: string, input: Ast): boolean {
    const node = unwrapTs(input)
    if (isFunction(node) || isClass(node)) {
      addComponent(name, node)
      return true
    }
    if (node.type === 'Identifier' && isPascal(node.name)) {
      if (node.name !== name) mod.aliases.set(name, { name: node.name })
      return true
    }
    if (node.type !== 'CallExpression') return false
    if (/^(React\.)?(lazy|dynamic)$/.test(memberName(node.callee))) {
      const target = lazyTarget(node)
      if (target) mod.aliases.set(name, target)
      return Boolean(target)
    }
    if (/^(React\.)?createContext$/.test(memberName(node.callee))) return false
    return node.arguments.some((arg: Ast) => registerValue(name, arg))
  }

  function lazyTarget(node: Ast): Ref | undefined {
    let source: string | undefined
    let exported = 'default'
    walk(node, (n) => {
      if (n.type === 'ImportExpression' && n.source.type === 'StringLiteral') source = n.source.value
      if (n.type === 'CallExpression' && n.callee.type === 'Import') source = n.arguments[0]?.value
      if (n.type === 'ObjectProperty' && n.key.name === 'default' && n.value.type === 'MemberExpression') {
        exported = n.value.property.name
      }
    })
    return source ? { source, name: exported } : undefined
  }

  walk(program, (n) => {
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id && isPascal(n.id.name)) {
      addComponent(n.id.name, n)
    } else if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isPascal(n.id.name) && n.init) {
      registerValue(n.id.name, n.init)
    } else if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
      // Menu.Item = MenuItem
      const name = memberName(n.left)
      if (/^[A-Z]\w*\.[A-Z]\w*$/.test(name)) registerValue(name, n.right)
    }
  })

  // --- Import / export ---------------------------------------------------

  for (const stmt of program.body as Ast[]) {
    if (stmt.type === 'ImportDeclaration') {
      for (const spec of stmt.specifiers as Ast[]) {
        const name =
          spec.type === 'ImportDefaultSpecifier'
            ? 'default'
            : spec.type === 'ImportNamespaceSpecifier'
              ? '*'
              : (spec.imported.name ?? spec.imported.value)
        mod.aliases.set(spec.local.name, { source: stmt.source.value, name })
      }
    } else if (stmt.type === 'ExportAllDeclaration') {
      mod.starExports.push(stmt.source.value)
    } else if (stmt.type === 'ExportNamedDeclaration') {
      for (const spec of stmt.specifiers as Ast[]) {
        if (spec.type !== 'ExportSpecifier') continue
        mod.exports.set(spec.exported.name ?? spec.exported.value, {
          name: spec.local.name ?? spec.local.value,
          source: stmt.source?.value,
        })
      }
      const decl: Ast | null = stmt.declaration
      const ids: Ast[] = decl?.type === 'VariableDeclaration' ? decl.declarations.map((d: Ast) => d.id) : [decl?.id]
      for (const id of ids) if (id?.name) mod.exports.set(id.name, { name: id.name })
    } else if (stmt.type === 'ExportDefaultDeclaration') {
      const decl = unwrapTs(stmt.declaration)
      if (decl.type === 'Identifier') mod.exports.set('default', { name: decl.name })
      else if (decl.id?.name) mod.exports.set('default', { name: decl.id.name })
      else {
        let name = defaultNameFor(path)
        if (mod.components.has(name) || mod.aliases.has(name)) name = `${name}Default`
        if (registerValue(name, decl)) mod.exports.set('default', { name })
      }
    }
  }

  return mod
}

/** Bir blokta tanımlanan / atanan değişkenleri, iç fonksiyonlara inmeden toplar. */
function collectVars(nodes: Ast[], scope: Scope, flow: Flow): void {
  const add = (name: string, node: Ast, f: Flow) => {
    const list = scope.vars.get(name) ?? []
    list.push({ node, conditional: f.conditional, list: f.list })
    scope.vars.set(name, list)
  }
  const visit = (n: Ast, f: Flow): void => {
    if (n.type === 'FunctionDeclaration') {
      if (n.id) add(n.id.name, n, f)
      return
    }
    if (isFunction(n) || isClass(n) || n.type.startsWith('JSX')) return
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init) add(n.id.name, n.init, f)
    if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') add(n.left.name, n.right, f)
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
      const { object, property } = n.callee
      if (object.type === 'Identifier' && property.name === 'push') {
        for (const arg of n.arguments) add(object.name, arg, f)
      } else if (property.name === 'forEach' && n.arguments[0] && isFunction(n.arguments[0])) {
        visit(n.arguments[0].body, { ...f, list: true })
        return
      }
    }
    const next = {
      conditional: f.conditional || n.type === 'IfStatement' || n.type === 'SwitchStatement',
      list: f.list || /^(For|While|DoWhile)/.test(n.type),
    }
    for (const child of childNodes(n)) visit(child, next)
  }
  for (const n of nodes) visit(n, flow)
}
