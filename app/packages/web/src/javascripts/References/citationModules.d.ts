declare module '*.csl' {
  const xml: string
  export default xml
}

declare module '*.xml' {
  const xml: string
  export default xml
}

declare module 'citeproc' {
  export class Engine {
    constructor(
      system: { retrieveLocale(locale: string): string; retrieveItem(id: string): Record<string, unknown> },
      style: string,
      language?: string,
      forceLanguage?: boolean,
    )
    setOutputFormat(format: 'text' | 'html'): void
    updateItems(ids: string[]): void
    makeCitationCluster(citations: Array<{ id: string; label?: string; locator?: string }>): string
    makeBibliography(): false | [{ hangingindent?: boolean; entryspacing?: number; linespacing?: number }, string[]]
  }
}
