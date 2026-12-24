import { describe, expect, it } from 'vitest'
import { analyzeProject, buildTree, hideHtml, MAX_NODES } from './project'
import type { TreeNode } from './types'

/** Turns the tree into readable text: ? conditional, * list, @prop passed via prop, ~ recursive. */
function show(node: TreeNode): string {
  const flags = `${node.conditional ? '?' : ''}${node.list ? '*' : ''}${node.viaProp ? `@${node.viaProp}` : ''}${node.recursive ? '~' : ''}`
  const kids = node.children.map(show).join(' ')
  return `${node.name}${flags}${kids ? `(${kids})` : ''}`
}

function tree(files: Record<string, string> | string, root = 'App', html = false): string {
  const map = typeof files === 'string' ? { 'App.tsx': files } : files
  const project = analyzeProject(Object.entries(map).map(([path, code]) => ({ path, code })))
  expect(project.issues).toEqual([])
  const def = project.components.find((c) => c.name === root)
  if (!def) throw new Error(`${root} not found`)
  const built = buildTree(project, def).tree
  return show(html ? built : hideHtml(built))
}

describe('render flow', () => {
  it('shows HTML nodes or lifts the components inside them', () => {
    const code = `const A = () => <i/>; function App() { return <div><p><A/></p></div> }`
    expect(tree(code, 'App', true)).toBe('App(div(p(A(i))))')
    expect(tree(code)).toBe('App(A)')
  })

  it('marks conditions and lists, and keeps the marks when HTML is hidden', () => {
    expect(
      tree(`function App() {
        if (x) return <Load/>
        return <ul>{ok && <A/>}{y ? <B/> : <C/>}{items.map(i => <li key={i}><Row/></li>)}</ul>
      }`),
    ).toBe('App(Load? A? B? C? Row*)')
  })

  it('follows variables, helper functions and push loops', () => {
    expect(
      tree(`function App() {
        const head = <Head/>
        let body; if (a) body = <A/>; else body = <B/>
        const row = (r) => <Row/>
        const cells = []; for (const c of cs) cells.push(<Cell/>)
        function foot() { return <Foot/> }
        return <>{head}{body}{rows.map(row)}{cells}{foot()}</>
      }`),
    ).toBe('App(Head A? B? Row* Cell* Foot)')
  })

  it('does not count JSX in event handlers as rendered', () => {
    expect(tree(`function App() { return <Btn onClick={() => open(<Modal/>)}/> }`)).toBe('App(Btn)')
  })

  it('reads class components and this.renderX() calls', () => {
    expect(
      tree(`class App extends React.Component { renderTop() { return <Top/> } render() { return <div>{this.renderTop()}</div> } }`),
    ).toBe('App(Top)')
  })

  it('reads createElement calls', () => {
    expect(tree(`function App() { return React.createElement(Box, null, React.createElement(A)) }`)).toBe('App(Box(A))')
  })
})

describe('component expansion', () => {
  it('places children where they are rendered', () => {
    expect(
      tree(`const Panel = ({children}) => <Frame>{children}</Frame>
        const Shell = (props) => <Panel>{props.children}</Panel>
        function App() { return <Shell><Page/></Shell> }`),
    ).toBe('App(Shell(Panel(Frame(Page))))')
  })

  it('keeps the prop name for JSX passed through a prop', () => {
    expect(tree(`function App() { return <Card icon={<Icon/>}><A/></Card> }`)).toBe('App(Card(Icon@icon A))')
  })

  it('stops at recursion', () => {
    expect(tree(`function App() { return <ul>{kids.map(k => <App/>)}</ul> }`)).toBe('App(App*~)')
  })

  it('unwraps memo, forwardRef and HOCs', () => {
    expect(
      tree(`const A = memo(() => <X/>)
        const B = React.forwardRef(function B(p, ref) { return <Y/> })
        const Base = () => <Z/>
        const C = connect(state)(Base)
        function App() { return <><A/><B/><C/></> }`),
    ).toBe('App(A(X) B(Y) C(Z))')
  })

  it('limits trees that grow exponentially', () => {
    let code = 'const C0 = () => <b/>;'
    for (let i = 1; i <= 20; i++) code += `const C${i} = () => <><C${i - 1}/><C${i - 1}/></>;`
    const project = analyzeProject([{ path: 'a.tsx', code }])
    const result = buildTree(project, project.components.find((c) => c.name === 'C20')!)
    const size = (n: TreeNode): number => 1 + n.children.reduce((s, c) => s + size(c), 0)
    expect(result.truncated).toBe(true)
    expect(size(result.tree)).toBeLessThanOrEqual(MAX_NODES)
  })
})

describe('cross-file resolution', () => {
  it('resolves relative paths, barrels, aliases, namespaces and lazy imports', () => {
    expect(
      tree({
        'src/App.tsx': `import Home from './pages/Home'
          import { Button as Btn } from './ui'
          import * as UI from './ui'
          import { Card } from '@/ui/Card'
          import { Link } from 'react-router'
          const Late = lazy(() => import('./Late').then(m => ({ default: m.Late })))
          export default function App() { return <><Home/><Btn/><UI.Button/><Card/><Card.Title/><Link/><Late/></> }`,
        'src/pages/Home.tsx': `export default () => <H/>`,
        'src/ui/index.ts': `export * from './Button'`,
        'src/ui/Button.tsx': `export const Button = () => <B/>`,
        'src/ui/Card.tsx': `const Title = () => <T/>; export function Card() { return <C/> }; Card.Title = Title`,
        'src/Late.tsx': `export function Late() { return <L/> }`,
      }),
    ).toBe('App(Home(H) Btn(B) UI.Button(B) Card(C) Card.Title(T) Link Late(L))')
  })

  it('reports a broken file and keeps reading the others', () => {
    const project = analyzeProject([
      { path: 'bad.tsx', code: 'function (' },
      { path: 'ok.tsx', code: 'export const Ok = () => <p/>' },
    ])
    expect(project.issues.map((i) => i.file)).toEqual(['bad.tsx'])
    expect(project.components.map((c) => c.name)).toEqual(['Ok'])
  })

  it('extracts declared props and hooks', () => {
    const { components } = analyzeProject([
      { path: 'a.tsx', code: `interface P { a: string; b?: number } function X(p: P) { useState(0); React.useRef(null); return <p/> }` },
    ])
    expect(components[0].props).toEqual(['a', 'b'])
    expect(components[0].hooks).toEqual(['useState', 'useRef'])
  })
})
