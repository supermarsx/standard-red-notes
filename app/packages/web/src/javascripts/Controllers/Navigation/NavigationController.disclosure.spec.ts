import type { SNFolder, SNTag } from '@standardrednotes/snjs'
import { NavigationController } from './NavigationController'

it('reveals an explicitly created subfolder and the first dropped subtopic but skips redundant writes', async () => {
  const controller = Object.create(NavigationController.prototype) as NavigationController
  const parent = { uuid: 'parent', title: 'Parent', expanded: false }
  const child = { uuid: 'child', title: 'Child' }
  const save = jest.fn(async (_item: unknown, mutate: (item: typeof parent) => void) => mutate(parent))
  const attach = jest.fn(async () => undefined)
  Object.assign(controller, {
    items: {
      findItem: (id: string) => (id === parent.uuid ? parent : child),
      getTagParent: () => undefined,
      getTagChildren: () => [],
    },
    _changeAndSaveItem: { execute: save },
    createFolderExactlyOnce: async () => child,
    setSelectedFolder: jest.fn(),
    setEditingFolder: jest.fn(),
    mutator: { setTagParent: attach },
    sync: { sync: async () => undefined },
  })
  await controller.createFolder(child.title, parent as SNFolder)
  expect(parent.expanded).toBe(true)
  expect(save).toHaveBeenCalledTimes(1)
  controller.setFolderExpanded(parent as SNFolder, true)
  expect(save).toHaveBeenCalledTimes(1)
  parent.expanded = false
  await controller.assignParent(child.uuid, parent.uuid)
  expect(attach).toHaveBeenCalledWith(parent, child)
  expect(parent.expanded).toBe(true)
  controller.setExpanded(parent as SNTag, true)
  expect(save).toHaveBeenCalledTimes(2)
})
