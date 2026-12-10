import * as React from 'react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { defaultLang, Excalidraw, languages } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { $getNodeByKey, NodeKey } from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $isExcalidrawNode, ExcalidrawSceneData } from './ExcalidrawNode'

export default function ExcalidrawComponent({
  data,
  nodeKey,
}: {
  data: ExcalidrawSceneData
  nodeKey: NodeKey
}): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language ?? defaultLang.code
  const primaryLanguage = locale.split('-')[0]
  const drawingLanguage: (typeof languages)[number] =
    languages.find(({ code }) => code === locale) ??
    languages.find(({ code }) => code.split('-')[0] === primaryLanguage) ??
    defaultLang
  const [expanded, setExpanded] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const onChange = useCallback(
    (elements: readonly unknown[], appState: { viewBackgroundColor?: string }, files: unknown) => {
      if (timer.current) {
        clearTimeout(timer.current)
      }
      timer.current = setTimeout(() => {
        const scene: ExcalidrawSceneData = {
          elements: elements as ExcalidrawSceneData['elements'],
          files: files as ExcalidrawSceneData['files'],
          appState: { viewBackgroundColor: appState.viewBackgroundColor ?? '#ffffff' },
        }
        editor.update(() => {
          const node = $getNodeByKey(nodeKey)
          if ($isExcalidrawNode(node)) {
            node.setData(scene)
          }
        })
      }, 600)
    },
    [editor, nodeKey],
  )

  return (
    <div
      className="border-border bg-default my-2 rounded border"
      data-excalidraw-block="true"
      data-super-widget-layout="canvas"
    >
      <div className="border-border text-passive-1 flex items-center justify-between border-b px-2 py-1 text-xs">
        <span className="font-semibold">{t('blockDrawing')}</span>
        <button
          className="hover:bg-contrast rounded px-2 py-0.5"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t('excalidrawCollapse') : t('excalidrawExpand')}
        </button>
      </div>
      <div
        lang={drawingLanguage.code}
        dir={drawingLanguage.rtl ? 'rtl' : 'ltr'}
        style={{ height: expanded ? 640 : 420 }}
      >
        <Excalidraw
          langCode={drawingLanguage.code}
          initialData={{
            elements: (data.elements ?? []) as never,
            appState: { viewBackgroundColor: data.appState?.viewBackgroundColor ?? '#ffffff' } as never,
            files: (data.files ?? {}) as never,
            scrollToContent: true,
          }}
          onChange={onChange as never}
        />
      </div>
    </div>
  )
}
