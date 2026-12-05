// A small, curated list of common target languages for the Translate selection
// action. This is only a convenience picker — the underlying action accepts ANY
// free-text language (the model is asked to translate into whatever the user
// typed), so the list does not need to be exhaustive. Kept deliberately short
// and dependency-free.

export const COMMON_LANGUAGE_OPTIONS = [
  ['ar', 'Arabic'],
  ['bn', 'Bengali'],
  ['zh-Hans', 'Chinese (Simplified)'],
  ['zh-Hant', 'Chinese (Traditional)'],
  ['cs', 'Czech'],
  ['da', 'Danish'],
  ['nl', 'Dutch'],
  ['en', 'English'],
  ['fi', 'Finnish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['el', 'Greek'],
  ['he', 'Hebrew'],
  ['hi', 'Hindi'],
  ['hu', 'Hungarian'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['no', 'Norwegian'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
  ['pt-BR', 'Portuguese (Brazil)'],
  ['ro', 'Romanian'],
  ['ru', 'Russian'],
  ['es', 'Spanish'],
  ['sv', 'Swedish'],
  ['th', 'Thai'],
  ['tr', 'Turkish'],
  ['uk', 'Ukrainian'],
  ['vi', 'Vietnamese'],
] as const

export const COMMON_LANGUAGES: string[] = COMMON_LANGUAGE_OPTIONS.map(([, name]) => name)

/**
 * Case-insensitive substring filter over the common-language list. An empty
 * query returns the full list. Pure — used to drive the searchable picker.
 */
export function filterLanguages(query: string): string[] {
  const q = query.trim().toLowerCase()
  if (!q) {
    return COMMON_LANGUAGES
  }
  return COMMON_LANGUAGES.filter((language) => language.toLowerCase().includes(q))
}
