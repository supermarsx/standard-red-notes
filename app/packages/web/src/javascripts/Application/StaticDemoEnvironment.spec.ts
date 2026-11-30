/** @jest-environment jsdom */
import { allowsDemoRequest, demoStoragePrefix, scopedDemoDatabases, scopedDemoStorage } from './StaticDemoEnvironment'

it('reads, enumerates and clears only demo keys on a shared origin', () => {
  localStorage.clear()
  localStorage.setItem('descriptors', 'real workspace')
  const storage = scopedDemoStorage(localStorage)
  expect(storage.getItem('descriptors')).toBeNull()
  storage.setItem('descriptors', 'demo workspace')
  expect(storage.length).toBe(1)
  expect(storage.key(0)).toBe('descriptors')
  expect(storage.key(1)).toBeNull()
  expect(localStorage.getItem(demoStoragePrefix + 'descriptors')).toBe('demo workspace')
  storage.clear()
  expect(storage.length).toBe(0)
  expect(localStorage.getItem('descriptors')).toBe('real workspace')
})

it('isolates IndexedDB lookup, enumeration and deletion', async () => {
  const factory = {
    open: jest.fn(),
    deleteDatabase: jest.fn(),
    databases: async () => [
      { name: 'standardnotes', version: 1 },
      { name: demoStoragePrefix + 'standardnotes', version: 3 },
    ],
  }
  const demo = scopedDemoDatabases(factory as unknown as IDBFactory)
  demo.open('standardnotes', 3)
  expect(factory.open).toHaveBeenCalledWith(demoStoragePrefix + 'standardnotes', 3)
  expect(await demo.databases()).toEqual([{ name: 'standardnotes', version: 3 }])
  demo.deleteDatabase('standardnotes')
  expect(factory.deleteDatabase).toHaveBeenCalledWith(demoStoragePrefix + 'standardnotes')
})

const base = new URL('https://example.test/project/demo/')
it.each([
  ['GET', 'assets/app.js', true],
  ['HEAD', 'components/editor.js', true],
  ['GET', '/v1/admin/language-policy', false],
  ['GET', '../docs.json', false],
  ['GET', 'https://foreign.test/asset.js', false],
  ['POST', 'sync', false],
  ['GET', 'data:text/plain,local', true],
  ['GET', 'blob:https://example.test/image', true],
  ['GET', 'blob:https://foreign.test/image', false],
])('checks demo transport %s %s', (method, path, allowed) => {
  expect(allowsDemoRequest(String(method), new URL(String(path), base), base)).toBe(allowed)
})
