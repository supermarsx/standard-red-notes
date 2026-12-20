import type { AppDataField } from '@standardrednotes/snjs'
import { libraryTools, runLibraryTool } from './McpLibraryTools'
import { todoTools, runTodoTool } from './McpTodoTools'
import { organizerTools, runOrganizerTool } from './McpOrganizerTools'
import type { ProductivityNote, ProductivityResult } from './McpProductivityTypes'

export const productivityTools = [...libraryTools, ...todoTools, ...organizerTools]

export function productivityNote(note: {
  uuid: string
  title: string
  text: string
  noteType?: string
  getAppDomainValue: (key: AppDataField) => unknown
}): ProductivityNote {
  const data: Record<string, unknown> = {}
  for (const key of ['bookmarks', 'reminders', 'reference', 'isTemplate']) {
    data[key] = note.getAppDomainValue(key as AppDataField)
  }
  return { uuid: note.uuid, title: note.title, text: note.text, noteType: note.noteType ?? 'plain-text', data }
}

export function runProductivityTool(
  name: string,
  note: ProductivityNote,
  args: Record<string, unknown>,
  scopedTemplate?: ProductivityNote,
): ProductivityResult {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('Expected tool arguments')
  }
  if (todoTools.some((tool) => tool.name === name)) {
    return runTodoTool(name, note, args)
  }
  if (libraryTools.some((tool) => tool.name === name)) {
    return runLibraryTool(name, note, args, scopedTemplate)
  }
  if (organizerTools.some((tool) => tool.name === name)) {
    return runOrganizerTool(name, note, args)
  }
  throw new Error('Unknown productivity operation')
}
