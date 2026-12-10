import type { NoteLayout } from '@/Components/SuperEditor/Layout/layoutSettings'
import {
  noteLayoutToPageLayoutOptions,
  PageGeometryError,
  pageGeometryForLayout,
} from '@/Components/SuperEditor/Lexical/Utils/DocExport/PageLayoutOptions'
import { validatePdfPageGeometry } from '@/Components/SuperEditor/Lexical/Utils/PDFExport/pageLayoutRender'

export function exportPreflight(text: string, layout: NoteLayout, format: string) {
  const warnings: string[] = []
  const blockers: string[] = []
  const preserved: string[] = []
  const paginated = format === 'docx' || format === 'odt' || format === 'pdf'
  if (paginated) {
    try {
      if (format === 'pdf' && layout.columns === 1) {
        validatePdfPageGeometry(noteLayoutToPageLayoutOptions(layout, true))
      } else {
        pageGeometryForLayout(layout)
      }
    } catch (error) {
      blockers.push(error instanceof PageGeometryError ? error.key : 'exportPreflightInvalidGeometry')
    }
    if (format === 'pdf' && layout.columns > 1) {
      blockers.push('exportPreflightPdfColumns')
    }
  }

  let form = false
  let equation = false
  let sections = false
  let rich = false
  let media = false
  if (text.trim()) {
    try {
      const root = JSON.parse(text)?.root
      if (!root || !Array.isArray(root.children)) {
        throw new Error('Invalid editor body')
      }
      const pending: unknown[] = [root]
      while (pending.length) {
        const node = pending.pop()
        if (!node || typeof node !== 'object') {
          continue
        }
        const value = node as {
          type?: string
          sectionLayout?: unknown
          format?: unknown
          style?: unknown
          children?: unknown[]
          $slots?: Record<string, unknown>
        }
        if (value.type === 'form-field') {
          form = true
        }
        if (value.type === 'math' || value.type === 'inline-math') {
          equation = true
        }
        if (value.type === 'page-break' && value.sectionLayout) {
          sections = true
        }
        if (
          value.type &&
          ['snfile', 'inline-file', 'remote-image', 'unencrypted-image', 'shared-image'].includes(value.type)
        ) {
          media = true
        }
        if (
          (value.type && !['root', 'paragraph', 'text', 'linebreak'].includes(value.type)) ||
          value.format ||
          value.style
        ) {
          rich = true
        }
        if (Array.isArray(value.children)) {
          for (const child of value.children) {
            pending.push(child)
          }
        }
        if (value.$slots && typeof value.$slots === 'object') {
          for (const slot of Object.values(value.$slots)) {
            pending.push(slot)
          }
        }
      }
    } catch {
      warnings.push('exportPreflightBodyUnavailable')
    }
  }

  if (form) {
    if (format === 'pdf') {
      preserved.push('exportPreflightFillable')
    } else if (format !== 'json') {
      warnings.push('exportPreflightNoFillable')
    }
  }
  if (equation) {
    if (format === 'docx') {
      preserved.push('exportPreflightEditableMath')
    }
    if (format === 'odt' || format === 'pdf' || format === 'txt') {
      warnings.push('exportPreflightMathSource')
    }
  }
  if (sections) {
    if (format === 'docx') {
      preserved.push('exportPreflightSectionLayouts')
    } else if (format !== 'json') {
      warnings.push('exportPreflightNoSectionLayouts')
    }
  }
  if (layout.columns > 1 && (format === 'docx' || format === 'odt')) {
    preserved.push('exportPreflightColumns')
  }
  if (layout.watermark.enabled && layout.watermark.showInPrint) {
    warnings.push('exportPreflightWatermark')
  }
  if (format === 'txt' && (rich || media)) {
    warnings.push('exportPreflightPlainText')
  }
  if (format === 'md' && rich) {
    warnings.push('exportPreflightMarkdown')
  }
  if (format === 'json' && (sections || equation || form || rich)) {
    preserved.push('exportPreflightNativeBody')
  }
  return { warnings, blockers, preserved }
}
