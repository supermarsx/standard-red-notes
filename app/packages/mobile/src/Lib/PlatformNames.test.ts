import { readFileSync } from 'fs'
import { resolve } from 'path'

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8')

describe('mobile product names', () => {
  it('keeps the registered React Native module separate from the display name', () => {
    expect(JSON.parse(read('app.json'))).toMatchObject({ name: 'StandardNotes', displayName: 'Standard Red Notes' })
  })

  it.each([
    ['main', 'StandardNotes/Info.plist', 'Standard Red Notes'],
    ['dev', 'StandardNotesDev-Info.plist', 'Standard Red Notes Dev'],
  ])('matches Android and iOS labels for %s', (flavor, plist, label) => {
    const android = read('android/app/src/' + flavor + '/res/values/strings.xml')
    expect(android.match(/<string name="app_name">([^<]+)</)?.[1]).toBe(label)
    const ios = read('ios/' + plist)
    expect(ios.match(/<key>CFBundleDisplayName<\/key>\s*<string>([^<]+)</)?.[1]).toBe(label)
    expect(ios.match(/<key>CFBundleName<\/key>\s*<string>([^<]+)</)?.[1]).toBe(label)
  })

  it('names the product in every localized share extension label', () => {
    const { strings } = JSON.parse(read('ios/Share To SN/InfoPlist.xcstrings'))
    for (const key of ['CFBundleDisplayName', 'CFBundleName']) {
      const { localizations } = strings[key]
      expect(localizations.en.stringUnit.value).toBe('Share to Standard Red Notes')
      for (const locale of Object.keys(localizations)) {
        expect(localizations[locale].stringUnit.value).toContain('Standard Red Notes')
      }
    }
  })
})
