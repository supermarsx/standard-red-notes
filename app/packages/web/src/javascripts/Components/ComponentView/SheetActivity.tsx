import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PayloadEmitSource, type SNNote } from '@standardrednotes/snjs'
import { useApplication } from '../ApplicationProvider'
import type { NoteViewController } from '../NoteView/Controller/NoteViewController'

export type SheetController = Pick<NoteViewController, 'addNoteInnerValueChangeObserver'>

function columnName(index: number) {
  let label = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label
  }
  return label
}

// Compare sparse Kendo inputs, never activeCell, selection or calculated results.
// Bound work on the sync path and never allocate a grid from untrusted indices.
function snapshot(text: string) {
  const { sheets } = JSON.parse(text)
  if (!Array.isArray(sheets) || !sheets.length || sheets.length > 128) {
    return
  }
  const names: string[] = []
  const cells = new Map<string, unknown>()
  let budget = 25000
  for (const [sheetIndex, sheet] of sheets.entries()) {
    if (typeof sheet.name !== 'string' || !Array.isArray(sheet.rows ?? [])) {
      return
    }
    names.push(sheet.name)
    let lastRow = -1
    for (const [i, row] of (sheet.rows ?? []).entries()) {
      const r = row.index ?? i
      if (--budget < 0 || !Number.isInteger(r) || r <= lastRow || r >= 1048576 || !Array.isArray(row.cells ?? [])) {
        return
      }
      lastRow = r
      let lastColumn = -1
      for (const [j, cell] of (row.cells ?? []).entries()) {
        const c = cell.index ?? j
        if (--budget < 0 || !Number.isInteger(c) || c <= lastColumn || c >= 16384) {
          return
        }
        lastColumn = c
        const formula = cell.formula
        const input = formula ?? cell.value
        if (input == null) {
          continue
        }
        if (typeof input === 'object' || (formula != null && typeof formula !== 'string')) {
          return
        }
        const address = '#' + (sheetIndex + 1) + ' · ' + columnName(c) + (r + 1)
        cells.set(address, formula != null ? 'f:' + formula : JSON.stringify(input))
      }
    }
  }
  return { names, cells }
}

// undefined means no reliable input change. Multiple changes may span several
// authors since the previous sync, so only show the workbook's last editor.
export function sheetChange(before: string, after: string) {
  if (before === after || before.length + after.length > 2000000) {
    return
  }
  try {
    const a = snapshot(before)
    const b = snapshot(after)
    if (!a || !b || a.names.length !== b.names.length || a.names.some((name, i) => name !== b.names[i])) {
      return
    }
    let address: string | undefined
    for (const key of new Set([...a.cells.keys(), ...b.cells.keys()])) {
      if (a.cells.get(key) !== b.cells.get(key)) {
        if (address) {
          return { address: undefined }
        }
        address = key
      }
    }
    return address ? { address } : undefined
  } catch {
    return
  }
}

function eligible(note: SNNote) {
  return note.shared_vault_uuid && !note.protected && !note.trashed && !note.dirty && note.noteType === 'spreadsheet'
}

// Parent UI only. Never post identities, coordinates or workbook contents to a frame.
export function SheetActivity({ controller }: { controller: SheetController }) {
  const application = useApplication()
  const { t } = useTranslation('sharing')
  const [activity, setActivity] = useState<{ name: string; address?: string }>()
  useEffect(() => {
    let previous: SNNote | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = controller.addNoteInnerValueChangeObserver((note, source) => {
      const prior = previous
      previous = eligible(note) ? note : undefined
      clearTimeout(timer)
      setActivity(undefined)
      if (
        !previous ||
        !prior ||
        source !== PayloadEmitSource.RemoteRetrieved ||
        prior.uuid !== note.uuid ||
        prior.shared_vault_uuid !== note.shared_vault_uuid ||
        prior.text === note.text
      ) {
        return
      }
      const self = application.sessions.getUser()?.uuid
      const author = note.last_edited_by_uuid
      if (!self || !author || self === author) {
        return
      }
      const name = application.contacts.findContact(author)?.name?.trim()
      if (!name) {
        return
      }
      const change = sheetChange(prior.text, note.text)
      if (change) {
        setActivity({ name, ...change })
        timer = setTimeout(() => setActivity(undefined), 8000)
      }
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [application, controller])

  return activity ? (
    <div
      role="status"
      title={t('collabRosterLastEditorTitle')}
      className="bg-info text-info-contrast pointer-events-none absolute right-3 bottom-10 z-10 flex max-w-[85%] items-center gap-2 rounded px-3 py-1 text-xs shadow"
    >
      <bdi className="truncate">{t('collabRosterEditedBy', { name: activity.name })}</bdi>
      {activity.address && (
        <bdi dir="ltr" className="font-mono whitespace-nowrap">
          {activity.address}
        </bdi>
      )}
    </div>
  ) : null
}
