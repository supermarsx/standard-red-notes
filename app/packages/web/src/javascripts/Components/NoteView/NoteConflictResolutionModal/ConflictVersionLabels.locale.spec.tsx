/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { SNNote } from '@standardrednotes/snjs'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ConflictDiffLegend, ConflictVersionHeader, conflictVersionWithOrigin } from './ConflictVersionLabels'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const note = { uuid: 'copy', userModifiedDate: new Date(Date.UTC(2026, 11, 8, 10, 30)) } as unknown as SNNote

describe('conflict version labels', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeAll(async () => {
    initializeI18n()
    await changeLanguage('en-US')
  })

  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(async () => {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  })

  it('heads each side with its origin and modified time, and relabels on language change', async () => {
    act(() =>
      root.render(
        <>
          <ConflictVersionHeader name="Version 2" label={{ role: 'copy', origin: 'local' }} note={note} />
          <ConflictVersionHeader name="Current version" label={{ role: 'original', origin: 'remote' }} note={note} />
          <ConflictVersionHeader name="Version 3" label={{ role: 'copy', origin: undefined }} note={note} />
        </>,
      ),
    )
    const badges = () =>
      [...host.querySelectorAll('[data-conflict-origin]')].map((badge) => [
        badge.getAttribute('data-conflict-origin'),
        badge.textContent,
      ])
    expect(badges()).toEqual([
      ['local', 'This device’s edit'],
      ['remote', 'From the server'],
      ['unknown', 'Conflict copy'],
    ])
    expect(host.querySelector('[data-conflict-origin="unknown"]')?.getAttribute('title')).toMatch(/Only the device/)
    expect(host.textContent).toContain('Modified ')
    expect(host.textContent).toContain('2026')

    await act(() => changeLanguage('pt-PT'))
    expect(badges().map(([, text]) => text)).toEqual(['Edição deste dispositivo', 'Do servidor', expect.any(String)])
    expect(badges()[2][1]).not.toBe('Conflict copy')

    await act(() => changeLanguage('de'))
    expect(badges()[1][1]).toBe('Vom Server')
  })

  it('says which side the red and the green belong to', () => {
    const t = i18n.t.bind(i18n)
    act(() =>
      root.render(
        <ConflictDiffLegend
          first={conflictVersionWithOrigin('Current version', { role: 'original', origin: 'remote' }, t)}
          second={conflictVersionWithOrigin('Version 2', { role: 'copy', origin: 'local' }, t)}
        />,
      ),
    )
    expect(host.querySelector('[data-diff-side="removed"]')?.textContent).toBe(
      'Red: only in Current version (From the server)',
    )
    expect(host.querySelector('[data-diff-side="added"]')?.textContent).toBe(
      'Green: only in Version 2 (This device’s edit)',
    )
  })
})
