import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import PreferencesGroup from '../Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../Preferences/PreferencesComponents/PreferencesSegment'
import { Title, Subtitle, Text } from '../Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import {
  DEFAULT_SAMPLING_SETTINGS,
  clampMaxRunTime,
  clampMaxSteps,
  clampTemperature,
  clampTopP,
  loadSamplingSettings,
  MAX_RUN_TIME_MAX_MINUTES,
  MAX_STEPS_MAX,
  RunTimeUnit,
  SamplingSettings,
  saveSamplingSettings,
  TEMPERATURE_MAX,
  TEMPERATURE_MIN,
  TOP_P_MAX,
  TOP_P_MIN,
} from '@/Assistant/samplingSettings'

/**
 * Self-contained Preferences section for AGENT RUNTIME limits and the two
 * "use server default" sampling bypasses. Device-local (localStorage) via the
 * sampling settings module — same persistence pattern as the rest of the
 * assistant's web-local settings.
 *
 * Renders:
 *  - Max agent steps (0 = unlimited, not recommended)
 *  - Max run time (number + Minutes/Hours unit, capped at 200 hours)
 *  - Temperature + Top-p sliders, each with a "Use server default" Switch that
 *    greys/disables the slider and makes the client OMIT that parameter.
 *
 * In Server proxy mode generation is controlled by the authenticated backend
 * profile, so the two client sampling overrides are visible but locked.
 */
const AgentRuntimeSettings = ({
  accountScope,
  serverProxy,
}: {
  accountScope: string | undefined
  serverProxy: boolean
}) => {
  const { t, i18n } = useTranslation('editor')
  const [sampling, setSampling] = useState<SamplingSettings>(() => loadSamplingSettings(accountScope))
  const locale = i18n.resolvedLanguage
  const { decimal, minutes, hours } = useMemo(() => {
    return {
      decimal: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      minutes: new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'long' }),
      hours: new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'long' }),
    }
  }, [locale])

  useEffect(() => {
    setSampling(loadSamplingSettings(accountScope))
  }, [accountScope])

  const updateSampling = useCallback(
    (patch: Partial<SamplingSettings>) => {
      setSampling(() => {
        const next = { ...loadSamplingSettings(accountScope), ...patch }
        saveSamplingSettings(accountScope, next)
        return next
      })
    },
    [accountScope],
  )

  const handleUnitChange = useCallback(
    (unit: RunTimeUnit) => {
      setSampling(() => {
        const current = loadSamplingSettings(accountScope)
        const minutes = current.maxRunTimeUnit === 'hours' ? current.maxRunTime * 60 : current.maxRunTime
        const converted = unit === 'hours' ? minutes / 60 : minutes
        const next = { ...current, maxRunTimeUnit: unit, maxRunTime: clampMaxRunTime(converted, unit) }
        saveSamplingSettings(accountScope, next)
        return next
      })
    },
    [accountScope],
  )

  const stepsUnlimited = sampling.maxSteps <= 0
  const maxHours = MAX_RUN_TIME_MAX_MINUTES / 60
  const temperatureLabel = t('assistantTemperature')
  const topPLabel = t('assistantTopP')
  const backendProfile = t('assistantBackendProfile')
  const providerDefault = t('assistantProviderDefault')

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('assistantRuntimeLimits')}</Title>
        <Text>{t('assistantRuntimeLimitsDescription')}</Text>

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantMaxAgentSteps')}</Subtitle>
        <Text>
          {t('assistantRuntimeStepsHelp', {
            defaultSteps: DEFAULT_SAMPLING_SETTINGS.maxSteps,
            maxSteps: MAX_STEPS_MAX,
          })}
        </Text>
        <Text>
          <strong>{t('assistantUnlimitedRuntimeSteps')}</strong>
        </Text>
        <input
          className="border-border bg-default mt-2 w-28 rounded border px-2 py-1.5 text-sm"
          type="number"
          aria-label={t('assistantMaxAgentSteps')}
          min={0}
          max={MAX_STEPS_MAX}
          value={sampling.maxSteps}
          onChange={(event) => updateSampling({ maxSteps: clampMaxSteps(Number(event.target.value)) })}
        />
        {stepsUnlimited && <Text className="text-warning mt-1">{t('assistantUnlimitedRuntimeStepsHelp')}</Text>}

        <HorizontalSeparator classes="my-4" />

        <Subtitle>{t('assistantMaxRuntime')}</Subtitle>
        <Text>
          {t('assistantMaxRuntimeHelp', {
            defaultTime: minutes.format(DEFAULT_SAMPLING_SETTINGS.maxRunTime),
            maxTime: hours.format(maxHours),
          })}
        </Text>
        <div className="mt-2 flex items-center gap-2">
          <input
            className="border-border bg-default w-28 rounded border px-2 py-1.5 text-sm"
            type="number"
            aria-label={t('assistantMaxRuntime')}
            min={sampling.maxRunTimeUnit === 'hours' ? 0 : 1}
            max={sampling.maxRunTimeUnit === 'hours' ? maxHours : MAX_RUN_TIME_MAX_MINUTES}
            step={sampling.maxRunTimeUnit === 'hours' ? 0.5 : 1}
            value={sampling.maxRunTime}
            onChange={(event) =>
              updateSampling({ maxRunTime: clampMaxRunTime(Number(event.target.value), sampling.maxRunTimeUnit) })
            }
          />
          <select
            className="border-border bg-default rounded border px-2 py-1.5 text-sm"
            aria-label={t('assistantRuntimeUnit')}
            value={sampling.maxRunTimeUnit}
            onChange={(event) => handleUnitChange(event.target.value as RunTimeUnit)}
          >
            <option value="minutes">{t('assistantMinutes')}</option>
            <option value="hours">{t('assistantHours')}</option>
          </select>
        </div>

        <HorizontalSeparator classes="my-4" />
        <Text className="mb-3">
          {t(serverProxy ? 'assistantRuntimeSamplingProxy' : 'assistantRuntimeSamplingDirect', {
            providerDefault: t('assistantUseProviderDefault'),
          })}
        </Text>

        <div className="flex items-center justify-between">
          <div className="me-4 flex flex-col">
            <Subtitle>
              {temperatureLabel}{' '}
              {serverProxy
                ? backendProfile
                : sampling.useServerTemperature
                  ? providerDefault
                  : decimal.format(sampling.temperature)}
            </Subtitle>
            <Text>{t('assistantRuntimeTemperatureHelp', { minimum: TEMPERATURE_MIN, maximum: TEMPERATURE_MAX })}</Text>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Text className="text-passive-1">{t('assistantUseProviderDefault')}</Text>
            <Switch
              aria-label={t('assistantRuntimeTemperatureDefault')}
              checked={sampling.useServerTemperature}
              disabled={serverProxy}
              onChange={(value) => updateSampling({ useServerTemperature: value })}
            />
          </div>
        </div>
        <input
          className="mt-2 w-full disabled:opacity-40"
          type="range"
          aria-label={temperatureLabel}
          min={TEMPERATURE_MIN}
          max={TEMPERATURE_MAX}
          step={0.05}
          disabled={serverProxy || sampling.useServerTemperature}
          value={sampling.temperature}
          onChange={(event) => updateSampling({ temperature: clampTemperature(Number(event.target.value)) })}
        />

        <HorizontalSeparator classes="my-4" />

        <div className="flex items-center justify-between">
          <div className="me-4 flex flex-col">
            <Subtitle>
              {topPLabel}{' '}
              {serverProxy ? backendProfile : sampling.useServerTopP ? providerDefault : decimal.format(sampling.topP)}
            </Subtitle>
            <Text>{t('assistantRuntimeTopPHelp', { minimum: TOP_P_MIN, maximum: TOP_P_MAX })}</Text>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Text className="text-passive-1">{t('assistantUseProviderDefault')}</Text>
            <Switch
              aria-label={t('assistantRuntimeTopPDefault')}
              checked={sampling.useServerTopP}
              disabled={serverProxy}
              onChange={(value) => updateSampling({ useServerTopP: value })}
            />
          </div>
        </div>
        <input
          className="mt-2 w-full disabled:opacity-40"
          type="range"
          aria-label={topPLabel}
          min={TOP_P_MIN}
          max={TOP_P_MAX}
          step={0.05}
          disabled={serverProxy || sampling.useServerTopP}
          value={sampling.topP}
          onChange={(event) => updateSampling({ topP: clampTopP(Number(event.target.value)) })}
        />
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default AgentRuntimeSettings
