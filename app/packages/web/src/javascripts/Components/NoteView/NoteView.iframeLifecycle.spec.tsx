/** @jest-environment jsdom */
// @ts-expect-error CSS is not defined in jsdom and NoteView's import graph reads it.
global.CSS = {}

import { ComponentArea, ContentType, NoteType, type ComponentViewerInterface } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import type { NoteViewController } from './Controller/NoteViewController'
import NoteView from './NoteView'

function fixture() {
  const id = 'org.standardnotes.standard-sheets'
  const feature = () => ({
    uniqueIdentifier: { value: id },
    featureDescription: { content_type: ContentType.TYPES.Component, area: ComponentArea.Editor },
  })
  const urlForFeature = jest.fn(() => '/components/sheets/dist/index.html')
  const manager = {
    editorForNote: jest.fn(feature),
    urlForFeature,
    createComponentViewer: jest.fn(() => ({
      componentUniqueIdentifier: { value: id },
      url: urlForFeature(),
    })),
    destroyComponentViewer: jest.fn(),
  }
  const authorized = jest.fn(() => true)
  const controller = {
    item: { uuid: 'sheet', noteType: NoteType.Spreadsheet, getAppDomainValue: jest.fn() },
    isTemplateNote: false,
    insertTemplatedNote: jest.fn<Promise<void>, []>(),
  }
  const application = {
    componentManager: manager,
    vaults: { getItemVault: jest.fn() },
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    isAuthorizedToRenderItem: authorized,
  }
  const view = new NoteView({
    application: application as unknown as WebApplication,
    controller: controller as unknown as NoteViewController,
  })
  // Withhold React's state commits, as happens when several observers are batched.
  jest.spyOn(view, 'setState').mockImplementation(() => {})
  return { view, manager, authorized, controller }
}

it('keeps the same spreadsheet across repeated reconciliations and replaces it when its URL changes', async () => {
  const { view, manager, authorized } = fixture()
  await Promise.all([view.reloadEditorComponent(), view.reloadEditorComponent()])
  expect(manager.createComponentViewer).toHaveBeenCalledTimes(1)
  expect(manager.destroyComponentViewer).not.toHaveBeenCalled()
  const first = manager.createComponentViewer.mock.results[0].value
  manager.urlForFeature.mockReturnValue('/updated/index.html')
  await view.reloadEditorComponent()
  expect(manager.destroyComponentViewer).toHaveBeenCalledWith(first)
  expect(manager.createComponentViewer).toHaveBeenCalledTimes(2)
  view.editorComponentViewerRequestsReload(first as ComponentViewerInterface)
  expect(manager.createComponentViewer).toHaveBeenCalledTimes(2)
  const second = manager.createComponentViewer.mock.results[1].value
  view.editorComponentViewerRequestsReload(second as ComponentViewerInterface)
  expect(manager.createComponentViewer).toHaveBeenCalledTimes(3)
  authorized.mockReturnValue(false)
  await Promise.all([view.reloadEditorComponent(), view.reloadEditorComponent()])
  expect(manager.destroyComponentViewer).toHaveBeenCalledTimes(3)
  expect(manager.createComponentViewer).toHaveBeenCalledTimes(3)
})

it('waits for the template insert and rechecks access before opening a frame', async () => {
  const { view, manager, controller, authorized } = fixture()
  let finish!: () => void
  controller.isTemplateNote = true
  controller.insertTemplatedNote.mockImplementation(() => {
    controller.isTemplateNote = false
    return new Promise<void>((resolve) => {
      finish = resolve
    })
  })
  const pending = Promise.all([view.reloadEditorComponent(), view.reloadEditorComponent()])
  expect(controller.insertTemplatedNote).toHaveBeenCalledTimes(1)
  expect(manager.createComponentViewer).not.toHaveBeenCalled()
  authorized.mockReturnValue(false)
  finish()
  await pending
  expect(manager.createComponentViewer).not.toHaveBeenCalled()
})
