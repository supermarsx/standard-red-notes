import { useState, type ChangeEvent } from 'react'

/** Display the reader's default until an author edits the title. Commit edits on blur. */
export function useWidgetTitleInput(title: string | null, defaultTitle: string, commit: (value: string) => void) {
  const [draft, setDraft] = useState<string>()
  return {
    value: draft ?? title ?? defaultTitle,
    onChange: (event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
    onBlur: () => {
      if (draft !== undefined && draft !== title) {
        commit(draft)
      }
      setDraft(undefined)
    },
  }
}
