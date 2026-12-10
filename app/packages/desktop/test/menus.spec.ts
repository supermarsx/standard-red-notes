import anyTest, { TestFn } from 'ava'
import { existsSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { AppName } from '../app/javascripts/Main/Strings'
import { createDriver, Driver } from './driver'
import { TestMenuItemSnapshot } from './TestIpcMessage'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const canRunElectron =
  process.env.RUN_ELECTRON_TESTS === '1' && existsSync(path.join(currentDir, '..', 'app', 'dist', 'index.js'))

const test = anyTest as TestFn<{
  driver: Driver
  menuItems: TestMenuItemSnapshot[]
}>

function findSpellCheckerLanguagesMenu(menuItems: TestMenuItemSnapshot[]) {
  const editMenu = menuItems.find((item) => item.role?.toLowerCase() === 'editmenu')
  return editMenu?.submenu?.find((item) => item.id === 'SpellcheckerLanguages')
}

if (canRunElectron) {
  test.before(async (t) => {
    t.context.driver = await createDriver()
  })

  test.after.always(async (t) => {
    await t.context.driver.stop()
  })

  test.beforeEach(async (t) => {
    t.context.menuItems = await t.context.driver.appMenu.items()
  })

  test.serial('updates native menu labels as the interface language changes', async (t) => {
    const { appMenu, window } = t.context.driver
    const edit = async () => (await appMenu.items()).find((item) => item.role?.toLowerCase() === 'editmenu')
    const waitForEditLabel = async (label: string) => {
      for (let attempt = 0; attempt < 30; attempt++) {
        const menu = await edit()
        if (menu?.label === label) {
          return menu
        }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      return edit()
    }

    const previous = await window.setDocumentLanguage('fr')
    try {
      const french = await waitForEditLabel('Édition')
      t.is(french?.label, 'Édition')
      t.is(french?.submenu?.find((item) => item.role === 'copy')?.label, 'Copier')
      if (process.platform !== 'darwin') {
        const dictionaryNames = findSpellCheckerLanguagesMenu(await appMenu.items())?.submenu?.map((item) => item.label)
        t.true(Boolean(dictionaryNames?.includes('anglais américain')))
      }
      await window.setDocumentLanguage('en-US')
      const english = await waitForEditLabel('Edit')
      t.is(english?.label, 'Edit')
      t.is(english?.submenu?.find((item) => item.role === 'copy')?.label, 'Copy')
      if (process.platform !== 'darwin') {
        const dictionaryNames = findSpellCheckerLanguagesMenu(await appMenu.items())?.submenu?.map((item) => item.label)
        t.true(Boolean(dictionaryNames?.includes('American English')))
      }
    } finally {
      await window.setDocumentLanguage(previous)
    }
  })

  if (process.platform === 'darwin') {
    test('shows the App menu on Mac', (t) => {
      t.is(t.context.menuItems[0].role?.toLowerCase(), 'appmenu')
      t.is(t.context.menuItems[0].label, AppName)
    })

    test('hides the spellchecking submenu on Mac', (t) => {
      t.falsy(findSpellCheckerLanguagesMenu(t.context.menuItems))
    })
  } else {
    test('hides the App menu on Windows/Linux', (t) => {
      t.is(t.context.menuItems[0].role?.toLowerCase(), 'editmenu')
    })

    test('shows the spellchecking submenu on Windows/Linux', (t) => {
      const menu = findSpellCheckerLanguagesMenu(t.context.menuItems)
      t.truthy(menu)
      t.true((menu?.submenu?.length ?? 0) > 0)
    })
  }
} else {
  // Spawns a real Electron process against app/dist/index.js; needs a webpack build + display, not runnable headless.
  test.skip('menus: spawns Electron (needs built app/dist/index.js + display); set RUN_ELECTRON_TESTS=1 to run', () => {})
}
