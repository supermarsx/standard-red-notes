import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { WebApplication } from '@/Application/WebApplication'
import PreferencesGroup from '../Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../Preferences/PreferencesComponents/PreferencesSegment'
import { Title, Subtitle, Text } from '../Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { NARRATION_STYLES } from '@/Assistant/narration'
import {
  clampRate,
  loadNarrationSettings,
  NarrationSettings as NarrationSettingsType,
  NarrationStyleSetting,
  saveNarrationSettings,
} from '@/Assistant/narrationSettings'
import { COMMON_LANGUAGE_OPTIONS } from '@/Assistant/languages'
import { getTtsAvailability, listWebSpeechVoices } from '@/Assistant/tts'

/**
 * Self-contained preferences section for narration / text-to-speech defaults,
 * including the default language/dialect and clarification. Drop it into the
 * Assistant preferences pane (it renders its own PreferencesGroup so it slots in
 * between the pane's other groups). Settings persist to device-local localStorage.
 */
const NarrationSettings = ({ application }: { application: WebApplication }) => {
  const { t, i18n } = useTranslation('settings')
  const languagesId = useId()
  const language = i18n.resolvedLanguage
  const { languages, rateFormat } = useMemo(() => {
    const names = new Intl.DisplayNames(language, { type: 'language' })
    return {
      languages: COMMON_LANGUAGE_OPTIONS.map(([code, name]) => ({ code, name: names.of(code) ?? name })).sort((a, b) =>
        a.name.localeCompare(b.name, language),
      ),
      rateFormat: new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    }
  }, [language])
  const [narration, setNarration] = useState<NarrationSettingsType>(() => loadNarrationSettings())
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => listWebSpeechVoices())
  const ttsAvailability = useMemo(() => getTtsAvailability(application), [application])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }
    const update = () => setVoices(listWebSpeechVoices())
    update()
    window.speechSynthesis.onvoiceschanged = update
    return () => {
      window.speechSynthesis.onvoiceschanged = null
    }
  }, [])

  const updateNarration = useCallback((patch: Partial<NarrationSettingsType>) => {
    setNarration((prev) => {
      const next = { ...prev, ...patch }
      saveNarrationSettings(next)
      return next
    })
  }, [])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('assistantVoiceNarration')}</Title>
        <Text>{t('assistantVoiceNarrationHelp')}</Text>
        <Text className="text-passive-1 mt-2">
          {ttsAvailability.modelAvailable ? t('assistantVoiceTtsModel') : t('assistantVoiceTtsDevice')}
        </Text>

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceDefaultStyle')}</Subtitle>
        <Text>{t('assistantVoiceDefaultStyleHelp')}</Text>
        <select
          aria-label={t('assistantVoiceDefaultStyle')}
          className="border-border bg-default mt-2 rounded border px-2 py-1.5 text-sm"
          value={narration.defaultStyle}
          onChange={(event) => updateNarration({ defaultStyle: event.target.value as NarrationStyleSetting })}
        >
          <option value="ask">{t('assistantVoiceAskEachTime')}</option>
          {NARRATION_STYLES.map((style) => (
            <option key={style.id} value={style.id}>
              {t(`assistantVoiceStyle_${style.id}`)}
            </option>
          ))}
        </select>

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceDefaultLanguage')}</Subtitle>
        <Text>{t('assistantVoiceDefaultLanguageHelp')}</Text>
        <input
          aria-label={t('assistantVoiceDefaultLanguage')}
          className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
          type="text"
          list={languagesId}
          value={narration.language}
          placeholder={t('assistantVoiceDefaultLanguagePlaceholder')}
          onChange={(event) => updateNarration({ language: event.target.value })}
        />
        <datalist id={languagesId}>
          {languages.map(({ code, name }) => (
            <option key={code} value={code} label={name} />
          ))}
        </datalist>

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceClarification')}</Subtitle>
        <Text>{t('assistantVoiceClarificationHelp')}</Text>
        <input
          aria-label={t('assistantVoiceClarification')}
          className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
          type="text"
          value={narration.clarification}
          placeholder={t('assistantVoiceClarificationPlaceholder')}
          onChange={(event) => updateNarration({ clarification: event.target.value })}
        />

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceDevice')}</Subtitle>
        <Text>{t('assistantVoiceDeviceHelp')}</Text>
        {voices.length > 0 ? (
          <select
            aria-label={t('assistantVoiceDevice')}
            className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
            value={narration.voiceURI}
            onChange={(event) => updateNarration({ voiceURI: event.target.value })}
          >
            <option value="">{t('assistantVoiceBrowserDefault')}</option>
            {voices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name} ({voice.lang})
              </option>
            ))}
          </select>
        ) : (
          <Text className="text-passive-1 mt-2">{t('assistantVoiceNoDeviceVoices')}</Text>
        )}

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceModel')}</Subtitle>
        <Text>{t('assistantVoiceModelHelp')}</Text>
        <input
          aria-label={t('assistantVoiceModel')}
          className="border-border bg-default mt-2 w-full rounded border px-2 py-1.5 text-sm"
          type="text"
          value={narration.modelVoice}
          placeholder="alloy"
          onChange={(event) => updateNarration({ modelVoice: event.target.value })}
        />

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantVoiceSpeedValue', { rate: rateFormat.format(narration.rate) })}</Subtitle>
        <Text>{t('assistantVoiceSpeedHelp')}</Text>
        <input
          aria-label={t('assistantVoiceSpeed')}
          aria-valuetext={t('assistantVoiceSpeedValue', { rate: rateFormat.format(narration.rate) })}
          className="mt-2 w-full"
          type="range"
          min={0.5}
          max={2}
          step={0.1}
          value={narration.rate}
          onChange={(event) => updateNarration({ rate: clampRate(Number(event.target.value)) })}
        />
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(NarrationSettings)
