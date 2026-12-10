import anyTest, { TestFn } from 'ava'
import { existsSync, promises as fs } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createDriver, Driver } from './driver'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const canRunElectron =
  process.env.RUN_ELECTRON_TESTS === '1' && existsSync(path.join(currentDir, '..', 'app', 'dist', 'index.js'))

const test = anyTest as TestFn<Driver>

if (canRunElectron) {
  test.beforeEach(async (t) => {
    t.context = await createDriver()
  })

  test.afterEach.always(async (t) => {
    await t.context.stop()
  })

  test('resolves the default legacy text-backup location', async (t) => {
    const location = await t.context.backups.legacyTextLocation()

    t.truthy(location)
    t.true(path.isAbsolute(location!))
    t.is(path.basename(location!), 'Standard Notes Backups')
  })

  test('saves text backup data and reports the current count', async (t) => {
    const location = path.join(t.context.userDataPath, 'text-backups')
    const data = 'Sample Data'

    await t.context.backups.saveText(location, data)

    t.is(await t.context.backups.textCount(location), 1)
    const files = await fs.readdir(location)
    t.is(files.length, 1)
    t.true(files[0].endsWith('.txt'))
    t.is(await fs.readFile(path.join(location, files[0]), 'utf8'), data)
  })

  test('copies the offline decrypt script into a backup directory', async (t) => {
    const location = path.join(t.context.userDataPath, 'decrypt-script')

    await t.context.backups.copyDecryptScript(location)

    const decryptScript = path.join(location, 'decrypt.html')
    t.true(await fs.stat(decryptScript).then((stat) => stat.isFile()))
    t.true((await fs.readFile(decryptScript, 'utf8')).length > 0)
  })

  test('persists plaintext-note mapping and content together', async (t) => {
    const location = path.join(t.context.userDataPath, 'plaintext-backups')
    const uuid = '00000000-0000-4000-8000-000000000001'
    const data = 'Current plaintext backup'

    await t.context.backups.savePlaintextNote(location, uuid, 'Runtime backup', ['Important'], data)
    await t.context.backups.persistPlaintextMapping(location)

    const mapping = await t.context.backups.plaintextMapping(location)
    const records = mapping.files[uuid]
    t.is(records.length, 1)
    t.is(records[0].tag, 'Important')
    t.is(await fs.readFile(path.join(location, records[0].path), 'utf8'), data)

    const mappingOnDisk = JSON.parse(await fs.readFile(path.join(location, '.settings', 'info.json'), 'utf8'))
    t.deepEqual(mappingOnDisk, mapping)
  })

  test('uses the new desktop language on the next plaintext backup and retires the old file after persistence', async (t) => {
    const { appMenu, backups, userDataPath, window } = t.context
    const location = path.join(userDataPath, 'localized-plaintext-backups')
    const uuid = '00000000-0000-4000-8000-000000000002'
    const setLanguage = async (locale: string, label: string) => {
      await window.setDocumentLanguage(locale)
      for (let attempt = 0; attempt < 30; attempt++) {
        const edit = (await appMenu.items()).find((item) => item.role?.toLowerCase() === 'editmenu')
        if (edit?.label === label) {
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`Desktop did not adopt ${locale}`)
    }

    await setLanguage('en-US', 'Edit')
    await backups.savePlaintextNote(location, uuid, '', [' '], 'First backup')
    await backups.persistPlaintextMapping(location)
    const [previous] = (await backups.plaintextMapping(location)).files[uuid]
    const previousPath = path.join(location, previous.path)
    t.is(path.dirname(previous.path), 'Untagged')
    t.true(path.basename(previous.path).startsWith('Untitled - '))
    t.is(await fs.readFile(previousPath, 'utf8'), 'First backup')

    await setLanguage('fr', 'Édition')
    t.is(await fs.readFile(previousPath, 'utf8'), 'First backup')
    await backups.savePlaintextNote(location, uuid, '', [' '], 'Second backup')
    const [replacement] = (await backups.plaintextMapping(location)).files[uuid]
    const replacementPath = path.join(location, replacement.path)
    t.is(path.dirname(replacement.path), 'Sans étiquette')
    t.true(path.basename(replacement.path).startsWith('Sans titre - '))
    t.is(replacement.tag, previous.tag)
    t.is(await fs.readFile(replacementPath, 'utf8'), 'Second backup')
    t.is(await fs.readFile(previousPath, 'utf8'), 'First backup')

    await backups.persistPlaintextMapping(location)
    const onDisk = JSON.parse(await fs.readFile(path.join(location, '.settings', 'info.json'), 'utf8'))
    t.deepEqual(onDisk.files[uuid], [replacement])
    await t.throwsAsync(fs.stat(previousPath), { code: 'ENOENT' })
    t.is(await fs.readFile(replacementPath, 'utf8'), 'Second backup')
  })
} else {
  test.skip('backupsManager: spawns Electron (needs built app/dist/index.js + display); set RUN_ELECTRON_TESTS=1 to run', () => {})
}
