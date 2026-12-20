import { useTranslation } from 'react-i18next'
import { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { useCallback } from 'react'
import Icon from '../Icon/Icon'
import MenuItem from '../Menu/MenuItem'
import MenuSection from '../Menu/MenuSection'
import { iconClass } from './ClassNames'

type Props = {
  note: SNNote
  closeMenu: () => void
}

/**
 * Export actions for the Spreadsheet (`NoteType.Spreadsheet`) note type. The
 * spreadsheet editor itself is an iframe component, so these live in the note
 * options menu. The `xlsx` / `docx` libraries are lazy-loaded inside the
 * helpers so they are code-split out of the main bundle.
 */
const SpreadsheetNoteOptions = ({ note, closeMenu }: Props) => {
  const { t, i18n } = useTranslation('notes')
  const exportToExcel = useCallback(() => {
    const locale = i18n.resolvedLanguage ?? i18n.language
    const rtl = i18n.dir(locale) === 'rtl'
    import('@/Utils/Spreadsheet/exportSpreadsheet')
      .then(({ exportSpreadsheetNoteToXLSX }) => exportSpreadsheetNoteToXLSX(note.text, note.title, rtl, locale))
      .catch((error) => {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('notes:excelFailed') }))
      })
    closeMenu()
  }, [note.text, note.title, closeMenu, i18n])

  const exportToWord = useCallback(() => {
    const locale = i18n.resolvedLanguage ?? i18n.language
    const rtl = i18n.dir(locale) === 'rtl'
    import('@/Utils/Spreadsheet/exportSpreadsheet')
      .then(({ exportSpreadsheetNoteToDOCX }) => exportSpreadsheetNoteToDOCX(note.text, note.title, rtl, locale))
      .catch((error) => {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('notes:wordFailed') }))
      })
    closeMenu()
  }, [note.text, note.title, closeMenu, i18n])

  return (
    <MenuSection>
      <MenuItem onClick={exportToExcel}>
        <Icon type="download" className={iconClass} />
        {t('excelExport')}
      </MenuItem>
      <MenuItem onClick={exportToWord}>
        <Icon type="download" className={iconClass} />
        {t('wordExport')}
      </MenuItem>
    </MenuSection>
  )
}

export default SpreadsheetNoteOptions
