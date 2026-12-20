import type { WebApplication } from '@/Application/WebApplication'
import { trashDefaults, trashMaximum, trashThreshold } from '@/Services/TrashAlerts'
import { useEditorBehavior } from '@/View/editorBehavior'
import { PrefKey } from '@standardrednotes/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

const keys = { trashAlertItems: PrefKey.TrashAlertItems, trashAlertMiB: PrefKey.TrashAlertMiB } as const
type Field = keyof typeof keys
type AdminSave = (patch: Partial<Record<Field, number | null>>) => Promise<void>

export default function TrashAlerts({
  application,
  save,
  disabled,
}: {
  application: WebApplication
  save?: AdminSave
  disabled?: boolean
}) {
  const { t } = useTranslation('settings')
  const { policy } = useEditorBehavior(application)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function change(field: Field, value: number | null) {
    setFailed(false)
    setBusy(true)
    try {
      if (save) {
        await save({ [field]: value })
      } else {
        await application.setPreference(keys[field], value ?? -1)
      }
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('trashAlertTitle')}</Title>
        <Text>{t(save ? 'trashAlertAdminHelp' : 'trashAlertHelp')}</Text>
        {(['trashAlertItems', 'trashAlertMiB'] as const).map((field) => {
          const inherited = save ? trashDefaults[field] : trashThreshold(policy[field], trashDefaults[field])
          const custom = trashThreshold(save ? policy[field] : application.getPreference(keys[field]), -1)
          const value = custom === -1 ? inherited : custom
          return (
            <div className="my-3 flex flex-wrap items-center gap-2" key={field}>
              <label className="flex items-center gap-2">
                {t(field)}
                <input
                  key={value}
                  className="border-border bg-default text-text w-28 rounded border px-2 py-1"
                  type="number"
                  min={0}
                  max={trashMaximum}
                  step={1}
                  required
                  defaultValue={value}
                  disabled={disabled || busy}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                    }
                  }}
                  onBlur={({ currentTarget: input }) => {
                    const next = input.valueAsNumber
                    input.value = String(value)
                    if (next !== value && trashThreshold(next, -1) !== -1) {
                      void change(field, next)
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="text-info disabled:text-passive-1 text-sm"
                disabled={disabled || busy || custom === -1}
                onClick={() => void change(field, null)}
              >
                {t(custom === -1 ? 'trashAlertInherited' : 'trashAlertReset', { value: inherited })}
              </button>
            </div>
          )
        })}
        {failed && <div role="alert">{t('trashAlertSaveError')}</div>}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
