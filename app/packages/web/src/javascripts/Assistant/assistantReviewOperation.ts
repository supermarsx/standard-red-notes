import type { AssistantChangeOperation } from './assistantChangeLedger'
import type { AssistantCopy } from './assistantCopy'

const positionKeys = {
  before: 'assistantReviewPosition_before',
  after: 'assistantReviewPosition_after',
  'inside-section': 'assistantReviewPosition_inside',
} as const

const insertedBlockKeys = {
  paragraph: 'assistantReviewBlock_paragraph',
  heading: 'assistantReviewBlock_heading',
  'checklist-item': 'assistantReviewBlock_checklistItem',
  'list-item': 'assistantReviewBlock_listItem',
  'rich-fragment': 'assistantReviewBlock_richFragment',
  'markdown-fragment': 'assistantReviewBlock_markdownFragment',
} as const

/** Older encrypted records retain operation details in a fixed-format summary. */
export function assistantReviewOperation(operation: AssistantChangeOperation, copy: AssistantCopy): string {
  const { type, summary } = operation
  const position = / (before|after|inside-section)\.$/.exec(summary)?.[1] as keyof typeof positionKeys | undefined
  switch (type) {
    case 'insert': {
      const kind = /^Inserted ([a-z-]+) content /.exec(summary)?.[1]
      if (!kind || !Object.hasOwn(insertedBlockKeys, kind) || !position) {
        return copy('assistantReviewOperation_insert')
      }
      return copy('assistantReviewOperation_insertAt', {
        kind: copy(insertedBlockKeys[kind as keyof typeof insertedBlockKeys]),
        position: copy(positionKeys[position]),
      })
    }
    case 'move':
      return position
        ? copy('assistantReviewOperation_moveTo', { position: copy(positionKeys[position]) })
        : copy('assistantReviewOperation_move')
    case 'toggle-checklist':
      if (summary === 'Marked one checklist item complete.') {
        return copy('assistantReviewOperation_complete')
      }
      if (summary === 'Marked one checklist item incomplete.') {
        return copy('assistantReviewOperation_incomplete')
      }
      return copy('assistantReviewOperation_checklist')
    case 'replace-text':
      return copy('assistantReviewOperation_replaceText')
    case 'delete':
      return copy('assistantReviewOperation_delete')
    case 'update-mermaid':
      return copy('assistantReviewOperation_mermaid')
    case 'update-attrs':
      return copy('assistantReviewOperation_attributes')
  }
}
