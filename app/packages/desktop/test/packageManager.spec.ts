import test from 'ava'
import { promises as fs } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { FilesManager } from '../app/javascripts/Main/File/FilesManager'
import { initializePackageManager, PackageManagerDependencies } from '../app/javascripts/Main/Packages/PackageManager'
import { PackageManagerInterface } from '../app/javascripts/Main/Packages/PackageManagerInterface'
import { AppName } from '../app/javascripts/Main/Strings'
import makeFakePaths from './fakePaths'
import { createTmpDir } from './testUtils'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const currentFile = fileURLToPath(import.meta.url)
const filesManager = new FilesManager()
const tmpDir = createTmpDir(currentFile)
const FakePaths = makeFakePaths(tmpDir.path)
const contentDir = path.join(tmpDir.path, 'Extensions')
let downloadFileCallCount = 0

const dependencies: Partial<PackageManagerDependencies> = {
  paths: FakePaths,
  wait: async () => {},
  /** Download a fake component file. */
  async downloadFile(_src, dest) {
    downloadFileCallCount += 1
    if (!path.normalize(dest).startsWith(tmpDir.path)) {
      throw new Error(`Bad download destination: ${dest}`)
    }
    await filesManager.ensureDirectoryExists(path.dirname(dest))
    await fs.copyFile(path.join(currentDir, 'data', 'zip-file.zip'), dest)
  },
}

const fakeWebContents = {
  send(_eventName: string, ...args: unknown[]) {
    const payload = args[0] as { error?: Error } | undefined
    if (payload?.error) {
      throw payload.error
    }
  },
}

const name = 'Fake Component'
const identifier = 'fake.component'
const uuid = 'fake-component'
const version = '1.0.0'
const modifiers = Array(20)
  .fill(0)
  .map((_, i) => String(i).padStart(2, '0'))

function fakeComponent({ deleted = false, modifier = '' } = {}) {
  return {
    uuid: uuid + modifier,
    deleted,
    content: {
      name: name + modifier,
      autoupdateDisabled: false,
      package_info: {
        version,
        identifier: identifier + modifier,
        download_url: 'https://components.example/download',
        url: 'https://components.example',
        latest_url: 'https://components.example/latest',
      },
    },
  }
}

function waitForDiskWrites() {
  return new Promise((resolve) => setTimeout(resolve, 200))
}

let packageManager: PackageManagerInterface
const log = console.log
const error = console.error

test.before(() => {
  /** Silence the package manager's expected error output. */
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  console.log = () => {}
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  console.error = () => {}
})

test.beforeEach(async () => {
  await tmpDir.clean()
  await filesManager.ensureDirectoryExists(contentDir)
  downloadFileCallCount = 0
  packageManager = await initializePackageManager(fakeWebContents, dependencies)
})

test.afterEach.always(async () => {
  await waitForDiskWrites()
  await tmpDir.clean()
})

test.after.always(() => {
  console.log = log
  console.error = error
})

test('installs multiple components', async (t) => {
  await packageManager.syncComponents(modifiers.map((modifier) => fakeComponent({ modifier })))
  await waitForDiskWrites()

  const files = await fs.readdir(contentDir)
  t.is(files.length, 1 + modifiers.length)
  for (const modifier of modifiers) {
    t.true(files.includes(identifier + modifier))
  }
  t.true(files.includes('mapping.json'))
  const mappingContents = await fs.readFile(path.join(contentDir, 'mapping.json'), 'utf8')

  t.deepEqual(
    JSON.parse(mappingContents),
    modifiers.reduce((acc: Record<string, unknown>, modifier) => {
      acc[uuid + modifier] = {
        location: path.join('Extensions', identifier + modifier),
        version,
      }
      return acc
    }, {}),
  )

  const downloads = await fs.readdir(path.join(tmpDir.path, AppName, 'downloads'))
  t.is(downloads.length, modifiers.length)
  for (const modifier of modifiers) {
    t.true(downloads.includes(`${name + modifier}.zip`))
  }

  for (const modifier of modifiers) {
    const componentFiles = await fs.readdir(path.join(contentDir, identifier + modifier))
    t.is(componentFiles.length, 2)
  }
})

test('uninstalls multiple components', async (t) => {
  await packageManager.syncComponents(modifiers.map((modifier) => fakeComponent({ modifier })))
  await waitForDiskWrites()

  await packageManager.syncComponents(modifiers.map((modifier) => fakeComponent({ deleted: true, modifier })))
  await waitForDiskWrites()

  const files = await fs.readdir(contentDir)
  t.deepEqual(files, ['mapping.json'])
  t.deepEqual(await filesManager.readJSONFile(path.join(contentDir, 'mapping.json')), {})
})

test("doesn't download anything when two install/uninstall tasks are queued", async (t) => {
  await Promise.all([
    packageManager.syncComponents([fakeComponent({ deleted: false })]),
    packageManager.syncComponents([fakeComponent({ deleted: false })]),
    packageManager.syncComponents([fakeComponent({ deleted: true })]),
  ])
  t.is(downloadFileCallCount, 1)
})

test('does not uninstall paths outside extensions from poisoned mapping', async (t) => {
  await packageManager.syncComponents([fakeComponent()])
  await waitForDiskWrites()

  const escapeDir = path.join(tmpDir.path, 'escape')
  const markerPath = path.join(escapeDir, 'marker.txt')
  await filesManager.ensureDirectoryExists(escapeDir)
  await fs.writeFile(markerPath, 'keep')

  const poisonedLocations = [path.join('Extensions', '..', 'escape'), path.join('..', 'escape')]

  for (const location of poisonedLocations) {
    await fs.writeFile(
      path.join(contentDir, 'mapping.json'),
      JSON.stringify({
        [uuid]: { location, version },
      }),
    )

    const poisonedPackageManager = await initializePackageManager(fakeWebContents, dependencies)
    await poisonedPackageManager.syncComponents([fakeComponent({ deleted: true })])
    await waitForDiskWrites()

    t.true(await fs.stat(markerPath).then(() => true), `marker preserved for location ${location}`)
    t.deepEqual(await filesManager.readJSONFile(path.join(contentDir, 'mapping.json')), {
      [uuid]: { location, version },
    })
  }

  t.true(await fs.stat(path.join(contentDir, identifier)).then(() => true))
})

test('rejects path traversal in package identifier', async (t) => {
  const traversalIdentifiers = ['../escape', 'foo/../../escape', '..', '.', 'foo/bar']
  const extensionsParent = path.dirname(contentDir)

  for (const badIdentifier of traversalIdentifiers) {
    const before = await fs.readdir(contentDir)
    const parentBefore = await fs.readdir(extensionsParent)

    downloadFileCallCount = 0
    await packageManager.syncComponents([
      {
        ...fakeComponent({ modifier: badIdentifier }),
        content: {
          ...fakeComponent().content,
          name: `Bad ${badIdentifier}`,
          package_info: {
            ...fakeComponent().content.package_info,
            identifier: badIdentifier,
          },
        },
      },
    ])
    await waitForDiskWrites()

    t.is(downloadFileCallCount, 0, `should not download for identifier ${badIdentifier}`)
    t.deepEqual(await fs.readdir(contentDir), before, `extensions dir unchanged for ${badIdentifier}`)
    t.deepEqual(await fs.readdir(extensionsParent), parentBefore, `no directory escape for ${badIdentifier}`)
  }
})

test("Relies on download_url's version field to store the version number", async (t) => {
  await packageManager.syncComponents([fakeComponent()])
  await waitForDiskWrites()

  const mappingFileVersion = JSON.parse(await fs.readFile(path.join(contentDir, 'mapping.json'), 'utf8'))[uuid].version
  const packageJsonVersion = JSON.parse(
    await fs.readFile(path.join(contentDir, identifier, 'package.json'), 'utf-8'),
  ).version

  t.not(mappingFileVersion, packageJsonVersion)
  t.is(mappingFileVersion, version)
})
