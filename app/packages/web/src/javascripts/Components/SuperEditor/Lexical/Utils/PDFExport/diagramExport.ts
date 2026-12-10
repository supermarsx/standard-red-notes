import { $dfs } from '@lexical/utils'
import { $getNodeByKey, type LexicalEditor } from 'lexical'
import i18n from '@/Internationalization/i18n'
import english from '@/Internationalization/Resources/en/mermaidUi'
import { $isMermaidNode } from '../../Nodes/MermaidNode'
import { renderMermaidDiagram } from '../../Nodes/MermaidRuntime'
import { $createInlineFileNode } from '../../../Plugins/InlineFilePlugin/InlineFileNode'
import { withExportTimeout } from './exportTimeout'
import { resolveMermaidTheme } from '../../Nodes/MermaidSettings'

let diagramSequence = 0

export function rasterizeDiagram(svg: string, background = '#ffffff'): Promise<string> {
  return new Promise((resolve, reject) => {
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
    const box = (parsed.getAttribute('viewBox') ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    const width = box[2] || parseFloat(parsed.getAttribute('width') ?? '') || 800
    const height = box[3] || parseFloat(parsed.getAttribute('height') ?? '') || 600
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      reject(new Error('The diagram has invalid dimensions.'))
      return
    }
    const scale = Math.min(2, 4096 / width, 4096 / height)
    parsed.style.removeProperty('max-width')
    parsed.style.removeProperty('width')
    parsed.style.removeProperty('height')
    parsed.setAttribute('width', String(Math.ceil(width * scale)))
    parsed.setAttribute('height', String(Math.ceil(height * scale)))
    parsed.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const image = new Image()
    const finish = () => {
      image.onload = null
      image.onerror = null
      clearTimeout(timer)
    }
    const timer = setTimeout(() => {
      finish()
      reject(new Error('The diagram image could not be prepared.'))
    }, 10_000)
    image.onerror = () => {
      finish()
      reject(new Error('The diagram image could not be prepared.'))
    }
    image.onload = () => {
      finish()
      try {
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(width * scale)
        canvas.height = Math.ceil(height * scale)
        const context = canvas.getContext('2d')
        if (!context) {
          throw new Error('Diagram export requires image rendering support.')
        }
        context.fillStyle = background
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      } catch (error) {
        reject(error)
      }
    }
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(parsed))}`
  })
}

/** Work only on the private export editor. The live note and its Mermaid source stay intact. */
export async function prepareDiagramExports(
  editor: LexicalEditor,
  render = renderMermaidDiagram,
  rasterize = rasterizeDiagram,
  signal?: AbortSignal,
  locale = i18n.resolvedLanguage ?? i18n.language,
): Promise<void> {
  const diagramName = i18n.isInitialized
    ? i18n.t('editor:mermaidUiKind_unknown', { lng: locale })
    : english.mermaidUiKind_unknown
  const diagrams = editor.getEditorState().read(() =>
    $dfs().flatMap(({ node }) => {
      return $isMermaidNode(node)
        ? [{ key: node.getKey(), code: node.getCode(), theme: resolveMermaidTheme(node.getTheme(), false) }]
        : []
    }),
  )
  // Cache only within this export; decrypted sources never enter persistent/global caches.
  const images = new Map<string, Promise<string>>()
  for (const diagram of diagrams) {
    signal?.throwIfAborted()
    const cacheKey = JSON.stringify([diagram.code, diagram.theme])
    let pending = images.get(cacheKey)
    if (!pending) {
      pending = withExportTimeout(
        render({
          id: `srn-mermaid-export-${++diagramSequence}`,
          text: diagram.code,
          theme: { theme: diagram.theme },
          fontFamily: 'Arial, sans-serif',
          measureIn: undefined,
          forExport: true,
        }).then(({ svg, ownSurface, ownTheme }) =>
          rasterize(svg, ownSurface ?? ((ownTheme ?? diagram.theme) === 'dark' ? '#1f1f1f' : '#ffffff')),
        ),
        20_000,
        'Diagram export',
      )
      images.set(cacheKey, pending)
    }
    const png = await pending
    signal?.throwIfAborted()
    editor.update(
      () => {
        const node = $getNodeByKey(diagram.key)
        if ($isMermaidNode(node)) {
          node.replace($createInlineFileNode(png, 'image/png', diagramName))
        }
      },
      { discrete: true },
    )
  }
}
