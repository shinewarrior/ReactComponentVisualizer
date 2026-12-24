import { expect, it } from 'vitest'
import type { TreeNode } from './analyzer/types'
import { layoutTree } from './layout'

const n = (id: string, ...children: TreeNode[]): TreeNode => ({
  id, name: `Node${id}`, kind: 'component', file: '', line: 1, props: [], conditional: false, list: false, recursive: false, children,
})
const sample = n('0', n('1', n('2'), n('3', n('4'), n('5'), n('6'))), n('7'), n('8', n('9', n('10'), n('11'))))

it.each(['down', 'right'] as const)('%s: nodes do not overlap and stay inside the canvas', (dir) => {
  const { nodes, width, height } = layoutTree(sample, new Set(), dir)
  expect(nodes).toHaveLength(12)
  for (const a of nodes) {
    expect(a.x).toBeGreaterThanOrEqual(-0.01)
    expect(a.y).toBeGreaterThanOrEqual(-0.01)
    expect(a.x + a.width).toBeLessThanOrEqual(width + 0.01)
    expect(a.y + a.height).toBeLessThanOrEqual(height + 0.01)
    for (const b of nodes) {
      if (a === b) continue
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
      expect(apart).toBe(true)
    }
  }
})

it('does not draw anything below a collapsed node', () => {
  const { nodes } = layoutTree(sample, new Set(['1']), 'down')
  expect(nodes.map((p) => p.node.id)).toEqual(['0', '1', '7', '8', '9', '10', '11'])
  expect(nodes[1].collapsed).toBe(true)
})
