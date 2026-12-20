import { createHeadlessEditor } from '@lexical/headless'
import i18n from '@/Internationalization/i18n'
import { getAttachmentExportCopy } from '@/Utils/localizedAttachmentExport'
import { FileItem, PrefKey, PrefValue, SuperConverterServiceInterface } from '@standardrednotes/snjs'
import { $createParagraphNode, $getNodeByKey, $getRoot, $insertNodes, LexicalEditor, LexicalNode } from 'lexical'
import BlocksEditorTheme from '../Lexical/Theme/Theme'
import { BlockEditorNodes, SuperExportNodes } from '../Lexical/Nodes/AllNodes'
import { MarkdownTransformers } from '../MarkdownTransformers'
import { $generateDOMFromNodes, $generateNodesFromDOM } from '@lexical/html'
import { TableNode } from '@lexical/table'
import { $exportTableDomWithLayout, tableLayoutHtmlImport } from '../Lexical/Nodes/TableLayoutPolicy'
import { $createFileExportNode } from '../Lexical/Nodes/FileExportNode'
import { $createInlineFileNode, $isInlineFileNode } from '../Plugins/InlineFilePlugin/InlineFileNode'
import { $convertFromMarkdownString } from '@lexical/markdown'
import { $convertToMarkdownString } from '../Lexical/Utils/MarkdownExport'
import { parseFileName } from '@standardrednotes/utils'
import { $dfs } from '@lexical/utils'
import { $isFileNode } from '../Plugins/EncryptedFilePlugin/Nodes/FileUtils'
import { $generateNodesFromSerializedNodes, $insertGeneratedNodes, BaseSerializedNode } from '@lexical/clipboard'
import type { PageLayoutOptions } from '../Lexical/Utils/DocExport/PageLayoutOptions'
import {
  $projectChecklistDueDatesForPortableExport,
  $projectChecklistTotalsForPortableExport,
} from '../Checklist/ChecklistPortableExport'
import { $generatePlainTextFromRoot } from '../Lexical/Utils/PlainTextExport'
import { loadExportTranslations, withExportLocale } from '../Lexical/Utils/ExportLocale'
import { normalizeMarkdownListIndentation } from '../Lexical/Utils/MarkdownListIndent'
import { withExportTimeout } from '../Lexical/Utils/PDFExport/exportTimeout'
import type { PDFWorkerInterface } from '../Lexical/Utils/PDFExport/PDFWorker.worker'

type SuperConversionConfig = {
  embedBehavior?: PrefValue[PrefKey.SuperNoteExportEmbedBehavior]
  getFileItem?: (id: string) => FileItem | undefined
  getFileBase64?: (id: string) => Promise<string | undefined>
  pdf?: {
    pageSize?: PrefValue[PrefKey.SuperNoteExportPDFPageSize]
    /** Standard Red Notes: per-note page numbering / header / footer (from NoteLayout). */
    pageLayout?: PageLayoutOptions
  }
  /** One stable clock snapshot for every deadline projected by this export. */
  now?: number
  locale?: string
}

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read generated PDF'))
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Could not read generated PDF'))
      }
    }
    reader.readAsDataURL(blob)
  })

export class HeadlessSuperConverter implements SuperConverterServiceInterface {
  private importEditor: LexicalEditor

  constructor() {
    this.importEditor = createHeadlessEditor({
      namespace: 'BlocksEditor',
      theme: BlocksEditorTheme,
      editable: false,
      onError: (error: Error) => console.error(error),
      nodes: BlockEditorNodes,
      html: { import: tableLayoutHtmlImport },
    })
  }

  private createExportEditor(): LexicalEditor {
    return createHeadlessEditor({
      namespace: 'BlocksEditor',
      theme: BlocksEditorTheme,
      editable: false,
      onError: (error: Error) => console.error(error),
      nodes: SuperExportNodes,
      // `TableNode` is a stock Lexical node, so its table layout policy (width
      // method / undifferentiated headers) cannot be added to its own exportDOM.
      // Register the decorator here so standalone-HTML export carries the policy
      // attributes that editor.scss — which NoteExportUtils inlines into the
      // exported document — styles against. Per-column widths need no help: they
      // ride the `<colgroup>` Lexical's own table exportDOM already emits.
      html: { export: new Map([[TableNode, $exportTableDomWithLayout]]) },
    })
  }

  isValidSuperString(superString: string): boolean {
    try {
      this.importEditor.parseEditorState(superString)
      return true
    } catch {
      return false
    }
  }

  /** Load the latest note state and replace embedded file nodes for an export. */
  private async prepareExportEditor(
    superString: string,
    toFormat: 'txt' | 'md' | 'html' | 'json' | 'pdf',
    locale: string,
    config?: SuperConversionConfig,
    signal?: AbortSignal,
  ): Promise<LexicalEditor> {
    // HeadlessSuperConverter is application-global. Every export must own its
    // editor for the full async lifetime so a second note cannot replace the
    // first note's mutable Lexical state while file embedding is awaiting I/O.
    const exportEditor = this.createExportEditor()
    if (toFormat !== 'json') {
      await loadExportTranslations(locale)
    }
    signal?.throwIfAborted()
    const { embedBehavior, getFileItem, getFileBase64 } = config ?? { embedBehavior: 'reference' }

    if (embedBehavior === 'separate' && !getFileItem) {
      throw new Error('getFileItem must be provided when embedBehavior is "separate"')
    }
    if (embedBehavior === 'inline' && !getFileItem && !getFileBase64) {
      throw new Error('getFileItem and getFileBase64 must be provided when embedBehavior is "inline"')
    }

    if (superString.length === 0) {
      exportEditor.update(() => $getRoot().clear(), { discrete: true })
    } else {
      exportEditor.setEditorState(exportEditor.parseEditorState(superString))
    }

    await new Promise<void>((resolve, reject) => {
      const handleFileNodes = () => {
        if (embedBehavior === 'reference' || !getFileItem) {
          resolve()
          return
        }
        const filenameCounts: Record<string, number> = {}
        Promise.all(
          $dfs().map(async ({ node: fileNode }) => {
            if (!$isFileNode(fileNode)) {
              return
            }
            const fileNodeKey = fileNode.getKey()
            const fileNodeId = fileNode.getId()
            const fileItem = getFileItem(fileNodeId)
            if (!fileItem) {
              return
            }
            const canInlineFileType = toFormat === 'pdf' ? fileItem.mimeType.startsWith('image/') : true
            if (embedBehavior === 'inline' && getFileBase64 && canInlineFileType) {
              const fileBase64 = await getFileBase64(fileNodeId)
              signal?.throwIfAborted()
              if (!fileBase64) {
                return
              }
              exportEditor.update(
                () => {
                  const target = $getNodeByKey(fileNodeKey)
                  if (!target || !$isFileNode(target)) {
                    return
                  }
                  const inlineFileNode = $createInlineFileNode(fileBase64, fileItem.mimeType, fileItem.name)
                  target.replace(inlineFileNode)
                },
                { discrete: true },
              )
            } else {
              exportEditor.update(
                () => {
                  const target = $getNodeByKey(fileNodeKey)
                  if (!target || !$isFileNode(target)) {
                    return
                  }
                  filenameCounts[fileItem.name] =
                    filenameCounts[fileItem.name] == undefined ? 0 : filenameCounts[fileItem.name] + 1

                  let name = fileItem.name
                  if (filenameCounts[name] > 0) {
                    const { name: baseName, ext } = parseFileName(name)
                    name = `${baseName}-${fileItem.uuid}.${ext}`
                  }

                  target.replace($createFileExportNode(name, fileItem.mimeType))
                },
                { discrete: true },
              )
            }
          }),
        )
          .then(() => resolve())
          .catch(reject)
      }
      exportEditor.update(handleFileNodes, { discrete: true })
    })

    signal?.throwIfAborted()
    if (toFormat === 'pdf' || toFormat === 'html') {
      const { prepareDiagramExports } = await import('../Lexical/Utils/PDFExport/diagramExport')
      await prepareDiagramExports(exportEditor, undefined, undefined, signal, locale)
    }
    if (toFormat !== 'json') {
      const attachmentCopy = getAttachmentExportCopy(locale)
      exportEditor.update(
        () => {
          $projectChecklistTotalsForPortableExport(locale)
          for (const { node } of $dfs()) {
            if ($isFileNode(node) || (toFormat === 'html' && $isInlineFileNode(node))) {
              node.setExportLabel(attachmentCopy)
            }
          }
        },
        { discrete: true },
      )
    }
    return exportEditor
  }

  /** Generate a valid PDF Blob without an object-URL/fetch round trip. */
  async convertSuperStringToPDFBlob(superString: string, config?: SuperConversionConfig): Promise<Blob> {
    return this.withSuperPDFProjection(superString, config)
  }

  /** Prepare one editor snapshot and reuse its PDF data for a batch of variants. */
  async withSuperPDFProjection(
    superString: string,
    config?: SuperConversionConfig,
    project?: (signal: AbortSignal, ...args: Parameters<PDFWorkerInterface['renderPDF']>) => Promise<Blob>,
  ): Promise<Blob> {
    const locale = config?.locale ?? i18n.resolvedLanguage ?? i18n.language
    const controller = new AbortController()
    return withExportTimeout(
      (async () => {
        const exportEditor = await this.prepareExportEditor(superString, 'pdf', locale, config, controller.signal)
        const { $generatePDFFromNodes } = await import('../Lexical/Utils/PDFExport/PDFExport')
        controller.signal.throwIfAborted()
        return $generatePDFFromNodes(
          exportEditor,
          config?.pdf?.pageSize || 'A4',
          config?.pdf?.pageLayout,
          config?.now ?? Date.now(),
          project ? (...args) => project(controller.signal, ...args) : undefined,
          locale,
        )
      })(),
      project ? 180_000 : 90_000,
      'PDF export',
      () => controller.abort(),
    )
  }

  async convertSuperStringToOtherFormat(
    superString: string,
    toFormat: 'txt' | 'md' | 'html' | 'json' | 'pdf',
    config?: SuperConversionConfig,
  ): Promise<string> {
    if (superString.length === 0 && toFormat !== 'pdf') {
      return superString
    }

    // Keep the legacy string contract for interface consumers, but never create
    // an object URL. The actual note-download path calls the Blob method below.
    if (toFormat === 'pdf') {
      return blobToDataUrl(await this.convertSuperStringToPDFBlob(superString, config))
    }

    const locale = config?.locale ?? i18n.resolvedLanguage ?? i18n.language
    const exportEditor = await this.prepareExportEditor(superString, toFormat, locale, config)
    const exportNow = config?.now ?? Date.now()

    let content: string | undefined

    await new Promise<void>((resolve) => {
      const convertToFormat = () => {
        if (toFormat === 'txt' || toFormat === 'md' || toFormat === 'html') {
          $projectChecklistDueDatesForPortableExport(exportNow, locale)
        }
        switch (toFormat) {
          case 'txt': {
            // Plain text stripped of all FORMATTING, but not of the facts a
            // checklist carries: `[x]`/`[ ]` and one indent step per nesting
            // level both survive, because an exported todo list that cannot say
            // what is done is not an export of a todo list. See PlainTextExport.
            content = $generatePlainTextFromRoot()
            resolve()
            break
          }
          case 'md': {
            content = $convertToMarkdownString(MarkdownTransformers)
            resolve()
            break
          }
          case 'html': {
            const container = $generateDOMFromNodes(document.createElement('div'), null, exportEditor)
            for (const block of container.querySelectorAll<HTMLElement>(
              'p, h1, h2, h3, h4, h5, h6, blockquote, li, th, td',
            )) {
              if (!block.hasAttribute('dir') && !block.closest('[dir="rtl"], [dir="ltr"]')) {
                block.dir = 'auto'
              }
            }
            content = container.innerHTML
            resolve()
            break
          }
          case 'json':
          default:
            content = superString
            resolve()
            break
        }
      }
      exportEditor.update(() => withExportLocale(locale, convertToFormat), { discrete: true })
    })

    if (typeof content !== 'string') {
      throw new Error('Could not export note')
    }

    return content
  }

  convertOtherFormatToSuperString: SuperConverterServiceInterface['convertOtherFormatToSuperString'] = (
    otherFormatString,
    fromFormat,
    options,
  ) => {
    if (otherFormatString.length === 0) {
      return otherFormatString
    }

    if (fromFormat === 'json' && this.isValidSuperString(otherFormatString)) {
      return otherFormatString
    }

    this.importEditor.update(
      () => {
        $getRoot().clear()
      },
      {
        discrete: true,
      },
    )

    let didThrow = false
    if (fromFormat === 'html') {
      const htmlOptions = options?.html || {
        addLineBreaks: true,
      }

      this.importEditor.update(
        () => {
          try {
            const parser = new DOMParser()
            const dom = parser.parseFromString(otherFormatString, 'text/html')
            const generatedNodes = $generateNodesFromDOM(this.importEditor, dom)
            const nodesToInsert: LexicalNode[] = []
            generatedNodes.forEach((node) => {
              const type = node.getType()

              // Wrap text & link nodes with paragraph since they can't
              // be top-level nodes in Super
              if (
                type === 'text' ||
                type === 'link' ||
                type === 'linebreak' ||
                type === 'unencrypted-image' ||
                type === 'inline-file' ||
                type === 'snfile'
              ) {
                const paragraphNode = $createParagraphNode()
                paragraphNode.append(node)
                nodesToInsert.push(paragraphNode)
                return
              } else {
                nodesToInsert.push(node)
              }

              if (htmlOptions.addLineBreaks) {
                nodesToInsert.push($createParagraphNode())
              }
            })
            $getRoot().selectEnd()
            $insertNodes(nodesToInsert.concat($createParagraphNode()))
          } catch (error) {
            console.error(error)
            didThrow = true
          }
        },
        { discrete: true },
      )
    } else {
      this.importEditor.update(
        () => {
          try {
            // The transformer reads one nesting level as four spaces; most
            // generators emit two. Restate the document's own unit first or a
            // 0,1,2,3 list imports as 0,0,1,1.
            $convertFromMarkdownString(
              normalizeMarkdownListIndentation(otherFormatString),
              MarkdownTransformers,
              undefined,
              true,
            )
          } catch (error) {
            console.error(error)
            didThrow = true
          }
        },
        {
          discrete: true,
        },
      )
    }

    if (didThrow) {
      throw new Error('Could not import note. Check error console for details.')
    }

    return JSON.stringify(this.importEditor.getEditorState())
  }

  getEmbeddedFileIDsFromSuperString(superString: string): string[] {
    if (superString.length === 0) {
      return []
    }

    const exportEditor = this.createExportEditor()
    exportEditor.setEditorState(exportEditor.parseEditorState(superString))

    const ids: string[] = []

    exportEditor.getEditorState().read(() => {
      for (const { node: fileNode } of $dfs()) {
        if (!$isFileNode(fileNode)) {
          continue
        }
        const nodeId = fileNode.getId()
        if (ids.includes(nodeId)) {
          continue
        }
        ids.push(nodeId)
      }
    })

    return ids
  }

  /**
   * Serialized nodes (usually generated by `$generateJSONFromSelectedNodes`) cannot be imported into
   * Lexical if they were directly stringified. This function handles the process of generating actual
   * Lexical nodes from the serialized ones, inserting them into an empty editor and then exporting the
   * editor state of that as a JSON, which can then be used to create a new note.
   */
  getStringifiedJSONFromSerializedNodes(serializedNodes: BaseSerializedNode[]) {
    const exportEditor = this.createExportEditor()
    exportEditor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const selection = root.selectEnd()
        const generatedNodes = $generateNodesFromSerializedNodes(serializedNodes)
        $insertGeneratedNodes(exportEditor, generatedNodes, selection)
      },
      {
        discrete: true,
      },
    )
    return exportEditor.read(() => {
      return JSON.stringify(exportEditor.getEditorState().toJSON())
    })
  }
}
