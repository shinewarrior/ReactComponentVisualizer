export interface SourceFile {
  path: string
  code: string
}

export interface PropValue {
  name: string
  value: string
}

/** Bir düğümün üst bileşen tarafından nasıl render edildiği. */
export interface Flow {
  conditional: boolean
  list: boolean
  /** JSX bir prop üzerinden geçirildiyse prop'un adı (ör. icon={<Icon />}). */
  viaProp?: string
}

/** Kaynak kodda yazıldığı haliyle JSX; bileşenler henüz açılmamıştır. */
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
  /** Kullanıldığı yer; kök düğümde tanımlandığı yer. */
  file: string
  line: number
  props: PropValue[]
  def?: ComponentDef
  recursive: boolean
  children: TreeNode[]
}
