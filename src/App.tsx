import { useDeferredValue, useMemo, useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { analyzeProject, buildTree, hideHtml, MAX_NODES } from './analyzer/project'
import type { SourceFile, TreeNode } from './analyzer/types'
import type { CliProject } from './cliProject'
import { Details } from './components/Details'
import { Diagram } from './components/Diagram'
import { SourcePanel, type Target } from './components/SourcePanel'
import { downloadSvg } from './exportSvg'
import { LANGUAGES } from './i18n'
import { layoutTree, type Direction } from './layout'
import { readDrop, readFileList } from './readFiles'
import { SAMPLE } from './sample'

function findNode(node: TreeNode, id: string): TreeNode | undefined {
  if (node.id === id) return node
  for (const child of node.children) {
    const found = findNode(child, id)
    if (found) return found
  }
  return undefined
}

export default function App({ project: cli }: { project: CliProject | null }) {
  const { t, i18n } = useTranslation()
  const [files, setFiles] = useState<SourceFile[]>(cli?.files ?? SAMPLE)
  const [activePath, setActivePath] = useState(cli ? (cli.entry ?? cli.files[0]?.path ?? '') : SAMPLE[0].path)
  // Dropped once other files are loaded.
  const [entry, setEntry] = useState(cli?.entry)
  const [target, setTarget] = useState<Target | null>(null)
  const [rootId, setRootId] = useState<string | null>(null)
  const [showHtml, setShowHtml] = useState(false)
  const [direction, setDirection] = useState<Direction>('down')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [problem, setProblem] = useState<'noFiles' | 'readFailed' | null>(null)
  const [loadCount, setLoadCount] = useState(0)
  const content = useRef<SVGGElement>(null)

  const deferredFiles = useDeferredValue(files)
  const project = useMemo(() => analyzeProject(deferredFiles), [deferredFiles])
  const root =
    project.components.find((c) => c.id === rootId) ??
    project.components.find((c) => c.file === entry) ??
    project.components[0]
  const built = useMemo(() => (root ? buildTree(project, root) : null), [project, root])
  const tree = useMemo(() => built && (showHtml ? built.tree : hideHtml(built.tree)), [built, showHtml])
  const layout = useMemo(() => tree && layoutTree(tree, collapsed, direction), [tree, collapsed, direction])
  const selected = tree && selectedId ? findNode(tree, selectedId) : undefined

  const resetView = () => {
    setCollapsed(new Set())
    setSelectedId(null)
  }
  const chooseRoot = (id: string | null) => {
    setRootId(id)
    resetView()
  }
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const replaceFiles = (next: SourceFile[]) => {
    setFiles(next)
    setEntry(undefined)
    setActivePath(next[0].path)
    setTarget(null)
    setProblem(null)
    setLoadCount((n) => n + 1)
    chooseRoot(null)
  }
  const load = async (pending: Promise<SourceFile[]>) => {
    try {
      const next = await pending
      if (next.length) replaceFiles(next)
      else setProblem('noFiles')
    } catch {
      setProblem('readFailed')
    }
  }

  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragging(false)
    void load(readDrop(e.dataTransfer))
  }

  const roots = project.components.filter((c) => project.rootIds.has(c.id))
  const others = project.components.filter((c) => !project.rootIds.has(c.id))
  const options = (list: typeof roots) =>
    list.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.file})</option>)

  return (
    <div
      className={dragging ? 'app dragging' : 'app'}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <header className="toolbar">
        <h1>{t('title')}</h1>
        <label>
          {t('toolbar.root')}
          <select value={root?.id ?? ''} disabled={!root} onChange={(e) => chooseRoot(e.target.value)}>
            {!root && <option value="">{t('toolbar.noComponents')}</option>}
            {roots.length > 0 && <optgroup label={t('toolbar.unusedGroup')}>{options(roots)}</optgroup>}
            {others.length > 0 && <optgroup label={t('toolbar.othersGroup')}>{options(others)}</optgroup>}
          </select>
        </label>
        <label>
          {t('toolbar.direction')}
          <select value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>
            <option value="down">{t('toolbar.down')}</option>
            <option value="right">{t('toolbar.right')}</option>
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={showHtml}
            onChange={(e) => {
              setShowHtml(e.target.checked)
              setSelectedId(null)
            }}
          />
          {t('toolbar.showHtml')}
        </label>
        <button
          disabled={!layout}
          onClick={() => layout && root && downloadSvg(content.current!, layout.width, layout.height, root.name)}
        >
          {t('toolbar.downloadSvg')}
        </button>
        <label>
          {t('toolbar.language')}
          <select value={i18n.resolvedLanguage} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
            {Object.entries(LANGUAGES).map(([code, { label }]) => (
              <option key={code} value={code} lang={code}>{label}</option>
            ))}
          </select>
        </label>
      </header>

      <SourcePanel
        files={files}
        activePath={activePath}
        issues={project.issues}
        target={target}
        onOpen={(path) => {
          setActivePath(path)
          setTarget(null)
        }}
        onEdit={(path, code) => setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, code } : f)))}
        onLoad={(list) => void load(readFileList(list))}
        onNew={() => replaceFiles([{ path: 'Component.tsx', code: '' }])}
      />

      <main>
        {layout && root ? (
          <Diagram
            layout={layout}
            viewKey={`${loadCount}|${root.id}|${direction}|${showHtml}`}
            selectedId={selectedId}
            contentRef={content}
            onSelect={setSelectedId}
            onToggle={toggle}
          />
        ) : (
          <div className="empty">
            <h2>{t('empty.title')}</h2>
            <p>{t('empty.body')}</p>
          </div>
        )}
        {(problem || built?.truncated) && (
          <p className="notice" role="status">
            {problem ? t(`notice.${problem}`) : t('notice.truncated', { max: MAX_NODES })}
          </p>
        )}
        <ul className="legend" aria-label={t('legend.label')}>
          <li className="k-component">{t('legend.component')}</li>
          <li className="k-external">{t('legend.external')}</li>
          <li className="k-list">{t('legend.list')}</li>
          <li className="k-conditional">{t('legend.conditional')}</li>
        </ul>
        {selected && root && (
          <Details
            node={selected}
            isRoot={selected.id === '0'}
            collapsed={collapsed.has(selected.id)}
            onClose={() => setSelectedId(null)}
            onToggle={() => toggle(selected.id)}
            onMakeRoot={(def) => chooseRoot(def.id)}
            onGoTo={(file, line) => {
              setActivePath(file)
              setTarget({ file, line })
            }}
          />
        )}
      </main>
    </div>
  )
}
