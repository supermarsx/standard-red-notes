import { $isListNode } from '@lexical/list'
import { $dfs } from '@lexical/utils'
import { $createParagraphNode, $createTextNode, $getRoot, $isElementNode, $isRootNode, LexicalNode } from 'lexical'
import {
  $getChecklistDueAt,
  $getChecklistFlags,
  $getChecklistRecurrence,
  $isChecklistItemNode,
} from '../Lexical/Nodes/ChecklistItemNode'
import { ChecklistTotalNode } from '../Lexical/Nodes/ChecklistTotalNode'
import { withExportLocale } from '../Lexical/Utils/ExportLocale'
import { checklistExportLabels } from './checklistSchedulePresentation'

/** Replace total fields only in the disposable export editor. */
export function $projectChecklistTotalsForPortableExport(locale?: string): void {
  withExportLocale(locale, () => {
    // Read every field from the same tree before adding any formatted amounts.
    const totals = $dfs().flatMap(({ node }) => {
      return node instanceof ChecklistTotalNode ? [{ node, text: node.getExportText() }] : []
    })
    for (const { node, text } of totals) {
      const replacement = $createTextNode(text)
      node.replace($isRootNode(node.getParent()) ? $createParagraphNode().append(replacement) : replacement)
    }
  })
}

/**
 * Add a static deadline label to the disposable headless tree used by portable
 * text exports. Checklist metadata lives in NodeState, which the ordinary TXT,
 * Markdown, and HTML serializers cannot otherwise see.
 *
 * The projection is inserted before a nested list so a parent's deadline stays
 * attached to the parent label rather than appearing after its child tasks.
 */
export function $projectChecklistDueDatesForPortableExport(now = Date.now(), locale?: string): number {
  const stack: LexicalNode[] = [...$getRoot().getChildren()].reverse()
  let projected = 0

  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) {
      continue
    }

    if ($isChecklistItemNode(node)) {
      const labels = checklistExportLabels(
        $getChecklistDueAt(node),
        Boolean(node.getChecked()),
        $getChecklistRecurrence(node),
        now,
        $getChecklistFlags(node),
        locale,
      )
      if (labels.length) {
        const projection = $createTextNode(` - ${labels.join(' · ')}`)
        const nestedList = node.getChildren().find($isListNode)
        if (nestedList) {
          nestedList.insertBefore(projection)
        } else {
          node.append(projection)
        }
        projected += 1
      }
    }

    if ($isElementNode(node)) {
      const children = node.getChildren()
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push(children[index])
      }
    }
  }

  return projected
}
