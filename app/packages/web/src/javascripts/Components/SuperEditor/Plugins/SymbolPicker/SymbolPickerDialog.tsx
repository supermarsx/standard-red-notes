/**
 * Hook wrapper for the Insert -> Symbol picker. Bridges the pure
 * SymbolPickerGrid to the editor + i18n: owns the search query and the
 * recently-used state, inserts the chosen char as plain text at the caret, and
 * keeps the modal open for multi-insert (the Modal chrome supplies Esc / X /
 * click-outside to close).
 *
 * Rendered via `showModal(...)` from BOTH insert surfaces (slash picker +
 * toolbar), exactly like InsertRemoteImageDialog — a proven hook-based,
 * dual-surface dialog.
 */
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import SymbolPickerGrid from './SymbolPickerGrid'
import { filterSymbols, SYMBOL_CATALOG, type SymbolEntry } from './symbolCatalog'
import { $insertSymbol, addRecentSymbol, loadRecentSymbols, saveRecentSymbols } from './insertSymbol'

export type SymbolPickerDialogProps = {
  /** Supplied by the modal host; unused for now — the Modal chrome already closes on Esc / X / click-outside. */
  onClose: () => void
}

// A sign can stand for several currencies. Those signs have their own translated labels.
const currencyCodes: Record<string, string> = {
  '€': 'EUR',
  '£': 'GBP',
  '₹': 'INR',
  '₽': 'RUB',
  '₩': 'KRW',
  '₪': 'ILS',
  '₫': 'VND',
  '₴': 'UAH',
  '₦': 'NGN',
  '₱': 'PHP',
  '฿': 'THB',
  '₡': 'CRC',
  '₵': 'GHS',
  '₺': 'TRY',
  '₼': 'AZN',
  '₾': 'GEL',
}

export default function SymbolPickerDialog(_props: SymbolPickerDialogProps) {
  const { t, i18n } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const [query, setQuery] = useState('')
  const [recents, setRecents] = useState<string[]>(() => loadRecentSymbols())

  const locale = i18n.resolvedLanguage ?? i18n.language
  const { localizedNames, recentNames } = useMemo(() => {
    const localizedNames = new Map<SymbolEntry, string>()
    const recentNames = new Map<string, string>()
    const currencies =
      typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames(locale, { type: 'currency', fallback: 'none' })
        : undefined
    for (const category of SYMBOL_CATALOG) {
      for (const symbol of category.symbols) {
        const { char, name, labelKey } = symbol
        const code = currencyCodes[char]
        const localized = labelKey ? t(labelKey, { defaultValue: name }) : code ? currencies?.of(code) : undefined
        if (localized) {
          localizedNames.set(symbol, localized)
          if (!recentNames.has(char)) {
            recentNames.set(char, localized)
          }
        }
      }
    }
    return { localizedNames, recentNames }
  }, [locale, t])
  const categories = useMemo(() => filterSymbols(query, localizedNames, locale), [query, localizedNames, locale])

  const handleInsert = (char: string) => {
    editor.update(() => $insertSymbol(char))
    setRecents((prev) => {
      const next = addRecentSymbol(prev, char)
      saveRecentSymbols(next)
      return next
    })
    // Deliberately does NOT call onClose — keep-open multi-insert; the user
    // closes via the Modal's Esc / X / click-outside.
  }

  return (
    <SymbolPickerGrid
      query={query}
      onQueryChange={setQuery}
      categories={categories}
      recents={recents}
      onInsert={handleInsert}
      labels={{
        search: t('searchSymbols'),
        recents: t('recentSymbols'),
        noResults: t('noSymbolsFound'),
        category: (name) => t(`symbolCategory_${name.toLowerCase()}`, { defaultValue: name }),
        symbolName: (symbol) => localizedNames.get(symbol),
        recentSymbolName: (char) => recentNames.get(char),
      }}
    />
  )
}
