export type ProductivityNote = {
  uuid: string
  title: string
  text: string
  noteType: string
  data: Record<string, unknown>
}
export type ProductivityResult = { rows?: Record<string, unknown>[]; text?: string; data?: Record<string, unknown> }
export type ProductivityTool = { name: string; description: string; mutating: boolean }
