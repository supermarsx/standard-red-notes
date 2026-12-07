/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { estimateStorage } from '@/Utils/StorageQuota'
import { PrefKey } from '@standardnotes/snjs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Storage from './Storage'
import { BYTES_PER_GB, BYTES_PER_MB } from './storageCap'
import { cacheKeyFor, saveCachedSnapshot } from './storageDisplay'

jest.mock('@/Hooks/usePreference', () => ({
  __esModule: true,
  default: () => 2.5 * 1024 * 1024 * 1024,
}))
jest.mock('@/Utils/StorageQuota', () => ({
  ...jest.requireActual('@/Utils/StorageQuota'),
  estimateStorage: jest.fn(),
}))
jest.mock('@/Utils/Storage/StorageUsageManager', () => ({
  isStorageUsageScanAvailable: () => false,
  scanStorageUsage: jest.fn(),
}))
jest.mock('@/Utils/LocalStorageHealth', () => ({ reportStorageEstimate: jest.fn() }))
jest.mock('@/Components/Dropdown/Dropdown', () => ({
  __esModule: true,
  default: ({ label, items, value }: { label: string; items: { label: string; value: string }[]; value: string }) => (
    <select aria-label={label} value={value} onChange={() => undefined}>
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('preserves the custom storage cap, raw stored type and selection during a live switch', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const identifier = 'workspace-storage-test'
  const setPreference = jest.fn()
  const application = { identifier, setPreference, items: { findItem: () => undefined } } as unknown as WebApplication
  jest.mocked(estimateStorage).mockResolvedValue({
    usage: 1.5 * BYTES_PER_GB,
    quota: 4 * BYTES_PER_GB,
    usedFraction: 0.375,
  })
  saveCachedSnapshot(identifier, {
    totalBytes: BYTES_PER_MB,
    itemCount: 2,
    buckets: [
      { contentType: 'SN|UnknownFixture', bytes: BYTES_PER_MB / 2, count: 1 },
      { contentType: 'SN|ItemsKey', bytes: BYTES_PER_MB / 2, count: 1 },
    ],
    sources: [
      { id: 'items', label: 'Items database', bytes: BYTES_PER_MB, count: 1 },
      { id: 'cache:tenant-raw', label: 'Cache — tenant-raw', bytes: BYTES_PER_MB / 2, count: 2 },
    ],
    largest: [
      { uuid: 'fixture-uuid', contentType: 'SN|UnknownFixture', title: 'fixture', bytes: BYTES_PER_MB / 2 },
      { uuid: 'fixture-key-uuid', contentType: 'SN|ItemsKey', title: 'fixture', bytes: BYTES_PER_MB / 2 },
    ],
    done: true,
  })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const cached = localStorage.getItem(cacheKeyFor(identifier))
  try {
    await act(async () => root.render(<Storage application={application} />))
    expect(container.textContent).toContain('1.5 GB used of 2.5 GB limit (60.0%)')
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    await act(async () => checkbox.click())
    expect(checkbox.checked).toBe(true)

    await act(async () => changeLanguage('de'))
    expect(container.textContent?.replace(/\u00a0/g, ' ')).toContain('1,5 GB vom Limit von 2,5 GB belegt (60,0 %)')
    expect(container.querySelector('h2')?.textContent).toBe('Speicher')
    expect(container.textContent).toContain('Eintragsdatenbank')
    expect(container.textContent).toContain('Cache · tenant-raw')
    expect(container.querySelector('code')?.textContent).toBe('SN|UnknownFixture')
    expect(container.textContent).toContain('Verschlüsselungsschlüssel zum Schutz gespeicherter Einträge.')
    expect(container.textContent).toContain('Von der App oder einer installierten Erweiterung gespeicherte Daten.')
    expect(container.textContent).toContain('fixture-key-uuid')
    expect(container.textContent).toContain('fixture-uuid')
    expect(container.querySelector('input[type="number"]')).toHaveProperty('value', '2.5')
    expect(container.querySelector('input[type="checkbox"]')).toBe(checkbox)
    expect(checkbox.checked).toBe(true)
    expect(setPreference).not.toHaveBeenCalledWith(PrefKey.StorageMaxUsageBytes, expect.anything())
    expect(estimateStorage).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(cacheKeyFor(identifier))).toBe(cached)

    const unitOptions = () =>
      Array.from(container.querySelectorAll<HTMLOptionElement>('select option[value="MB"], select option[value="GB"]'))
    expect(unitOptions().map((option) => option.textContent)).toEqual(['MB', 'GB'])
    await act(async () => changeLanguage('fr'))
    expect(unitOptions().map((option) => option.textContent)).toEqual(['Mo', 'Go'])
    await act(async () => changeLanguage('ru'))
    expect(unitOptions().map((option) => option.textContent)).toEqual(['МБ', 'ГБ'])
    expect(unitOptions()[0].parentElement).toHaveProperty('value', 'GB')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
  }
})
