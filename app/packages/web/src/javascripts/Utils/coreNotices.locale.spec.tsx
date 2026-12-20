/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { MobileDeviceInterface } from '@standardrednotes/services'
import { AppleIAPProductId, type InternalEventBusInterface } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { WebAlertService } from '@standardrednotes/ui-services'
import { PurchaseFlowController } from '@/Controllers/PurchaseFlow/PurchaseFlowController'
import { achievementUnlockToastIcon } from '@/Achievements/AchievementTrophy'
import { calendarEventToICS, reminderToICS } from '@/Utils/ICS/icsAdapters'
import { staticDemoNoteContents } from '@/Application/StaticDemoNotes'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

beforeEach(async () => {
  await changeLanguage('en-US')
})

afterAll(async () => {
  await changeLanguage('en-US')
})

const purchaseController = () =>
  new PurchaseFlowController(
    {} as never,
    {} as never,
    {} as never,
    new WebAlertService(),
    { purchaseSubscriptionIAP: jest.fn(async () => undefined) } as unknown as MobileDeviceInterface,
    {} as never,
    {} as never,
    {} as InternalEventBusInterface,
  )

it('updates an open failed-purchase notice as the language changes', async () => {
  const controller = purchaseController()
  try {
    await controller.beginIosIapPurchaseFlow(AppleIAPProductId.ProPlanYearly)
    const dialog = document.querySelector('.sk-modal')
    expect(dialog?.textContent).toContain('Your purchase was canceled or failed. Please try again.')
    await changeLanguage('pt-PT')
    expect(dialog?.textContent).toContain('A compra foi cancelada ou falhou. Tente novamente.')
    await changeLanguage('de')
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog?.textContent).toContain(
      'Dein Kauf wurde abgebrochen oder ist fehlgeschlagen. Bitte versuche es erneut.',
    )
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
  }
})

it('relocalizes the trophy name of a toast that is already on screen', async () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => {
    root.render(<>{achievementUnlockToastIcon({ threshold: 1000 })}</>)
  })
  const trophy = () => container.querySelector('svg')?.getAttribute('aria-label')
  expect(trophy()).toBe('Gold achievement trophy')

  await act(async () => {
    await changeLanguage('pt-PT')
  })
  expect(trophy()).toBe('Troféu de conquista de ouro')

  await act(async () => {
    await changeLanguage('ar')
  })
  expect(trophy()).toBe('كأس إنجاز ذهبية')

  act(() => root.unmount())
})

it('names untitled calendar exports and reminders in the export language', async () => {
  const reminder = { id: 'r', dueAt: '2026-06-20T09:00:00.000Z', recurrence: { frequency: 'none' as const } }
  const event = { id: 'e', date: '2026-07-04', title: '' }

  expect(reminderToICS(reminder, 'n', '  ').title).toBe('Reminder')
  expect(calendarEventToICS(event, 'n', 'Plans')).toMatchObject({ title: 'Untitled event', description: 'From: Plans' })

  await changeLanguage('pt-PT')
  expect(reminderToICS(reminder, 'n').title).toBe('Lembrete')
  expect(calendarEventToICS(event, 'n', 'Plans')).toMatchObject({
    title: 'Evento sem título',
    description: 'De: Plans',
  })

  await changeLanguage('de')
  expect(reminderToICS(reminder, 'n').title).toBe('Erinnerung')
  expect(calendarEventToICS(event, 'n', 'Plans')).toMatchObject({
    title: 'Termin ohne Titel',
    description: 'Aus Notiz: Plans',
  })
})

it('writes the static demo sample notes in the language of the first visit', async () => {
  const titlesAndText = () => staticDemoNoteContents().map(([, content]) => [content.title, content.text] as const)

  const [[scratchTitle, scratchText], [welcomeTitle, welcomeText]] = titlesAndText()
  expect(scratchTitle).toBe('Scratchpad')
  expect(scratchText).toBe('A small idea to try today:\n')
  expect(welcomeTitle).toBe('Welcome to Standard Red Notes')
  expect(welcomeText).toContain('Your browser is your workspace')

  await changeLanguage('pt-PT')
  const [[ptScratch], [ptWelcome, ptWelcomeText]] = titlesAndText()
  expect(ptScratch).toBe('Rascunho')
  expect(ptWelcome).toBe('Boas-vindas ao Standard Red Notes')
  expect(ptWelcomeText).toContain('O seu navegador é o seu espaço de trabalho')
  expect(JSON.parse(ptWelcomeText).root.children).toHaveLength(5)

  await changeLanguage('ja')
  expect(titlesAndText()[0][0]).toBe('スクラッチパッド')
})
