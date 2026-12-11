/**
 * @jest-environment jsdom
 *
 * DiagnosticsSection render guard (MEMORY: verify UI render paths). This repo has
 * twice shipped admin UI that typechecked, tested clean and never appeared on
 * screen, so this drives the REAL renderer in jsdom and asserts the text an
 * operator would actually read.
 *
 * There is no `@testing-library/react` in this package; the harness is
 * `react-dom/client` + `act`, matching `AdminDiagnosticsTab.spec.tsx`. Nothing
 * here asserts a height, a scroll position or an overflow: jsdom has no layout
 * engine and every measurement it reports is zero, so a test that claimed to
 * check one would be proving nothing.
 *
 * The capped-claim case is the important one. A section that asks for a healthy
 * verdict on proxy evidence must paint "Unknown" and print the caveat, not "OK" —
 * that is the whole defect this contract exists to make unexpressible, and
 * `diagnosticsSections.spec.ts` pins it in the model while this pins it on screen.
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

import DiagnosticsSection from './DiagnosticsSection'
import { buildBrowserSection } from './browserSection'
import { buildWitnessBoard, readingsFrom } from './diagnosticChecks'
import {
  buildSectionModel,
  diagnosticFinding,
  diagnosticRow,
  EVIDENCE_ABSENT,
  EVIDENCE_DIRECT,
  evidenceNotAvailableHere,
  evidenceNothingToReport,
  evidenceProxy,
  evidenceUntested,
  NOT_PUBLISHED,
  READING_MEANING,
  READING_TAG,
  safeConstant,
  safeCount,
  safeEnum,
  safeNotAvailableHere,
  safeNotTested,
  safeNothingToReport,
  safeState,
  VERDICT_CHIP_LABEL,
  VERDICT_MEANING,
  VERDICTS,
  type SectionModel,
  type Verdict,
} from './diagnosticsSections'
import type { Remedy } from './diagnosticRemedies'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SECRET = 'redis://admin:hunter2@redis.internal.example:6379'

const remedy: Remedy = {
  code: 'SYNCING_SERVER_GRPC_UNBOUND',
  summary: 'Set SERVICE_PROXY_TYPE to grpc and restart the container.',
  steps: ['Set SERVICE_PROXY_TYPE=grpc', 'Restart the container'],
  effort: 'restart',
  basis: 'verified',
  because: ['The gRPC syncing proxy was not bound at boot.'],
}

const model = (): SectionModel =>
  buildSectionModel({
    id: 'websocket',
    blocks: [
      {
        heading: safeConstant('Lane and boot gate'),
        description: 'Whether the socket lane was built at boot and which operations it may offer.',
        rows: [
          diagnosticRow({
            label: safeConstant('Gateway'),
            value: safeState(true, 'attached', 'not attached'),
            verdict: 'healthy',
            evidence: EVIDENCE_DIRECT,
            note: 'A websocket gateway is attached to this process.',
          }),
          diagnosticRow({
            label: safeConstant('SYNC_ITEMS'),
            value: safeState(true, 'advertised', 'withheld'),
            verdict: 'healthy',
            evidence: evidenceProxy({
              observed: 'that the gRPC syncing proxy was bound at boot',
              cannotConfirm: 'that the handshake advertises SYNC_ITEMS',
              necessaryCondition: true,
            }),
            note: 'Read from the boot gate, not from a handshake.',
          }),
          diagnosticRow({
            label: safeConstant('Live sockets'),
            value: safeCount(undefined),
            verdict: 'healthy',
            evidence: EVIDENCE_ABSENT,
            note: 'This server build reports no socket counters.',
          }),
          diagnosticRow({
            label: safeConstant('Bound service proxy'),
            value: safeEnum(SECRET, ['grpc', 'http', 'direct-call']),
            verdict: 'informational',
            evidence: EVIDENCE_DIRECT,
            note: 'Which internal transport the gateway composed.',
          }),
        ],
        findings: [
          diagnosticFinding({
            code: safeConstant('SYNC_ITEMS_WITHHELD'),
            title: 'Note syncing is falling back to HTTP',
            detail: 'The socket stays up and carries collaboration, but SYNC_ITEMS is not negotiated.',
            verdict: 'degraded',
            evidence: EVIDENCE_DIRECT,
            remedy,
          }),
        ],
      },
      {
        heading: safeConstant('Realtime health'),
        description: 'What the attached gateway says about itself right now.',
        rows: [],
        findings: [],
        emptyNote: 'This server reported no realtime health snapshot.',
      },
    ],
  })

let container: HTMLElement
let root: Root

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const render = async (section: SectionModel): Promise<string> => {
  await act(async () => {
    root.render(createElement(DiagnosticsSection, { model: section }))
  })
  return container.textContent ?? ''
}

const chips = (): string[] => [...container.querySelectorAll('span')].map((element) => element.textContent ?? '')

/**
 * The chip rendered on ONE named row.
 *
 * Asserting on the set of chip texts is not enough here: every interesting case
 * in the fixture is a row that asked for "healthy" and must not get "OK", and a
 * section-wide `toContain('OK')` is satisfied by any other row. This reads the
 * chip out of the row it belongs to, which is what makes the capped-claim
 * assertions below able to fail.
 */
const rowChip = (label: string): string | undefined => {
  const row = [...container.querySelectorAll('tr')].find(
    (element) => element.querySelector('td')?.textContent === label,
  )
  return [...(row?.querySelectorAll('span') ?? [])].map((element) => element.textContent ?? '')[0]
}

/**
 * The VERDICT on one named row's chip, read off the element rather than its word.
 *
 * The word is copy and may change; `data-diagnostics-status` is the fact. It is
 * read from the chip inside the row's third cell, so it cannot be satisfied by a
 * chip that belongs to the block's summary or to another row.
 */
const rowStatus = (label: string): string | null => {
  const row = [...container.querySelectorAll('tr')].find(
    (element) => element.querySelector('td')?.textContent === label,
  )
  const cell = [...(row?.querySelectorAll('td') ?? [])][2]

  return cell?.querySelector('[data-diagnostics-status]')?.getAttribute('data-diagnostics-status') ?? null
}

describe('DiagnosticsSection', () => {
  it('renders the section title, its worst-verdict chip and every block heading', async () => {
    const text = await render(model())

    expect(text).toContain('WebSocket')
    expect(text).toContain('Lane and boot gate')
    expect(text).toContain('Realtime health')
    expect(text).toContain('Whether the socket lane was built at boot')
    // Worst across the whole section is the degraded finding.
    expect(chips()).toContain('Degraded')
    expect(container.querySelector('[data-diagnostics-section="websocket"]')).not.toBeNull()
  })

  it('renders each row label, its safe value and its note', async () => {
    const text = await render(model())

    expect(text).toContain('Gateway')
    expect(text).toContain('attached')
    expect(text).toContain('A websocket gateway is attached to this process.')
    expect(rowChip('Gateway')).toBe('OK')
    expect(rowStatus('Gateway')).toBe('healthy')
  })

  /**
   * *** A ROW IS READ WITHOUT SCROLLING SIDEWAYS. *** The rows were a table as
   * wide as its widest line inside a box that scrolled, with the note in a fourth
   * column that began near the right edge of the pane and ran out of view. The
   * note now takes the row's full width under the other three cells. jsdom lays
   * nothing out, so what is pinned is what the layout rests on: the same four
   * cells in the same order, each named for what it is, and no scrolling box.
   */
  it('keeps a row as four cells in order, with the note under them and no sideways scroll', async () => {
    await render(model())
    const rows = [...container.querySelectorAll('tr')]

    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const cells = [...row.children]

      expect(cells.map((cell) => cell.tagName)).toEqual(['TD', 'TD', 'TD', 'TD'])
      expect(row.getAttribute('role')).toBe('row')
      expect(cells.map((cell) => cell.getAttribute('role'))).toEqual(['cell', 'cell', 'cell', 'cell'])
      // The status chip is in the third cell and nowhere else in the row.
      expect(cells.map((cell) => cell.querySelector('[data-diagnostics-status]') !== null)).toEqual([
        false,
        false,
        true,
        false,
      ])
      // The note spans the row: it is the only cell that does.
      expect(cells.map((cell) => cell.className.split(' ').includes('col-span-3'))).toEqual([false, false, false, true])
      expect(row.closest('.overflow-x-auto')).toBeNull()
      expect(row.closest('table')?.className.split(' ')).not.toContain('min-w-max')
    }
  })

  it('paints a claim built on a proxy as Unknown, never as OK, and prints the caveat', async () => {
    const text = await render(model())

    expect(rowChip('SYNC_ITEMS')).toBe('Unknown')
    expect(rowStatus('SYNC_ITEMS')).toBe('undetermined')
    expect(text).toContain('does not establish')
    expect(text).toContain('that the handshake advertises SYNC_ITEMS')
  })

  it('distinguishes a value that was never reported from one that is bad', async () => {
    const text = await render(model())

    expect(text).toContain('not reported')
    expect(text).toContain('An unreported field is not a negative answer.')
    expect(rowChip('Live sockets')).toBe('Unknown')
    // No ROW and no block reads as not working. Asked of the rows and the block
    // headers, not of every chip on the page: the legend lists all seven.
    expect(container.querySelector('tr [data-diagnostics-status="broken"]')).toBeNull()
    expect(container.querySelector('[data-diagnostics-block] > summary [data-diagnostics-status="broken"]')).toBeNull()
  })

  it('keeps a row that was never a verdict out of the verdict vocabulary', async () => {
    await render(model())

    expect(rowChip('Bound service proxy')).toBe('Info')
  })

  it('never echoes a value that failed its closed enum', async () => {
    const text = await render(model())

    expect(text).toContain('other (unrecognised)')
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('redis.internal.example')
  })

  /**
   * *** STATUS, ONE SENTENCE, ONE ACTION — AND THE REASONING BEHIND A FOLD. ***
   *
   * Asserted on ELEMENTS, in order, and not on the text being somewhere on the
   * page: every one of these strings was already on the page when the card was
   * five paragraphs with the instruction buried in the middle of them.
   */
  it('leads a finding with its status, then one sentence, then one action, and folds the rest', async () => {
    await render(model())
    const card = container.querySelector('[data-diagnostics-finding="SYNC_ITEMS_WITHHELD"]')

    expect(card).not.toBeNull()
    expect(card?.getAttribute('data-diagnostics-finding-status')).toBe('degraded')

    // 1. the status chip is the FIRST thing in the card
    const first = card?.firstElementChild?.firstElementChild
    expect(first?.getAttribute('data-diagnostics-status')).toBe('degraded')
    // 2. then the one sentence
    expect(card?.querySelector('[data-diagnostics-finding-title]')?.textContent).toBe(
      'Note syncing is falling back to HTTP',
    )
    // 3. then the ONE action: the remedy's summary, with where the fix lives
    const action = card?.querySelector('[data-diagnostics-finding-action]')
    expect(action?.textContent).toContain('Set SERVICE_PROXY_TYPE to grpc and restart the container.')
    expect(action?.textContent).toContain('Config + restart')
    // …and the action does NOT carry the steps or the reasoning.
    expect(action?.textContent).not.toContain('Set SERVICE_PROXY_TYPE=grpc')
    expect(action?.textContent).not.toContain('was not bound at boot')

    // 4. the long detail, the steps and the evidence are in a CLOSED fold —
    //    present in the DOM, so nothing is dropped, and not open.
    const fold = card?.querySelector('details[data-diagnostics-finding-reasoning]') as HTMLDetailsElement | null
    expect(fold).not.toBeNull()
    expect(fold?.open).toBe(false)
    expect(fold?.textContent).toContain('The socket stays up and carries collaboration')
    expect(fold?.textContent).toContain('Set SERVICE_PROXY_TYPE=grpc')
    expect(fold?.textContent).toContain('The gRPC syncing proxy was not bound at boot.')

    // Order in the document: title before action before fold.
    const order = (element: Element | null | undefined): number => {
      return element ? [...(card?.querySelectorAll('*') ?? [])].indexOf(element) : -1
    }
    expect(order(card?.querySelector('[data-diagnostics-finding-title]'))).toBeLessThan(order(action))
    expect(order(action)).toBeLessThan(order(fold))
  })

  it('says a finding has no recorded fix rather than leaving the action empty', async () => {
    await render(
      buildSectionModel({
        id: 'backend',
        blocks: [
          {
            heading: safeConstant('Queues'),
            description: 'd',
            rows: [],
            findings: [
              diagnosticFinding({
                code: safeConstant('EVENT_QUEUE_SHARED'),
                title: 'Two consumers share one queue',
                detail: 'detail',
                verdict: 'broken',
                evidence: EVIDENCE_DIRECT,
              }),
            ],
          },
        ],
      }),
    )
    const action = container.querySelector('[data-diagnostics-finding-action]')

    expect(action?.textContent).toContain('No fix is recorded in this client build')
  })

  it('starts no check and offers no control of its own', async () => {
    await render(model())

    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('says in words that an empty block carried nothing', async () => {
    const text = await render(model())

    expect(text).toContain('This server reported no realtime health snapshot.')
  })

  it('falls back to its own sentence for an empty block with no note', async () => {
    const text = await render(
      buildSectionModel({
        id: 'browser',
        blocks: [{ heading: safeConstant('Secure context'), description: 'd', rows: [], findings: [] }],
      }),
    )

    expect(text).toContain('Nothing was reported for this block, so no verdict is claimed.')
    expect(container.querySelector('[data-diagnostics-block="Secure context"] summary')?.textContent).toContain(
      'Unknown',
    )
  })

  it('claims nothing for a section with no blocks at all', async () => {
    const text = await render(buildSectionModel({ id: 'account', blocks: [] }))

    expect(text).toContain('No readings were available for this section, so no verdict is claimed.')
    expect(chips()).toContain('Unknown')
    expect(chips()).not.toContain('OK')
  })

  /**
   * The unmapped-`Icon` hazard: an `Icon` whose `type` is absent from
   * `IconNameToSvgMapping.ts` renders its own name as literal text inside a
   * `label`, and both tsc and any spec that mocks `Icon` are blind to it. This
   * renderer used to be text-only and asserted it emitted no svg at all. Every
   * status has an icon now, so the assertion is the hazard itself: `Icon` is NOT
   * mocked in this file, every chip drew exactly one glyph, and nothing fell
   * back to a label.
   */
  it('draws one real glyph for every status chip and falls back to a name for none', async () => {
    await render(model())

    const statusChips = [...container.querySelectorAll('[data-diagnostics-status]')]
    expect(statusChips.length).toBeGreaterThan(5)
    for (const chip of statusChips) {
      expect(chip.querySelectorAll('svg')).toHaveLength(1)
      // Decorative: the word beside it is the accessible name.
      expect(chip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      expect((chip.textContent ?? '').trim().length).toBeGreaterThan(0)
    }
    expect(container.querySelectorAll('label')).toHaveLength(0)
  })

  /**
   * Every status, side by side, in the legend each section carries: a word, a
   * glyph and the gloss. Seven verdicts, seven DISTINCT glyphs — a status that
   * differed from another only by colour would fail here.
   */
  it('lists every status in its legend with a word, a distinct glyph and what it means', async () => {
    const text = await render(model())
    const legend = container.querySelector('[data-diagnostics-legend]')
    const entries = [...(legend?.querySelectorAll('[data-diagnostics-status]') ?? [])]

    expect(entries.map((entry) => entry.getAttribute('data-diagnostics-status')).sort()).toEqual([...VERDICTS].sort())
    const glyphs = entries.map((entry) => entry.querySelector('svg')?.innerHTML ?? '')
    expect(new Set(glyphs).size).toBe(VERDICTS.length)
    for (const verdict of VERDICTS) {
      expect(legend?.textContent).toContain(VERDICT_CHIP_LABEL[verdict])
      expect(text).toContain(VERDICT_MEANING[verdict])
    }
  })
})

/**
 * *** THE THREE SILENCES, ON SCREEN. ***
 *
 * The model has always kept "a value arrived", "we asked and nothing came back"
 * and "nothing publishes this" apart, and the screen printed the last two as two
 * sentences in the value column that a reader had to parse. Each row now carries
 * `data-diagnostics-reading`, the two silences carry a tag, and each block states
 * its own census.
 */
describe('DiagnosticsSection — the silences', () => {
  const threeReadings = (): SectionModel =>
    buildSectionModel({
      id: 'browser',
      blocks: [
        {
          heading: safeConstant('Readings'),
          description: 'One row of each reading.',
          rows: [
            diagnosticRow({
              label: safeConstant('Answered'),
              value: safeState(true, 'attached', 'not attached'),
              verdict: 'healthy',
              evidence: EVIDENCE_DIRECT,
              note: 'the server answered',
            }),
            diagnosticRow({
              label: safeConstant('Unanswered'),
              value: safeCount(undefined),
              verdict: 'healthy',
              evidence: EVIDENCE_ABSENT,
              note: 'nothing came back',
            }),
            diagnosticRow({
              label: safeConstant('Unpublished'),
              value: NOT_PUBLISHED,
              verdict: 'informational',
              evidence: evidenceNotAvailableHere('No endpoint publishes this field.'),
              note: 'nothing publishes it',
            }),
            diagnosticRow({
              label: safeConstant('Not exposed'),
              value: safeNotAvailableHere('this browser does not expose it'),
              verdict: 'informational',
              evidence: evidenceNotAvailableHere('This browser has no such API.'),
              note: 'the browser does not offer it',
            }),
            diagnosticRow({
              label: safeConstant('Nothing happened'),
              value: safeNothingToReport('no failure recorded'),
              verdict: 'informational',
              evidence: evidenceNothingToReport('The counters were reported and read zero.'),
              note: 'the last failure, had there been one',
            }),
            diagnosticRow({
              label: safeConstant('Untested'),
              value: safeNotTested('run it from this pane'),
              verdict: 'healthy',
              evidence: evidenceUntested('run “File round trip” on the Checks tab'),
              note: 'what the check does',
            }),
          ],
          findings: [],
        },
      ],
    })

  const readingOfRow = (label: string): string | null => {
    const row = [...container.querySelectorAll('tr')].find(
      (element) => element.querySelector('td')?.textContent === label,
    )
    expect(row).toBeDefined()

    return row?.getAttribute('data-diagnostics-reading') ?? null
  }

  it('tags each row with the reading its own value establishes', async () => {
    await render(threeReadings())

    expect(readingOfRow('Answered')).toBe('answered')
    expect(readingOfRow('Unanswered')).toBe('unanswered')
    expect(readingOfRow('Unpublished')).toBe('unavailable')
    expect(readingOfRow('Not exposed')).toBe('unavailable')
    expect(readingOfRow('Nothing happened')).toBe('not-applicable')
    expect(readingOfRow('Untested')).toBe('untested')
  })

  /**
   * The split that this whole change is for. Four rows with no value used to read
   * alike — "not reported", Unknown — and here each has its own status: only the
   * one that was asked for and did not arrive is unknown.
   */
  it('gives each kind of silence its own status, and only one of them is unknown', async () => {
    await render(threeReadings())

    expect(rowStatus('Unanswered')).toBe('undetermined')
    expect(rowStatus('Unpublished')).toBe('not-applicable')
    expect(rowStatus('Not exposed')).toBe('not-applicable')
    expect(rowStatus('Nothing happened')).toBe('not-applicable')
    expect(rowStatus('Untested')).toBe('untested')
    expect(rowChip('Untested')).toBe('Not tested')
    expect(rowChip('Nothing happened')).toBe('N/A')
    // The reason is printed with the row, so "not applicable" is never bare.
    expect(container.textContent).toContain('The counters were reported and read zero.')
    expect(container.textContent).toContain('This browser has no such API.')
    expect(container.textContent).toContain('Not tested yet: run “File round trip” on the Checks tab.')
  })

  it('prints a tag for each silence and none for a value', async () => {
    await render(threeReadings())

    const tagsIn = (label: string): string[] => {
      const row = [...container.querySelectorAll('tr')].find(
        (element) => element.querySelector('td')?.textContent === label,
      )
      const note = [...(row?.querySelectorAll('td') ?? [])][3]

      return [...note.querySelectorAll('span')].map((element) => element.textContent ?? '')
    }

    expect(tagsIn('Answered')).toEqual([])
    expect(tagsIn('Unanswered')).toEqual([READING_TAG.unanswered])
    expect(tagsIn('Unpublished')).toEqual([READING_TAG.unavailable])
    expect(tagsIn('Not exposed')).toEqual([READING_TAG.unavailable])
    expect(tagsIn('Nothing happened')).toEqual([READING_TAG['not-applicable']])
    expect(tagsIn('Untested')).toEqual([READING_TAG.untested])
  })

  /**
   * The verdict chip must stay the FIRST span in a row. Two specs and the whole
   * Admin tab suite read a row's chip that way, and a tag rendered before it would
   * silently redirect sixty assertions onto the wrong element.
   */
  it('keeps the verdict chip as the first span in every row', async () => {
    await render(threeReadings())

    for (const label of ['Answered', 'Unanswered', 'Unpublished', 'Not exposed', 'Nothing happened', 'Untested']) {
      expect(rowChip(label)).toBeDefined()
      expect(Object.values(VERDICT_CHIP_LABEL)).toContain(rowChip(label))
    }
  })

  it('states each block’s own census, so a block of silences is visible as one', async () => {
    await render(threeReadings())
    const block = container.querySelector('[data-diagnostics-block="Readings"]')

    expect(block?.getAttribute('data-diagnostics-census')).toBe(
      'answered=1,unanswered=1,untested=1,not-applicable=1,unavailable=2',
    )
    // The header counts STATUSES, worst first: it is what a reader scans for.
    expect(block?.querySelector('[data-diagnostics-block-counts]')?.textContent).toBe(
      '1 unknown · 1 not tested · 1 OK · 3 n/a',
    )
  })

  it('explains every reading once per section, including the one with no tag', async () => {
    const text = await render(threeReadings())

    expect(text).toContain(READING_MEANING.answered)
    expect(text).toContain(READING_MEANING.unanswered)
    expect(text).toContain(READING_MEANING.untested)
    expect(text).toContain(READING_MEANING['not-applicable'])
    expect(text).toContain(READING_MEANING.unavailable)
    expect(text).toContain(READING_TAG.unanswered)
  })

  it('updates readings, counts, tags and legends when the language changes', async () => {
    try {
      await render(threeReadings())
      const block = container.querySelector('[data-diagnostics-block="Readings"]')
      const row = block?.querySelector('[data-diagnostics-reading="unanswered"]')
      const untestedValue = block?.querySelector('[data-diagnostics-reading="untested"] td:nth-child(2)')
      const legend = container.querySelector('[data-diagnostics-legend]')

      expect(row?.querySelector('[title]')?.getAttribute('title')).toBe(READING_MEANING.unanswered)
      expect(untestedValue?.textContent).toBe('not tested (run it from this pane)')

      await act(() => changeLanguage('pt-PT'))
      expect(block?.querySelector('[data-diagnostics-block-counts]')?.textContent).toContain('1 desconhecido')
      expect(row?.querySelector('[title]')?.textContent).toBe('sem resposta')
      expect(row?.querySelector('td:nth-child(2)')?.textContent).toBe('não comunicado')
      expect(untestedValue?.textContent).toBe('não testado (execute a verificação neste painel)')
      expect(row?.querySelector('[title]')?.getAttribute('title')).toBe(
        'esta versão pediu o valor e não recebeu resposta',
      )
      expect(legend?.textContent).toContain('a funcionar com limitações')

      await act(() => changeLanguage('ar'))
      expect(block?.querySelector('[data-diagnostics-block-counts]')?.textContent).toContain(
        `غير معروف (${(1).toLocaleString('ar')})`,
      )
      expect(row?.querySelector('[title]')?.textContent).toBe('لا إجابة')
      expect(untestedValue?.textContent).toBe('لم يُختبر (شغّل الفحص من هذه اللوحة)')
      expect(legend?.textContent).toContain('يعمل مع قيود')
      expect(block?.getAttribute('data-diagnostics-census')).toBe(
        'answered=1,unanswered=1,untested=1,not-applicable=1,unavailable=2',
      )
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('localizes a browser report on screen while preserving its portable diagnostic rows', async () => {
    const section = buildBrowserSection()
    try {
      await render(section)
      const requirements = container.querySelector('[data-diagnostics-block="Hard requirements"]')
      expect(requirements?.querySelector('summary')?.textContent).toContain('Hard requirements')

      await act(() => changeLanguage('pt-PT'))
      expect(requirements?.querySelector('summary')?.textContent).toContain('Requisitos essenciais')
      expect(requirements?.textContent).toContain('Importação, encriptação e desencriptação AES-GCM')
      expect(requirements?.textContent).toContain('Uma falha impede este navegador de ler ou guardar')

      await act(() => changeLanguage('ru'))
      expect(requirements?.querySelector('summary')?.textContent).toContain('Обязательные требования')
      expect(requirements?.textContent).toContain('Конструктор WebSocket')
      expect(section.reportLines.join('\n')).toContain('WebSocket constructor')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates browser storage labels, notes and outcomes without changing report values', async () => {
    const section = buildBrowserSection({
      observations: { localStorageWrite: 'threw', storageEstimate: 'timed-out', storagePersisted: true },
    })
    try {
      await render(section)
      const storage = container.querySelector('[data-diagnostics-block="Storage"]')
      const cells = (label: string) =>
        [...(storage?.querySelectorAll('tr') ?? [])]
          .find((row) => row.querySelector('td')?.textContent === label)
          ?.querySelectorAll('td')

      expect(cells('Storage estimate call')?.[1].textContent).toBe('timed-out')
      await act(() => changeLanguage('pt-PT'))
      expect(cells('Pedido de estimativa do armazenamento')?.[1].textContent).toBe('tempo limite excedido')
      expect(cells('Armazenamento persistente')?.[1].textContent).toBe('autorizado')
      expect(cells('Teste de escrita em localStorage')?.[3].textContent).toContain(
        'O teste escreve uma chave temporária',
      )
      expect(section.reportLines.join('\n')).toContain('Storage estimate call: timed-out')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates supporting capability readings and explains the clipboard presence check', async () => {
    const section = buildBrowserSection({
      observations: { clipboardWritePresent: true, serviceWorkerControlling: false, visibilityState: 'hidden' },
    })
    try {
      await render(section)
      const supporting = container.querySelector('[data-diagnostics-block="Supporting capabilities"]')
      expect(supporting?.textContent).toContain('Presence only')

      await act(() => changeLanguage('pt-PT'))
      expect(supporting?.textContent).toContain('Service worker a controlar esta página')
      expect(supporting?.textContent).toContain('sem controlo')
      expect(supporting?.textContent).toContain('Visibilidade da página')
      expect(supporting?.textContent).toContain('oculta')
      expect(supporting?.textContent).toContain('O diagnóstico verifica apenas a presença da API.')
      expect(supporting?.textContent).not.toContain('Presence only')
      expect(section.reportLines.join('\n')).toContain('Page visibility: hidden')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates security-policy labels and clock directions while preserving portable readings', async () => {
    const section = buildBrowserSection({
      observations: { engine: 'webkit', platform: 'ios', shellCacheBuild: 'another-build' },
      csp: { total: 4, enforced: 4, armedForMs: 2000, byDirective: { 'script-src': 3, other: 1 } },
      clock: { serverCapturedAtMs: 0, localReceivedAtMs: 90_000 },
    })
    try {
      await render(section)
      const policy = container.querySelector('[data-diagnostics-block="Page policy and app shell"]')
      const clock = container.querySelector('[data-diagnostics-block="Clock"]')

      expect(policy?.textContent).toContain('Refusals under script-src')
      expect(policy?.textContent).toContain('2s')
      expect(clock?.textContent).toContain('1m 30s ahead of the server')
      await act(() => changeLanguage('pt-PT'))
      expect(policy?.textContent).toContain('Violações na diretiva script-src')
      expect(policy?.textContent).toContain('Violações numa diretiva não reconhecida')
      expect(policy?.textContent).toContain('outra versão')
      expect(policy?.textContent).toContain('2 s')
      expect(clock?.textContent).toContain('1 min 30 s adiantado em relação ao servidor')
      expect(container.querySelector('[data-diagnostics-block="Browser identity"]')?.textContent).toContain(
        'Motor do navegador',
      )
      await act(() => changeLanguage('ar'))
      const { format } = new Intl.NumberFormat('ar')
      expect(policy?.textContent).toContain(`${format(2)} ث`)
      expect(clock?.textContent).toContain(`متقدّم على الخادم بمقدار ${format(1)} د ${format(30)} ث`)
      expect(section.reportLines.join('\n')).toContain('Offset from the server clock: 1m 30s ahead of the server')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates Assistant chat accounting copy without changing failure codes or retained-storage readings', async () => {
    const section = buildBrowserSection({
      assistantHistory: {
        failures: 1,
        recoveries: 0,
        active: true,
        latest: { code: 'STORAGE_RECORD_LIMIT', stage: 'validate' },
      },
      assistantChatStorage: {
        activeChats: 4,
        trashedChats: 2,
        deletedChats: 3,
        deletedResidualRecords: 7,
        writerRecords: 600,
        budgetedWriterRecords: 512,
        budgetedSerializedUnits: 4000,
        trashedSerializedUnits: 3000,
        deletedSerializedUnits: 2000,
        trashRetentionDays: 30,
        lifecycleRecords: 5,
        invalidRecords: 1,
        serializedUnits: 9000,
        limits: { chats: 100, writersPerChat: 64, records: 512, serializedUnits: 16777216, recordUnits: 1048576 },
      },
    })
    try {
      await render(section)
      const assistant = container.querySelector('[data-diagnostics-block="Assistant chat persistence"]')
      const row = (label: string) =>
        [...(assistant?.querySelectorAll('tr') ?? [])]
          .find((element) => element.querySelector('td')?.textContent === label)
          ?.querySelectorAll('td')

      expect(row('Assistant active writer records')?.[1].textContent).toBe('512')
      await act(() => changeLanguage('pt-PT'))
      expect(row('Registos ativos de escritores do Assistente')?.[1].textContent).toBe('512')
      expect(row('Último código de falha ao guardar uma conversa do Assistente')?.[1].textContent).toBe(
        'STORAGE_RECORD_LIMIT',
      )
      expect(row('Unidades de armazenamento serializado do Assistente')?.[3].textContent).toContain(
        'Unidades de código UTF-16',
      )
      expect(section.reportLines.join('\n')).toContain('Assistant writer records: 600')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates browser finding headlines and preserves the storage-specific explanation on a language change', async () => {
    const section = buildBrowserSection({
      observations: { secureContext: false, storageUsedFraction: 0.99, storagePersisted: true },
    })
    try {
      await render(section)
      const insecure = container.querySelector('[data-diagnostics-finding="INSECURE_CONTEXT"]')
      const quota = container.querySelector('[data-diagnostics-finding="ORIGIN_STORAGE_NEARLY_FULL"]')
      expect(insecure?.textContent).toContain('This page is not a secure context')
      expect(container.textContent).toContain('90-100%')

      await act(() => changeLanguage('pt-PT'))
      expect(insecure?.textContent).toContain('Esta página não é um contexto seguro')
      expect(container.textContent).toContain('90–100%')
      expect(quota?.textContent).toContain('O armazenamento persistente protege a base de dados local')
      expect(quota?.querySelector('ol')?.textContent).toContain('A base de dados local fica protegida da remoção')

      const nonPersistent = buildBrowserSection({
        observations: { storageUsedFraction: 0.99, storagePersisted: false },
      })
      await render(nonPersistent)
      expect(quota?.textContent).toContain('o navegador pode eliminar os dados locais')
      expect(quota?.textContent).not.toContain('O armazenamento persistente protege')
      expect(quota?.querySelector('ol')?.textContent).toContain('o navegador pode eliminar a base de dados local')
      expect(section.reportLines.join('\n')).toContain('INSECURE_CONTEXT')

      await act(() => changeLanguage('tr'))
      expect(container.textContent).toContain('%90–%100')
      const overQuota = buildBrowserSection({ observations: { storageUsedFraction: 1.24 } })
      await render(overQuota)
      expect(container.textContent).toContain('%100’ün üzerinde')
      expect(overQuota.reportLines.join('\n')).toContain('Origin storage used: over 100%')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates browser remediation steps and interpolates the missing capability when the language changes', async () => {
    const section = buildBrowserSection({
      observations: { secureContext: false, loopbackOrigin: true, workerPresent: false },
    })
    try {
      await render(section)
      const insecure = container.querySelector('[data-diagnostics-finding="INSECURE_CONTEXT"]')
      const transport = container.querySelector('[data-diagnostics-finding="TRANSPORT_UNSUPPORTED_BROWSER"]')
      expect(insecure?.querySelector('[data-diagnostics-finding-action]')?.textContent).toContain(
        'Serve this app over HTTPS',
      )

      await act(() => changeLanguage('pt-PT'))
      expect(insecure?.querySelector('[data-diagnostics-finding-action]')?.textContent).toContain(
        'Sirva a aplicação por HTTPS ou abra-a em localhost.',
      )
      expect(insecure?.querySelector('ol')?.textContent).toContain('Configure TLS à frente do contentor')
      expect(insecure?.querySelector('ul')?.textContent).toContain('A origem usa loopback.')
      expect(transport?.querySelector('[data-diagnostics-finding-action]')?.textContent).toContain(
        'Falta Worker neste navegador.',
      )
      expect(transport?.querySelector('ol')?.textContent).toContain(
        'A secção WebSocket mostra a mesma limitação com o código unsupported-browser.',
      )
      expect(section.headline?.remedy?.summary).toContain('Serve this app over HTTPS')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates the evidence caveats on both rows and findings when the language changes', async () => {
    const section = buildBrowserSection({
      observations: { workerPresent: false, webSocketPresent: true, subtlePresent: true },
      witnesses: buildWitnessBoard({ checks: readingsFrom({}), cryptoWorks: true }),
    })
    try {
      await render(section)
      const finding = container.querySelector('[data-diagnostics-finding="TRANSPORT_UNSUPPORTED_BROWSER"]')
      expect(finding?.querySelector('details')?.textContent).toContain('Its failure is conclusive')
      expect(container.textContent).toContain('This browser has no navigator.deviceMemory')
      expect(container.textContent).toContain('this browser hashed and round-tripped an encryption with Web Crypto')

      await act(() => changeLanguage('pt-PT'))
      expect(finding?.querySelector('details')?.textContent).toContain('A falha da condição é conclusiva.')
      expect(finding?.querySelector('details')?.textContent).toContain(
        'a ausência de pelo menos um dos construtores Worker, WebSocket e IndexedDB',
      )
      expect(container.textContent).toContain('Este navegador não disponibiliza navigator.deviceMemory.')
      expect(container.textContent).toContain('este navegador acabou de calcular um hash, encriptar e desencriptar')

      await act(() => changeLanguage('ru'))
      expect(finding?.querySelector('details')?.textContent).toContain(
        'Если условие не выполняется, результат однозначен.',
      )
      expect(container.textContent).toContain('Браузер не предоставляет navigator.deviceMemory.')
      expect(container.textContent).toContain('наличие конструктора WebSocket на этой странице')
      expect(container.textContent).toContain('запустите все проверки')
      expect(finding?.getAttribute('data-diagnostics-finding-status')).toBe('broken')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})

/**
 * *** THE NOISE COLLAPSES, AND THE ROWS STAY IN THE DOM. ***
 *
 * The second half is the one that matters most here. If a collapsed block omitted
 * its rows, the poisoned-sentinel sweeps in `AdminDiagnosticsTab.spec.tsx` — which
 * read `container.textContent` — would pass because the rows they assert about
 * were never rendered. That is the recorded failure mode "an absence assertion
 * over a row that was never rendered proved nothing", and a closed `<details>` is
 * what avoids it: the content is present, styled away by the browser.
 */
describe('DiagnosticsSection — collapsing', () => {
  const blockFor = (heading: string): HTMLDetailsElement => {
    const element = container.querySelector(`[data-diagnostics-block="${heading}"]`)
    expect(element).not.toBeNull()

    return element as HTMLDetailsElement
  }

  /**
   * What the BROWSER does when the operator clicks a `<summary>`: it flips `open`
   * itself and fires `toggle`. jsdom does not do that for a synthetic click, so it
   * is done here in the same order — and the handler being wired is then asserted
   * through `data-diagnostics-open`, not assumed.
   */
  const toggle = async (heading: string, next: boolean) => {
    const element = blockFor(heading)
    await act(async () => {
      element.open = next
      element.dispatchEvent(new Event('toggle'))
    })
  }

  it('wires the toggle handler, so the component’s state follows the operator', async () => {
    await render(model())
    expect(blockFor('Realtime health').getAttribute('data-diagnostics-open')).toBe('false')

    await toggle('Realtime health', true)

    // If `onToggle` were not wired, the state would still read false here while
    // `.open` read true — which is exactly the pair of readings a mutation hid
    // behind, so this is asserted on its own rather than only in passing.
    expect(blockFor('Realtime health').getAttribute('data-diagnostics-open')).toBe('true')
  })

  it('opens a block with a finding and collapses one with nothing to act on', async () => {
    await render(model())

    expect(blockFor('Lane and boot gate').open).toBe(true)
    expect(blockFor('Realtime health').open).toBe(false)
  })

  /**
   * One heading per verdict, deliberately. The open state is React state seeded
   * ONCE on mount, and the block is keyed by its heading — so re-rendering the
   * same heading with a different verdict reuses the instance and keeps the
   * operator's own toggle, which is the behaviour the next test pins. Reusing one
   * heading here would therefore test the wrong thing and pass for the wrong
   * reason.
   */
  it('opens a block whose rows alone keep the section off OK, and keeps every other one closed', async () => {
    const rowOnly = (verdict: Verdict): SectionModel =>
      buildSectionModel({
        id: 'backend',
        blocks: [
          {
            heading: safeConstant(`Rows ${verdict}` as 'Rows'),
            description: 'd',
            rows: [
              diagnosticRow({
                label: safeConstant('Row'),
                value: safeState(false, 'connected', 'disconnected'),
                verdict,
                evidence: EVIDENCE_DIRECT,
                note: 'n',
              }),
            ],
            findings: [],
          },
        ],
      })

    // An unknown or untested row is what the section's summary line names as
    // the reason it is not OK, so the block holding it is open: a headline that
    // says "Not tested: Socket ticket" over a folded block would make the reader
    // hunt for the row it just named.
    for (const verdict of ['broken', 'degraded', 'undetermined', 'untested'] as const) {
      await render(rowOnly(verdict))
      expect(blockFor(`Rows ${verdict}`).open).toBe(true)
    }
    for (const verdict of ['healthy', 'informational', 'not-applicable'] as const) {
      await render(rowOnly(verdict))
      expect(blockFor(`Rows ${verdict}`).open).toBe(false)
    }
  })

  /**
   * *** THE TAB RE-READS THE TRANSPORT EVERY TWO SECONDS. ***
   *
   * Each poll rebuilds the section models, so a `<details open>` driven straight
   * from the model would snap shut under the operator's hands twice a second —
   * while they were reading the block they had just opened. The open state is React
   * state seeded once on mount and updated only by the element's own `toggle`
   * event, and this is what proves it: open a collapsed block by hand, re-render
   * with a FRESH model object, and it is still open.
   */
  it('keeps a block the operator opened open across a re-render', async () => {
    await render(model())
    const quiet = blockFor('Realtime health')
    expect(quiet.open).toBe(false)
    expect(quiet.getAttribute('data-diagnostics-open')).toBe('false')

    await toggle('Realtime health', true)
    expect(blockFor('Realtime health').open).toBe(true)
    // *** BOTH, AND THE SECOND IS THE LOAD-BEARING ONE. *** `.open` alone cannot
    // tell "the component's state followed the operator" from "the state is stale
    // and React happened not to write over the attribute", because React does not
    // rewrite an attribute whose rendered value has not changed.
    expect(blockFor('Realtime health').getAttribute('data-diagnostics-open')).toBe('true')

    // A fresh model, as the two-second poll produces.
    await render(model())
    expect(blockFor('Realtime health').open).toBe(true)
    expect(blockFor('Realtime health').getAttribute('data-diagnostics-open')).toBe('true')
  })

  it('keeps every row of a collapsed block in the DOM and in the rendered text', async () => {
    const text = await render(model())

    expect(blockFor('Realtime health').open).toBe(false)
    // The empty note of the collapsed block is still readable text.
    expect(text).toContain('This server reported no realtime health snapshot.')

    // And with rows: a collapsed block's rows are present and queryable.
    const collapsedRows = buildSectionModel({
      id: 'browser',
      blocks: [
        {
          heading: safeConstant('Quiet'),
          description: 'd',
          rows: [
            // A row with nothing to act on — a settled absence — so the block is
            // collapsed. (An UNANSWERED row would open it now: that is the reason
            // the section is not OK, and the next assertion pins it.)
            diagnosticRow({
              label: safeConstant('Storage estimate call'),
              value: safeNothingToReport('no failure recorded'),
              verdict: 'informational',
              evidence: evidenceNothingToReport('The counters were reported and read zero.'),
              note: 'n',
            }),
          ],
          findings: [],
        },
      ],
    })
    const quiet = await render(collapsedRows)

    expect(blockFor('Quiet').open).toBe(false)
    expect(quiet).toContain('Storage estimate call')
    expect(quiet).toContain('nothing to report (no failure recorded)')
    expect(blockFor('Quiet').querySelectorAll('tbody tr')).toHaveLength(1)
  })

  /**
   * *** AND THE OTHER DIRECTION, WHICH IS THE ONE A MUTATION GOT PAST. ***
   *
   * The test above opens a block the model wanted CLOSED, so a mutant that
   * re-applied the model's opinion only when it said OPEN survived it: nothing
   * forced that block. The harm is symmetrical — an operator who collapses a noisy
   * open block has it forced back open two seconds later, which is worse than the
   * other way round because the open blocks are the long ones. So this closes one
   * the model wanted open and re-renders.
   */
  it('keeps a block the operator closed closed across a re-render', async () => {
    await render(model())
    const loud = blockFor('Lane and boot gate')
    expect(loud.open).toBe(true)

    await toggle('Lane and boot gate', false)
    expect(blockFor('Lane and boot gate').open).toBe(false)
    expect(blockFor('Lane and boot gate').getAttribute('data-diagnostics-open')).toBe('false')

    await render(model())
    expect(blockFor('Lane and boot gate').open).toBe(false)
    expect(blockFor('Lane and boot gate').getAttribute('data-diagnostics-open')).toBe('false')
  })

  /**
   * The disclosure control is a `<summary>`, not a `<button>`. The existing
   * assertion that a section renders no button is what keeps "a run can only be
   * started in one place" honest, and a disclosure control must not spend it.
   */
  it('uses a summary rather than a button as its disclosure control', async () => {
    await render(model())

    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(container.querySelectorAll('[data-diagnostics-block] > summary').length).toBe(model().blocks.length)
  })

  it('names the block and its verdict in the summary, so a collapsed block is still an index', async () => {
    await render(model())
    const summary = blockFor('Realtime health').querySelector('summary')?.textContent ?? ''

    expect(summary).toContain('Realtime health')
    expect(summary).toContain('Unknown')
  })
})
