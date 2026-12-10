import { detectInterfaceLanguage } from '@web/Internationalization/Locales'
import titleBarCatalogs from './titleBarCatalogs.json'

const catalogs: Readonly<Partial<Record<string, (typeof titleBarCatalogs)['en-US']>>> = titleBarCatalogs

export function localizeDesktopTitleBar(document: Pick<Document, 'getElementById'>, language: string): void {
  const copy = catalogs[detectInterfaceLanguage([language])] ?? titleBarCatalogs['en-US']
  for (const [id, label] of [
    ['menu-btn', copy.menu],
    ['min-btn', copy.minimize],
    ['max-btn', copy.toggleMaximize],
    ['close-btn', copy.close],
  ] as const) {
    const button = document.getElementById(id)
    button?.setAttribute('aria-label', label)
    button?.setAttribute('title', label)
  }
}
