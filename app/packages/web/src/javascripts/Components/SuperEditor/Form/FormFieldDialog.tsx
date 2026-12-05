import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { MAX_FORM_CHOICES, normalizeFormField, type FormField, type FormFieldKind } from './formField'

export const formKindLabels = {
  text: 'formKindText',
  multiline: 'formKindMultiline',
  number: 'formKindNumber',
  date: 'formKindDate',
  dropdown: 'formKindDropdown',
  checkbox: 'formKindCheckbox',
} as const satisfies Record<FormFieldKind, string>

export function FormFieldDialog({
  initial,
  close,
  save,
  remove,
}: {
  initial: FormField
  close: () => void
  save: (field: FormField) => boolean
  remove?: () => void
}) {
  const { t } = useTranslation('editor')
  const [label, setLabel] = useState(initial.label)
  const [name, setName] = useState(initial.name)
  const [required, setRequired] = useState(initial.required)
  const [choices, setChoices] = useState(initial.choices.join('\n'))
  const [error, setError] = useState(false)
  const title = t(formKindLabels[initial.kind])
  const field = normalizeFormField({ ...initial, label, name, required, choices: choices.split(/\r?\n/u) })
  const invalid = !field.label || !field.name || (field.kind === 'dropdown' && !field.choices.length)
  const input = 'bg-default border-border text-text rounded border px-2 py-1 text-sm'

  return (
    <ModalOverlay isOpen close={close} aria-label={title}>
      <Modal
        title={title}
        close={close}
        actions={[
          { label: t('formCancel'), type: 'cancel', onClick: close },
          ...(remove ? [{ label: t('formDeleteField'), type: 'destructive' as const, onClick: remove }] : []),
          {
            label: t('formSaveField'),
            type: 'primary',
            disabled: invalid,
            onClick: () => (save(field) ? close() : setError(true)),
          },
        ]}
      >
        <div className="flex flex-col gap-3 p-4">
          <label className="flex flex-col gap-1">
            {t('formFieldLabel')}
            <input
              autoFocus
              className={input}
              value={label}
              maxLength={160}
              onChange={(event) => {
                if (name === label) {
                  setName(event.target.value.slice(0, 80))
                }
                setLabel(event.target.value)
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            {t('formFieldName')}
            <input className={input} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
            <span className="text-passive-1 text-xs">{t('formFieldNameHelp')}</span>
          </label>
          {initial.kind === 'dropdown' && (
            <label className="flex flex-col gap-1">
              {t('formFieldChoices')}
              <textarea
                className={input}
                rows={5}
                value={choices}
                maxLength={MAX_FORM_CHOICES * 121}
                onChange={(event) => setChoices(event.target.value)}
              />
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
            {t('formFieldRequired')}
          </label>
          {error && (
            <p role="alert" className="text-danger text-sm">
              {t('formFieldSaveError')}
            </p>
          )}
        </div>
      </Modal>
    </ModalOverlay>
  )
}
