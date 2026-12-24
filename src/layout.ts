import type { TreeNode } from './analyzer/types'

export type Direction = 'down' | 'right'

export interface PlacedNode {
  node: TreeNode
  x: number
  y: number
  width: number
  height: number
  collapsed: boolean
}

export interface Edge {
  id: string
  path: string
  conditional: boolean
}

export interface Layout {
  nodes: PlacedNode[]
  edges: Edge[]
  width: number
  height: number
}

const CHAR = 8
const NODE_HEIGHT = 34
const SIBLING_GAP = { down: 20, right: 14 }
const LEVEL_GAP = { down: 58, right: 64 }

export const labelOf = (n: TreeNode) => (n.kind === 'html' ? `<${n.name}>` : n.name)
export const noteOf = (n: TreeNode) =>
  [n.viaProp && `${n.viaProp}=`, n.recursive && '↻'].filter(Boolean).join(' ')

function widthOf(n: TreeNode): number {
  const note = noteOf(n)
  return Math.max(52, (labelOf(n).length + (note ? note.length + 1 : 0)) * CHAR + 26)
}

interface Box {
  node: TreeNode
  size: number
  /** Offset from the parent's center. */
  offset: number
  children: Box[]
  /** [min, max] bounds at each depth, relative to this node's center. */
  contour: [number, number][]
}

/** Packs subtrees as close together as they can go without overlapping. */
export function layoutTree(root: TreeNode, collapsed: ReadonlySet<string>, direction: Direction): Layout {
  const down = direction === 'down'
  const gap = SIBLING_GAP[direction]
  const levelDepth: number[] = []

  function measure(node: TreeNode, depth: number): Box {
    const size = down ? widthOf(node) : NODE_HEIGHT
    levelDepth[depth] = Math.max(levelDepth[depth] ?? 0, down ? NODE_HEIGHT : widthOf(node))
    const children = collapsed.has(node.id) ? [] : node.children.map((c) => measure(c, depth + 1))

    const merged: [number, number][] = []
    for (const child of children) {
      let shift = merged.length ? -Infinity : 0
      child.contour.forEach(([min], d) => {
        if (merged[d]) shift = Math.max(shift, merged[d][1] + gap - min)
      })
      child.offset = shift
      child.contour.forEach(([min, max], d) => {
        merged[d] = [Math.min(merged[d]?.[0] ?? Infinity, min + shift), max + shift]
      })
    }
    const mid = children.length ? (children[0].offset + children.at(-1)!.offset) / 2 : 0
    for (const child of children) child.offset -= mid
    return {
      node,
      size,
      offset: 0,
      children,
      contour: [[-size / 2, size / 2], ...merged.map(([a, b]): [number, number] => [a - mid, b - mid])],
    }
  }

  const box = measure(root, 0)
  const levelStart: number[] = []
  let cursor = 0
  for (const depth of levelDepth) {
    levelStart.push(cursor)
    cursor += depth + LEVEL_GAP[direction]
  }
  const min = Math.min(...box.contour.map((c) => c[0]))
  const max = Math.max(...box.contour.map((c) => c[1]))

  const nodes: PlacedNode[] = []
  const edges: Edge[] = []
  function place(b: Box, center: number, depth: number): PlacedNode {
    const width = widthOf(b.node)
    const placed: PlacedNode = {
      node: b.node,
      width,
      height: NODE_HEIGHT,
      x: down ? center - width / 2 : levelStart[depth],
      y: down ? levelStart[depth] : center - NODE_HEIGHT / 2,
      collapsed: collapsed.has(b.node.id) && b.node.children.length > 0,
    }
    nodes.push(placed)
    for (const child of b.children) {
      const c = place(child, center + child.offset, depth + 1)
      edges.push({ id: child.node.id, path: edgePath(placed, c), conditional: child.node.conditional })
    }
    return placed
  }

  function edgePath(a: PlacedNode, b: PlacedNode): string {
    if (down) {
      const [x1, y1, x2, y2] = [a.x + a.width / 2, a.y + a.height, b.x + b.width / 2, b.y]
      const m = y2 - LEVEL_GAP.down / 2
      return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`
    }
    const [x1, y1, x2, y2] = [a.x + a.width, a.y + a.height / 2, b.x, b.y + b.height / 2]
    const m = x2 - LEVEL_GAP.right / 2
    return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`
  }

  place(box, -min, 0)
  const breadth = max - min
  const depth = cursor - LEVEL_GAP[direction]
  return { nodes, edges, width: down ? breadth : depth, height: down ? depth : breadth }
}
