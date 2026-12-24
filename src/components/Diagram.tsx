import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { labelOf, noteOf, type Layout, type PlacedNode } from '../layout'

interface Props {
  layout: Layout
  /** The view is refitted when this changes (root, direction, HTML setting). */
  viewKey: string
  selectedId: string | null
  contentRef: RefObject<SVGGElement | null>
  onSelect: (id: string | null) => void
  onToggle: (id: string) => void
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function Diagram({ layout, viewKey, selectedId, contentRef, onSelect, onToggle }: Props) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })

  const fit = useCallback(() => {
    const box = svgRef.current!.getBoundingClientRect()
    const pad = 40
    // The lower limit keeps text readable in very large trees; the root stays visible.
    const k = clamp(Math.min((box.width - pad * 2) / layout.width, (box.height - pad * 2) / layout.height), 0.45, 1.15)
    const root = layout.nodes[0]
    const place = (space: number, size: number, rootCenter: number) =>
      size * k + pad * 2 <= space + 1
        ? (space - size * k) / 2
        : clamp(space / 2 - rootCenter * k, space - pad - size * k, pad)
    setView({
      k,
      x: place(box.width, layout.width, root.x + root.width / 2),
      y: place(box.height, layout.height, root.y + root.height / 2),
    })
  }, [layout])

  const latestFit = useRef(fit)
  useLayoutEffect(() => {
    latestFit.current = fit
  })
  useLayoutEffect(() => latestFit.current(), [viewKey])

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const box = svgRef.current!.getBoundingClientRect()
    const x = px ?? box.width / 2
    const y = py ?? box.height / 2
    setView((v) => {
      const k = clamp(v.k * factor, 0.1, 3)
      return { k, x: x - ((x - v.x) * k) / v.k, y: y - ((y - v.y) * k) / v.k }
    })
  }, [])

  // React's wheel listener is passive, so attach it manually to allow preventDefault.
  useEffect(() => {
    const svg = svgRef.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        const box = svg.getBoundingClientRect()
        zoomAt(Math.exp(-clamp(e.deltaY * unit, -60, 60) * 0.008), e.clientX - box.left, e.clientY - box.top)
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX * unit, y: v.y - e.deltaY * unit }))
      }
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 4) return
      d.moved = true
      svgRef.current!.setPointerCapture(e.pointerId)
    }
    d.x = e.clientX
    d.y = e.clientY
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }

  return (
    <div className="diagram">
      <svg
        ref={svgRef}
        role="group"
        aria-label={t('diagram.label')}
        onPointerDown={(e) => {
          if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, moved: false }
        }}
        onPointerMove={onPointerMove}
        onPointerUp={() => {
          // click fires after pointerup; remember the drag until then.
          if (!drag.current?.moved) drag.current = null
          else setTimeout(() => (drag.current = null))
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => {
          if (!drag.current?.moved) drag.current = null
        }}
        onClick={(e) => {
          if (!drag.current?.moved && e.target === svgRef.current) onSelect(null)
        }}
      >
        <g ref={contentRef} transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {layout.edges.map((e) => (
            <path key={e.id} d={e.path} className={e.conditional ? 'edge conditional' : 'edge'} />
          ))}
          {layout.nodes.map((p) => (
            <DiagramNode
              key={p.node.id}
              placed={p}
              selected={p.node.id === selectedId}
              onSelect={onSelect}
              onToggle={onToggle}
            />
          ))}
        </g>
      </svg>
      <div className="zoom" role="group" aria-label={t('diagram.zoom')}>
        <button onClick={() => zoomAt(1 / 1.25)} aria-label={t('diagram.zoomOut')}>−</button>
        <button onClick={fit}>{t('diagram.fit')}</button>
        <button onClick={() => zoomAt(1.25)} aria-label={t('diagram.zoomIn')}>+</button>
      </div>
    </div>
  )
}

interface NodeProps {
  placed: PlacedNode
  selected: boolean
  onSelect: (id: string) => void
  onToggle: (id: string) => void
}

function DiagramNode({ placed, selected, onSelect, onToggle }: NodeProps) {
  const { t } = useTranslation()
  const { node, x, y, width, height, collapsed } = placed
  const note = noteOf(node)
  const description = [
    node.name,
    node.conditional && t('diagram.conditional'),
    node.list && t('diagram.list'),
    node.recursive && t('diagram.recursive'),
    node.children.length > 0 && t('diagram.children', { count: node.children.length }),
  ]
  return (
    <g
      transform={`translate(${x} ${y})`}
      className={`node ${node.kind}${selected ? ' selected' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={description.filter(Boolean).join(', ')}
      onClick={() => onSelect(node.id)}
      onDoubleClick={() => node.children.length > 0 && onToggle(node.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect(node.id)
        else if (e.key === ' ' && node.children.length > 0) onToggle(node.id)
        else return
        e.preventDefault()
      }}
    >
      {node.list && <rect className="box" x={5} y={5} width={width} height={height} rx={6} />}
      <rect className="box" width={width} height={height} rx={6} />
      <text x={width / 2} y={height / 2 + 4.5} textAnchor="middle">
        {note && <tspan className="note">{note} </tspan>}
        {labelOf(node)}
      </text>
      {collapsed && (
        <g transform={`translate(${width} 0)`}>
          <circle className="count-bg" r={10} />
          <text className="count" y={4} textAnchor="middle">+{node.children.length}</text>
        </g>
      )}
    </g>
  )
}
