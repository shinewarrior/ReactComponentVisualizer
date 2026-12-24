export interface SourceFile {
  path: string
  code: string
}

export interface PropValue {
  name: string
  value: string
}

/** How a node is rendered by its parent component. */
export interface Flow {
  conditional: boolean
  list: boolean
  /** Name of the prop the JSX was passed through, if any (e.g. icon={<Icon />}). */
  viaProp?: string
}

/** JSX as written in the source; components are not expanded yet. */
export interface JsxNode extends Flow {
  kind: 'tag' | 'children'
  name: string
  file: string
  line: number
  props: PropValue[]
  children: JsxNode[]
}

export interface ComponentDef {
  id: string
  name: string
  file: string
  line: number
  props: string[]
  hooks: string[]
  jsx: JsxNode[]
}

export interface ParseIssue {
  file: string
  message: string
}

export type NodeKind = 'component' | 'external' | 'html'

export interface TreeNode extends Flow {
  id: string
  kind: NodeKind
  name: string
  /** Where it is used; for the root node, where it is defined. */
  file: string
  line: number
  props: PropValue[]
  def?: ComponentDef
  recursive: boolean
  children: TreeNode[]
}
