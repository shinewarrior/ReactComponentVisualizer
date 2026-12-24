import { describe, expect, it } from 'vitest'
import { analyzeProject, buildTree, hideHtml, MAX_NODES } from './project'
import type { TreeNode } from './types'

/** Ağacı okunur metne çevirir: ? koşullu, * liste, @prop prop ile gelen, ~ özyinelemeli. */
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
  if (!def) throw new Error(`${root} bulunamadı`)
  const built = buildTree(project, def).tree
  return show(html ? built : hideHtml(built))
}

describe('render akışı', () => {
  it('HTML düğümlerini gösterir veya bileşenleri yukarı taşır', () => {
    const code = `const A = () => <i/>; function App() { return <div><p><A/></p></div> }`
    expect(tree(code, 'App', true)).toBe('App(div(p(A(i))))')
    expect(tree(code)).toBe('App(A)')
  })

  it('koşul ve listeleri işaretler, HTML gizlenince de korur', () => {
    expect(
      tree(`function App() {
        if (x) return <Load/>
        return <ul>{ok && <A/>}{y ? <B/> : <C/>}{items.map(i => <li key={i}><Row/></li>)}</ul>
      }`),
    ).toBe('App(Load? A? B? C? Row*)')
  })

  it('değişkenleri, yardımcı fonksiyonları ve push döngülerini izler', () => {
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

  it('olay işleyicisindeki JSX render edilmiş sayılmaz', () => {
    expect(tree(`function App() { return <Btn onClick={() => open(<Modal/>)}/> }`)).toBe('App(Btn)')
  })

  it('sınıf bileşenlerini ve this.renderX() çağrılarını okur', () => {
    expect(
      tree(`class App extends React.Component { renderTop() { return <Top/> } render() { return <div>{this.renderTop()}</div> } }`),
    ).toBe('App(Top)')
  })

  it('createElement çağrılarını okur', () => {
    expect(tree(`function App() { return React.createElement(Box, null, React.createElement(A)) }`)).toBe('App(Box(A))')
  })
})

describe('bileşen açma', () => {
  it('children öğelerini render edildikleri yere koyar', () => {
    expect(
      tree(`const Panel = ({children}) => <Frame>{children}</Frame>
        const Shell = (props) => <Panel>{props.children}</Panel>
        function App() { return <Shell><Page/></Shell> }`),
    ).toBe('App(Shell(Panel(Frame(Page))))')
  })

  it('prop ile geçirilen JSX için prop adını tutar', () => {
    expect(tree(`function App() { return <Card icon={<Icon/>}><A/></Card> }`)).toBe('App(Card(Icon@icon A))')
  })

  it('özyinelemede durur', () => {
    expect(tree(`function App() { return <ul>{kids.map(k => <App/>)}</ul> }`)).toBe('App(App*~)')
  })

  it('memo, forwardRef ve HOC sarmalayıcılarını açar', () => {
    expect(
      tree(`const A = memo(() => <X/>)
        const B = React.forwardRef(function B(p, ref) { return <Y/> })
        const Base = () => <Z/>
        const C = connect(state)(Base)
        function App() { return <><A/><B/><C/></> }`),
    ).toBe('App(A(X) B(Y) C(Z))')
  })

  it('üstel büyüyen ağaçları sınırlar', () => {
    let code = 'const C0 = () => <b/>;'
    for (let i = 1; i <= 20; i++) code += `const C${i} = () => <><C${i - 1}/><C${i - 1}/></>;`
    const project = analyzeProject([{ path: 'a.tsx', code }])
    const result = buildTree(project, project.components.find((c) => c.name === 'C20')!)
    const size = (n: TreeNode): number => 1 + n.children.reduce((s, c) => s + size(c), 0)
    expect(result.truncated).toBe(true)
    expect(size(result.tree)).toBeLessThanOrEqual(MAX_NODES)
  })
})

describe('dosyalar arası çözümleme', () => {
  it('göreli yol, barrel, alias, namespace ve lazy import çözer', () => {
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

  it('bozuk dosyayı raporlar, diğerlerini okumaya devam eder', () => {
    const project = analyzeProject([
      { path: 'bad.tsx', code: 'function (' },
      { path: 'ok.tsx', code: 'export const Ok = () => <p/>' },
    ])
    expect(project.issues.map((i) => i.file)).toEqual(['bad.tsx'])
    expect(project.components.map((c) => c.name)).toEqual(['Ok'])
  })

  it('tanımlı propları ve hookları çıkarır', () => {
    const { components } = analyzeProject([
      { path: 'a.tsx', code: `interface P { a: string; b?: number } function X(p: P) { useState(0); React.useRef(null); return <p/> }` },
    ])
    expect(components[0].props).toEqual(['a', 'b'])
    expect(components[0].hooks).toEqual(['useState', 'useRef'])
  })
})
