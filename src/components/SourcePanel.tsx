import { useEffect, useRef, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ParseIssue, SourceFile } from '../analyzer/types'

export interface Target {
  file: string
  line: number
}

interface Props {
  files: SourceFile[]
  activePath: string
  issues: ParseIssue[]
  target: Target | null
  onOpen: (path: string) => void
  onEdit: (path: string, code: string) => void
  onLoad: (list: FileList) => void
  onNew: () => void
}

const LINE_HEIGHT = 19

export function SourcePanel({ files, activePath, issues, target, onOpen, onEdit, onLoad, onNew }: Props) {
  const { t } = useTranslation()
  const editor = useRef<HTMLTextAreaElement>(null)
  const filesInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const active = files.find((f) => f.path === activePath)

  useEffect(() => {
    const el = editor.current
    if (!el || !target) return
    const lines = el.value.split('\n')
    const start = lines.slice(0, target.line - 1).reduce((n, l) => n + l.length + 1, 0)
    el.focus({ preventScroll: true })
    el.setSelectionRange(start, start + (lines[target.line - 1]?.length ?? 0))
    el.scrollTop = Math.max(0, (target.line - 4) * LINE_HEIGHT)
    el.scrollLeft = 0
  }, [target])

  const load = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) onLoad(e.target.files)
    e.target.value = ''
  }

  return (
    <section className="source" aria-label={t('source.panel')}>
      <div className="source-actions">
        <button onClick={() => folderInput.current!.click()}>{t('source.loadFolder')}</button>
        <button onClick={() => filesInput.current!.click()}>{t('source.loadFiles')}</button>
        <button onClick={onNew}>{t('source.paste')}</button>
        <input ref={folderInput} type="file" hidden onChange={load} {...{ webkitdirectory: '' }} />
        <input ref={filesInput} type="file" hidden multiple accept=".tsx,.jsx,.ts,.js" onChange={load} />
      </div>
      <label className="file-picker">
        <span>{t('source.file')}</span>
        <select value={activePath} onChange={(e) => onOpen(e.target.value)}>
          {files.map((f) => (
            <option key={f.path} value={f.path}>
              {issues.some((i) => i.file === f.path) ? '⚠ ' : ''}{f.path}
            </option>
          ))}
        </select>
      </label>
      <textarea
        ref={editor}
        value={active?.code ?? ''}
        onChange={(e) => onEdit(activePath, e.target.value)}
        placeholder={t('source.placeholder')}
        aria-label={t('source.editorLabel', { path: activePath })}
        spellCheck={false}
        autoCapitalize="off"
        wrap="off"
      />
      {issues.length > 0 && (
        <div className="issues" role="status">
          <strong>{t('source.issues', { count: issues.length })}</strong>
          {issues.slice(0, 5).map((i) => (
            <button key={i.file} onClick={() => onOpen(i.file)}>{i.file}: {i.message}</button>
          ))}
        </div>
      )}
    </section>
  )
}
