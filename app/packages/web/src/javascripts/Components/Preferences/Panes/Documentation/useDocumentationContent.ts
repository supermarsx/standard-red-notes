import { useEffect, useMemo, useState } from 'react'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import { DOC_CATEGORIES, DocBlock } from './content'

type DocumentationTranslations = {
  metadata: Record<string, string[]>
  bodies?: Record<string, string[]>
}

const catalogCache = new Map<string, DocumentationTranslations>()

function translateBlocks(blocks: DocBlock[], strings: string[]): DocBlock[] {
  let index = 0
  const translate = (text: string) => strings[index++] ?? text

  return blocks.map((block) => {
    switch (block.type) {
      case 'code':
        return block
      case 'heading':
      case 'paragraph':
      case 'callout':
        return { ...block, text: translate(block.text) }
      case 'list':
      case 'steps':
        return { ...block, items: block.items.map(translate) }
      case 'table':
        return { ...block, rows: block.rows.map(([heading, detail]) => [translate(heading), translate(detail)]) }
    }
  })
}

export function useDocumentationContent(language: string) {
  const { code } = getLocaleDescriptor(language)
  const [catalog, setCatalog] = useState<{ code: string; translations: DocumentationTranslations }>()
  const translations = catalogCache.get(code) ?? (catalog?.code === code ? catalog.translations : undefined)

  useEffect(() => {
    // en-US is the bundled source; en-GB loads a catalog with UK spelling and wording (Bin, organise).
    if (code === 'en-US' || catalogCache.has(code)) {
      return
    }

    let active = true
    // eslint-disable-next-line no-inline-comments -- Webpack uses the comment to name the on-demand locale chunks.
    void import(/* webpackChunkName: "documentation-[request]" */ `./translations/${code}.json`)
      .then(({ default: translations }: { default: DocumentationTranslations }) => {
        catalogCache.set(code, translations)
        if (active) {
          setCatalog({ code, translations })
        }
      })
      .catch(() => {
        // The bundled English content remains available when a locale chunk cannot load.
      })
    return () => {
      active = false
    }
  }, [code])

  return useMemo(() => {
    const categories = translations
      ? DOC_CATEGORIES.map((category) => {
          const [title = category.title, description = category.description] = translations.metadata[category.id] ?? []
          return {
            ...category,
            title,
            description,
            pages: category.pages.map((page) => {
              const [title = page.title, summary = page.summary] = translations.metadata[page.id] ?? []
              const body = translations.bodies?.[page.id]
              return { ...page, title, summary, blocks: body ? translateBlocks(page.blocks, body) : page.blocks }
            }),
          }
        })
      : DOC_CATEGORIES
    return { categories, translatedBodies: translations?.bodies }
  }, [translations])
}
