/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import StorageUsagePanel from './StorageUsagePanel'
import { storageBytes } from './storageUsage'
jest.mock('@standardrednotes/snjs', () => ({ isErrorResponse: (value: { error?: unknown }) => Boolean(value.error) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLDivElement, root: Root
beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
const complete = {
  itemBytesUsed: 100,
  itemsMeasured: 1,
  itemsUnmeasured: 0,
  totalBytesUsed: 600,
  complete: true,
  components: {
    items: { bytes: 100, count: 1, complete: true },
    files: { bytes: 200, count: 1, complete: true },
    revisions: { bytes: 300, count: 1, complete: true },
  },
}
const fixture = () => ({
  sessions: { getUser: () => ({ uuid: 'operator' }) },
  legacyApi: {
    getAccountStorageUsage: jest.fn(async (): Promise<unknown> => ({ data: complete })),
    adminGetUserStorageUsage: jest.fn(async (_userUuid: string): Promise<unknown> => ({ data: complete })),
  },
})
const completeTotal = storageBytes(complete.totalBytesUsed, 'en-US')
it('uses caller storage in Account and the explicit selected target in admin', async () => {
  const app = fixture()
  await act(async () => root.render(createElement(StorageUsagePanel, { application: app as never })))
  expect(app.legacyApi.getAccountStorageUsage).toHaveBeenCalledTimes(1)
  expect(container.textContent).toContain(completeTotal)
  expect(container.textContent).toContain('Saved revisions')
  expect(container.querySelector('details')?.hasAttribute('open')).toBe(false)
  expect(container.querySelector('summary')?.textContent).toBe('What counts toward storage')
  expect(container.querySelectorAll('dl > div')).toHaveLength(3)
  expect(container.querySelector('[data-test-id="storage-total"] strong')?.className).toContain('text-2xl')
  await act(async () =>
    root.render(createElement(StorageUsagePanel, { application: app as never, userUuid: 'target' })),
  )
  expect(app.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledWith('target')
})

it('embeds without a duplicate heading and preserves partial measurements and retry', async () => {
  const app = fixture()
  app.legacyApi.getAccountStorageUsage.mockResolvedValueOnce({
    data: {
      ...complete,
      complete: false,
      totalBytesUsed: null,
      components: { ...complete.components, files: { bytes: null, count: null, complete: false } },
    },
  })
  await act(async () => root.render(createElement(StorageUsagePanel, { application: app as never, embedded: true })))
  expect(container.querySelector('h3')).toBeNull()
  expect(container.textContent).toContain('Unavailable')
  expect(container.textContent).toContain('Not fully measured')
  expect(container.textContent).not.toContain(completeTotal)
  expect(container.textContent).toContain('Time unavailable · Partial')
  expect(container.querySelector('button')?.textContent).toContain('Retry storage measurement')
  await act(async () => container.querySelector('button')!.click())
  expect(container.textContent).toContain(completeTotal)
})

it('reformats an active measurement when the locale changes without issuing a new request', async () => {
  const app = fixture()
  let finish!: (response: unknown) => void
  app.legacyApi.getAccountStorageUsage.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )

  await act(async () => root.render(createElement(StorageUsagePanel, { application: app as never })))
  const button = container.querySelector('button')
  expect(button?.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Measuring storage…')

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('button')).toBe(button)
  expect(button?.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('A medir o armazenamento…')
  expect(app.legacyApi.getAccountStorageUsage).toHaveBeenCalledTimes(1)

  const measuredAt = '2026-03-04T15:22:05.000Z'
  await act(async () =>
    finish({
      data: {
        ...complete,
        measuredAt,
        totalBytesUsed: 1_536,
        components: { ...complete.components, items: { bytes: 1_036, count: 12_345, complete: true } },
      },
    }),
  )
  const date = (locale: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' }).format(
      new Date(measuredAt),
    )
  const count = (locale: string) => new Intl.NumberFormat(locale).format(12_345)
  expect(container.textContent).toContain('1,5 kB')
  expect(container.textContent).toContain(`Registos: ${count('pt-PT')}`)
  expect(container.textContent).toContain(`Medição: ${date('pt-PT')}`)
  expect(button?.disabled).toBe(false)

  await act(() => changeLanguage('en-GB'))
  expect(container.querySelector('button')).toBe(button)
  expect(container.textContent).toContain('1.5 kB')
  expect(container.textContent).toContain(`Records: ${count('en-GB')}`)
  expect(container.textContent).toContain(`Measured: ${date('en-GB')}`)
  expect(app.legacyApi.getAccountStorageUsage).toHaveBeenCalledTimes(1)
})
it('does not automatically measure offscreen or unsupported-visibility rows', async () => {
  const app = fixture()
  await act(async () =>
    root.render(
      createElement(StorageUsagePanel, { application: app as never, userUuid: 'target', compact: true, lazy: true }),
    ),
  )
  expect(app.legacyApi.adminGetUserStorageUsage).not.toHaveBeenCalled()
  await act(async () => {
    container.querySelector('button')!.click()
    await Promise.resolve()
  })
  expect(app.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledWith('target')
})
it('limits concurrent visible measurements to four and does not dispatch queued rows after they unmount', async () => {
  const app = fixture(),
    resolvers: Array<(response: unknown) => void> = []
  app.legacyApi.adminGetUserStorageUsage.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolvers.push(resolve)
      }),
  )
  await act(async () =>
    root.render(
      createElement(
        'div',
        null,
        ...Array.from({ length: 8 }, (_, index) =>
          createElement(StorageUsagePanel, {
            key: index,
            application: app as never,
            userUuid: `user-${index}`,
            compact: true,
          }),
        ),
      ),
    ),
  )
  expect(app.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledTimes(4)
  await act(async () => root.render(null))
  await act(async () => {
    resolvers.forEach((resolve) => resolve({ data: complete }))
    await Promise.resolve()
  })
  expect(app.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledTimes(4)
})
it('rejects a late response for an old target and retains an explicit retry after measurement failure', async () => {
  const app = fixture()
  let finish!: (response: unknown) => void
  app.legacyApi.adminGetUserStorageUsage
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce({ error: { message: 'Unavailable' } })
    .mockResolvedValueOnce({ data: complete })
  await act(async () => root.render(createElement(StorageUsagePanel, { application: app as never, userUuid: 'old' })))
  await act(async () => root.render(createElement(StorageUsagePanel, { application: app as never, userUuid: 'new' })))
  await act(async () => {
    finish({ data: complete })
    await Promise.resolve()
  })
  expect(container.textContent).not.toContain(completeTotal)
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Storage usage could not be measured.')
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    'A utilização do armazenamento está temporariamente indisponível.',
  )
  expect(app.legacyApi.adminGetUserStorageUsage).toHaveBeenCalledTimes(2)
  await act(async () => {
    container.querySelector('button')!.click()
    await Promise.resolve()
  })
  expect(container.textContent).toContain(storageBytes(complete.totalBytesUsed, 'pt-PT'))
})
