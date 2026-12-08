/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { AlertService, MobileDeviceInterface } from '@standardnotes/services'
import { AppleIAPProductId, type InternalEventBusInterface } from '@standardnotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { PurchaseFlowController } from '@/Controllers/PurchaseFlow/PurchaseFlowController'
import { achievementUnlockToastIcon } from '@/Achievements/AchievementTrophy'
import { calendarEventToICS, reminderToICS } from '@/Utils/ICS/icsAdapters'
import { staticDemoNoteContents } from '@/Application/StaticDemoNotes'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
})

afterAll(async () => {
  await changeLanguage('en-US')
})

const purchaseController = (alert: jest.Mock) =>
  new PurchaseFlowController(
    {} as never,
    {} as never,
    {} as never,
    { alert } as unknown as AlertService,
    { purchaseSubscriptionIAP: jest.fn(async () => undefined) } as unknown as MobileDeviceInterface,
    {} as never,
    {} as never,
    {} as InternalEventBusInterface,
  )

it('alerts a failed in-app purchase in the language active when it fails', async () => {
  const alert = jest.fn(async (_message: string, _title?: string) => undefined)
  const controller = purchaseController(alert)

  await controller.beginIosIapPurchaseFlow(AppleIAPProductId.ProPlanYearly)
  await changeLanguage('pt-PT')
  await controller.beginIosIapPurchaseFlow(AppleIAPProductId.ProPlanYearly)
  await changeLanguage('de')
  await controller.beginIosIapPurchaseFlow(AppleIAPProductId.ProPlanYearly)

  expect(alert.mock.calls.map(([message]) => message)).toEqual([
    'Your purchase was canceled or failed. Please try again.',
    'A compra foi cancelada ou falhou. Tente novamente.',
    'Dein Kauf wurde abgebrochen oder ist fehlgeschlagen. Bitte versuche es erneut.',
  ])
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
