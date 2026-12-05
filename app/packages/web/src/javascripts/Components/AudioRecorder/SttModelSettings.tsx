import { useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text } from '../Preferences/PreferencesComponents/Content'
import { fetchAvailableSttModels, KNOWN_STT_MODELS } from '@/Assistant/transcription'

// Sentinel option value for the free-text "Custom…" choice in the model dropdown.
// Empty string is reserved for "Server default" (send no model), so the custom
// sentinel must be a value no real model id can collide with.
const CUSTOM_OPTION = '__custom__'

/**
 * Self-contained Speech-to-text MODEL selector for the Assistant preferences pane.
 *
 * Behavior:
 *  - On mount it BEST-EFFORT fetches the STT models the server advertises
 *    (GET /v1/assistant/transcription/models). Detection is silent: a failure or an
 *    empty list simply means "no detected list" and never shows an error.
 *  - When models are detected, it renders a DROPDOWN with:
 *      "Server default" (empty value, omits the model param),
 *      each detected model id,
 *      "Custom…" which reveals a free-text input.
 *  - When nothing is detected, it offers well-known model IDs and custom entry.
 *
 * The selected model is persisted in the device-local dictation settings
 * (localStorage). Empty value => the transcription request omits `model` so the
 * server's own default model is used.
 */
const SttModelSettings = ({
  application,
  model,
  onChange,
}: {
  application: WebApplication
  model: string
  onChange: (model: string) => void
}) => {
  const { t } = useTranslation('settings')
  const [detected, setDetected] = useState<string[]>([])
  const [detecting, setDetecting] = useState(true)
  const [editingCustom, setEditingCustom] = useState(false)

  // Best-effort detection of server-advertised STT models when the section mounts.
  useEffect(() => {
    let cancelled = false
    setDetecting(true)
    fetchAvailableSttModels(application)
      .then((models) => {
        if (!cancelled) {
          setDetected(models)
        }
      })
      .catch(() => {
        /* detection is best-effort; never surface an error */
      })
      .finally(() => {
        if (!cancelled) {
          setDetecting(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [application])

  // The dropdown options: detected list (if any), unioned with any common STT model
  // names and the user's currently-saved id so it always appears as a real option
  // rather than collapsing into "Custom…".
  const options = useMemo(() => {
    const out: string[] = []
    const seen = new Set<string>()
    const push = (id: string) => {
      const trimmed = id.trim()
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed)
        out.push(trimmed)
      }
    }
    detected.forEach(push)
    // If the server advertised nothing, still offer the well-known ids as hints.
    if (detected.length === 0) {
      KNOWN_STT_MODELS.forEach(push)
    }
    push(model)
    return out
  }, [detected, model])

  const onSelectChange = (value: string) => {
    const custom = value === CUSTOM_OPTION
    setEditingCustom(custom)
    if (!custom) {
      onChange(value)
    }
  }

  return (
    <>
      <Subtitle>{t('assistantVoiceSttModel')}</Subtitle>
      <Text>{t('assistantVoiceSttModelHelp')}</Text>
      {detected.length > 0 && <Text>{t('assistantVoiceSttDetected')}</Text>}

      <select
        aria-label={t('assistantVoiceSttModel')}
        className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
        value={editingCustom ? CUSTOM_OPTION : model.trim()}
        onChange={(event) => onSelectChange(event.target.value)}
      >
        <option value="">{t('assistantVoiceServerDefault')}</option>
        {options.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
        <option value={CUSTOM_OPTION}>{t('assistantVoiceSttCustom')}</option>
      </select>

      {editingCustom && (
        <input
          aria-label={t('assistantVoiceSttCustomId')}
          className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
          type="text"
          value={model}
          placeholder={t('assistantVoiceSttCustomId')}
          onChange={(event) => onChange(event.target.value)}
        />
      )}

      {detecting && (
        <div role="status">
          <Text className="text-passive-1 mt-1">{t('assistantVoiceSttDetecting')}</Text>
        </div>
      )}
    </>
  )
}

export default observer(SttModelSettings)
