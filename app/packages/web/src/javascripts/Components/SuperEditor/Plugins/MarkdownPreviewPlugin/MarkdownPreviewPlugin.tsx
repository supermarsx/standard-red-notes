import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import React, { useEffect } from 'react'
import { $createCodeNode } from '@lexical/code'
import { $createTextNode, $getRoot } from 'lexical'
import { MarkdownTransformers } from '../../MarkdownTransformers'
import { $convertToMarkdownString } from '../../Lexical/Utils/MarkdownExport'

export type MarkdownPreviewResult = { status: 'ready'; markdown: string } | { status: 'failed' }

export default function MarkdownPreviewPlugin({
  onResult,
}: {
  onResult: (result: MarkdownPreviewResult) => void
}): React.JSX.Element | null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    editor.update(() => {
      try {
        const markdown = $convertToMarkdownString(MarkdownTransformers)
        const root = $getRoot()
        root.clear().append($createCodeNode('markdown').append($createTextNode(markdown)))
        root.selectEnd()
        onResult({ status: 'ready', markdown })
      } catch (error) {
        console.error('Markdown preview conversion failed', error)
        onResult({ status: 'failed' })
      }
    })
  }, [editor, onResult])

  return null
}
