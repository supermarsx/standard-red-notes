import { useAssistantCopy } from './useAssistantCopy'
import { useState } from 'react'
import {
  DEFAULT_DEEP_RESEARCH_SETTINGS,
  loadDeepResearchSettings,
  normalizeDeepResearchWebLimits,
  saveDeepResearchSettings,
} from '@/Assistant/deepResearchSettings'

const defaultLimits = normalizeDeepResearchWebLimits(DEFAULT_DEEP_RESEARCH_SETTINGS)

export default function DeepResearchLimitsSetting() {
  const copy = useAssistantCopy()
  const [limits, setLimits] = useState(() => normalizeDeepResearchWebLimits(loadDeepResearchSettings()))
  const update = (key: 'maxSources' | 'timeBudgetMinutes', value: number) => {
    const next = normalizeDeepResearchWebLimits({ ...limits, [key]: value })
    saveDeepResearchSettings({ ...loadDeepResearchSettings(), ...next })
    setLimits(next)
  }
  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-semibold">{copy('assistantDeepResearchBudget')}</legend>
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2">
          {copy('assistantMaximumSources')}
          <input
            aria-label={copy('assistantDeepResearchMaximumSources')}
            type="number"
            min={1}
            max={600}
            value={limits.maxSources}
            onChange={(event) => update('maxSources', Number(event.target.value))}
            className="border-border bg-default w-20 rounded border px-2 py-1"
          />
        </label>
        <label className="flex items-center gap-2">
          {copy('assistantMinutes')}
          <input
            aria-label={copy('assistantDeepResearchTimeBudget')}
            type="number"
            min={1}
            max={120}
            value={limits.timeBudgetMinutes}
            onChange={(event) => update('timeBudgetMinutes', Number(event.target.value))}
            className="border-border bg-default w-20 rounded border px-2 py-1"
          />
        </label>
      </div>
      <p className="text-passive-1 mt-2 text-xs">
        {copy('assistantResearchBudgetDefaults', {
          sources: defaultLimits.maxSources,
          minutes: defaultLimits.timeBudgetMinutes,
        })}
      </p>
    </fieldset>
  )
}
