export const FORM_FIELD_KINDS = ['text', 'multiline', 'number', 'date', 'dropdown', 'checkbox'] as const
export type FormFieldKind = (typeof FORM_FIELD_KINDS)[number]

export type FormField = {
  id: string
  kind: FormFieldKind
  name: string
  label: string
  required: boolean
  choices: string[]
  value: string
}

export const MAX_FORM_CHOICES = 40
export const MAX_FORM_VALUE_LENGTH = 2_000

export function formColumnName(value: string) {
  return value.trim().normalize('NFKC').toLowerCase()
}

export function validFormDate(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) {
    return false
  }
  const date = new Date(`${text}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text
}

export function coerceFormValue(kind: FormFieldKind, choices: readonly string[], input: unknown): string {
  if (!['string', 'number', 'boolean'].includes(typeof input)) {
    return ''
  }
  const raw = String(input).slice(0, MAX_FORM_VALUE_LENGTH)
  if (kind === 'checkbox') {
    return /^(true|yes|1|on)$/iu.test(raw.trim()) ? 'true' : ''
  }
  if (kind === 'date') {
    return validFormDate(raw) ? raw : ''
  }
  if (kind === 'number') {
    return raw.trim() && Number.isFinite(Number(raw)) ? raw : ''
  }
  if (kind === 'dropdown') {
    return choices.includes(raw) ? raw : ''
  }
  return raw
}

export function normalizeFormField(input?: Partial<FormField> | null): FormField {
  const kind = input?.kind && FORM_FIELD_KINDS.includes(input.kind) ? input.kind : 'text'
  const choices =
    kind === 'dropdown' && Array.isArray(input?.choices)
      ? [
          ...new Set(
            input.choices
              .slice(0, MAX_FORM_CHOICES)
              .filter((choice): choice is string => typeof choice === 'string' && choice.trim().length > 0)
              .map((choice) => choice.trim().slice(0, 120)),
          ),
        ]
      : []
  return {
    id: typeof input?.id === 'string' ? input.id.slice(0, 64) : '',
    kind,
    name: typeof input?.name === 'string' ? input.name.trim().slice(0, 80) : '',
    label: typeof input?.label === 'string' ? input.label.trim().slice(0, 160) : '',
    required: input?.required === true,
    choices,
    value: coerceFormValue(kind, choices, input?.value),
  }
}
