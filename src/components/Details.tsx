import { useTranslation } from 'react-i18next'
import type { ComponentDef, TreeNode } from '../analyzer/types'

interface Props {
  node: TreeNode
  isRoot: boolean
  collapsed: boolean
  onClose: () => void
  onToggle: () => void
  onMakeRoot: (def: ComponentDef) => void
  onGoTo: (file: string, line: number) => void
}

export function Details({ node, isRoot, collapsed, onClose, onToggle, onMakeRoot, onGoTo }: Props) {
  const { t } = useTranslation()
  const { def } = node
  const notes = [
    node.conditional && t('details.conditional'),
    node.list && t('details.list'),
    node.viaProp && t('details.viaProp', { prop: node.viaProp }),
    node.recursive && t('details.recursive'),
    node.kind === 'external' && t('details.external'),
  ].filter(Boolean)

  return (
    <aside className="details" aria-label={t('details.panel')}>
      <header>
        <div>
          <h2>{node.name}</h2>
          <p>{t(`details.kind.${node.kind}`)}</p>
        </div>
        <button onClick={onClose} aria-label={t('details.close')}>✕</button>
      </header>

      {notes.map((n) => <p key={String(n)}>{n}</p>)}

      <div className="actions">
        {node.children.length > 0 && <button onClick={onToggle}>{collapsed ? t('details.expand') : t('details.collapse')}</button>}
        {def && !isRoot && <button onClick={() => onMakeRoot(def)}>{t('details.makeRoot')}</button>}
      </div>

      <h3>{t('details.location')}</h3>
      {def && <SourceLink label={t('details.definition')} file={def.file} line={def.line} onGoTo={onGoTo} />}
      {!isRoot && <SourceLink label={t('details.usage')} file={node.file} line={node.line} onGoTo={onGoTo} />}

      {node.props.length > 0 && (
        <>
          <h3>{t('details.passedProps')}</h3>
          <dl>
            {node.props.map((p, i) => (
              <div key={i}>
                <dt>{p.name}</dt>
                <dd>{p.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <Names title={t('details.acceptedProps')} names={def?.props} />
      <Names title={t('details.hooks')} names={def?.hooks} />
    </aside>
  )
}

function SourceLink({ label, file, line, onGoTo }: { label: string; file: string; line: number; onGoTo: Props['onGoTo'] }) {
  return (
    <button className="source-link" onClick={() => onGoTo(file, line)}>
      <span>{label}</span> {file}:{line}
    </button>
  )
}

function Names({ title, names }: { title: string; names?: string[] }) {
  if (!names?.length) return null
  return (
    <>
      <h3>{title}</h3>
      <ul>{names.map((n) => <li key={n}>{n}</li>)}</ul>
    </>
  )
}
