import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LexicalEditor } from 'lexical'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import Popover from '@/Components/Popover/Popover'
import {
  registerCellContextMenu,
  type MenuPoint,
} from '../../Plugins/TableCellActionMenuPlugin/registerCellContextMenu'
import type { DataTableData } from './DataTableNode'
import type { useSheetBar } from './SheetSelection'
import { encodeSheetTSV, parseSheetTSV, pasteSheetRange, sheetRangeRows } from './SheetClipboard'

type Sheet = ReturnType<typeof useSheetBar>
type Target = { cell: HTMLElement; point: MenuPoint; rows: number[]; left: number; right: number }

export function useSheetCellContextMenu(
  editor: LexicalEditor,
  id: string,
  data: DataTableData,
  display: string[][],
  order: number[],
  sheet: Sheet,
  commit: (next: DataTableData) => void,
  error: (message: string) => void,
) {
  const { t } = useTranslation('editor')
  const [table, ref] = useState<HTMLTableElement | null>(null)
  const [menu, setMenu] = useState<Target>()
  // A touch down also changes the local selection. Preserve the pre-gesture
  // rectangle without reinstalling listeners during a pending long press.
  const current = useRef(sheet)
  useLayoutEffect(() => {
    current.current = sheet
  })
  useEffect(() => {
    setMenu(undefined)
    if (!table) {
      return
    }
    return registerCellContextMenu(table, (element) => {
      const cell = element.closest<HTMLElement>('td[data-sheet-cell]')
      if (!cell || cell.closest('table') !== table || !editor.isEditable()) {
        return
      }
      const row = Number(cell.dataset.sheetRow)
      const col = Number(cell.dataset.sheetColumn)
      if (!order.includes(row) || !Number.isInteger(col) || col < 0 || col >= data.columns.length) {
        return
      }
      const selection = current.current.selection
      const selected = selection && !selection.columns ? sheetRangeRows(order, selection) : []
      const inside = selection && selected.includes(row) && col >= selection.first.col && col <= selection.last.col
      const first = inside ? selection.first : { row, col }
      const last = inside ? selection.last : first
      return {
        cell,
        open(point) {
          if (!editor.isEditable() || !cell.isConnected) {
            return
          }
          current.current.setDraft(undefined)
          current.current.select({ id, first, last })
          current.current.presence.show(first, last)
          setMenu({ cell, point, rows: inside ? selected : [row], left: first.col, right: last.col })
        },
      }
    })
  }, [table, editor, id, data, order])
  if (!menu || !table) {
    return { ref, menu: null }
  }

  const { cell, rows, left, right } = menu
  const writable = !data.links?.slice(left, right + 1).some(Boolean)
  const close = () => setMenu(undefined)
  function focus() {
    close()
    cell.focus({ preventScroll: true })
  }
  async function edit(action: 'copy' | 'cut' | 'paste' | 'clear') {
    focus()
    if (!editor.isEditable() || !cell.isConnected) {
      return
    }
    error('')
    try {
      if (action === 'paste') {
        const text = await navigator.clipboard.readText()
        if (text && cell.isConnected && editor.isEditable()) {
          commit(
            pasteSheetRange(data, { row: rows[0], col: left }, parseSheetTSV(text), {
              order,
              columnName: (index) => t('dataTableColumnName', { number: index + 1 }),
            }),
          )
        }
        return
      }
      if (action !== 'clear') {
        await navigator.clipboard.writeText(encodeSheetTSV(rows.map((row) => display[row].slice(left, right + 1))))
      }
      if (action !== 'copy' && writable && cell.isConnected && editor.isEditable()) {
        const next = data.rows.slice()
        for (const row of rows) {
          next[row] = next[row].slice().fill('', left, right + 1)
        }
        commit({ ...data, rows: next })
      }
    } catch {
      error(t('clipboardUnavailable'))
    }
  }
  function select(allRows: boolean, allColumns: boolean) {
    focus()
    const indices = allRows ? order : rows
    const first = { row: Math.min(indices[0], indices[indices.length - 1]), col: allColumns ? 0 : left }
    const last = {
      row: Math.max(indices[0], indices[indices.length - 1]),
      col: allColumns ? data.columns.length - 1 : right,
    }
    sheet.select({ id, first, last })
    sheet.presence.show(first, last)
  }
  return {
    ref,
    menu: (
      <Popover
        open
        compactMenu
        anchorPoint={menu.point}
        togglePopover={close}
        title={t('tableActionsTitle')}
        disableMobileFullscreenTakeover
        containerClassName="md:!w-auto md:!min-w-0"
        className="max-h-[75vh] overflow-y-auto py-1"
      >
        <Menu
          role="menu"
          a11yLabel={t('tableActionsMenu')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              focus()
            }
          }}
        >
          <MenuItem disabled={!writable} onClick={() => void edit('cut')}>
            {t('cut')}
          </MenuItem>
          <MenuItem onClick={() => void edit('copy')}>{t('copy')}</MenuItem>
          <MenuItem onClick={() => void edit('paste')}>{t('paste')}</MenuItem>
          <MenuItem disabled={!writable} onClick={() => void edit('clear')}>
            {t('clear')}
          </MenuItem>
          <MenuItemSeparator />
          <MenuItem onClick={() => select(false, true)}>{t('tableSelectRow')}</MenuItem>
          <MenuItem onClick={() => select(true, false)}>{t('tableSelectColumn')}</MenuItem>
          <MenuItem onClick={() => select(true, true)}>{t('tableSelectAll')}</MenuItem>
        </Menu>
      </Popover>
    ),
  }
}
