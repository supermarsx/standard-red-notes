import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { applyUiScale, normalizeUiScale, UI_SCALE_KEY } from '@/View/uiScale'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title, Text } from '../../PreferencesComponents/Content'

export default function InterfaceScale() {
  const application = useApplication()
  const { t, i18n } = useTranslation('settings')
  const [value, setValue] = useState(() => normalizeUiScale(application.getPreference(UI_SCALE_KEY, 100)))
  const latest = useRef(value),
    saved = useRef(value)
  const [error, setError] = useState(false)
  const id = useId()
  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' })
  const defaultScale = percent.format(1)
  const currentScale = percent.format(value / 100)
  useEffect(
    () =>
      application.addEventObserver(async () => {
        const next = normalizeUiScale(application.getPreference(UI_SCALE_KEY, 100))
        latest.current = next
        saved.current = next
        setValue(next)
      }, ApplicationEvent.PreferencesChanged),
    [application],
  )
  const preview = (next: number) => {
    latest.current = normalizeUiScale(next)
    setValue(latest.current)
    applyUiScale(latest.current)
  }
  const save = () => {
    const next = latest.current
    if (saved.current === next) {
      return
    }
    const previous = saved.current
    saved.current = next
    void application
      .setPreference(UI_SCALE_KEY, next)
      .then(() => setError(false))
      .catch(() => {
        saved.current = previous
        setError(true)
      })
  }
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('appearanceInterfaceScale')}</Title>
        <Text>{t('appearanceScaleHelp', { scale: defaultScale })}</Text>
        <div className="mt-3 flex max-w-full min-w-0 flex-col gap-3" data-interface-scale-controls="">
          <label htmlFor={id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
            {t('appearanceInterfaceScale')}
            <output htmlFor={id} className="font-semibold tabular-nums">
              {currentScale}
            </output>
          </label>
          <input
            id={id}
            type="range"
            className="block w-full max-w-full min-w-0"
            aria-label={t('appearanceInterfaceScale')}
            aria-valuetext={currentScale}
            min={75}
            max={150}
            step={5}
            value={value}
            onChange={(event) => preview(Number(event.target.value))}
            onPointerUp={save}
            onKeyUp={save}
            onBlur={save}
          />
          <div className="grid min-w-0 grid-cols-3 gap-1">
            {[80, 90, 100, 110, 125, 150].map((scale) => (
              <button
                key={scale}
                type="button"
                aria-pressed={value === scale}
                className="border-border bg-default text-text hover:bg-contrast aria-pressed:border-info aria-pressed:bg-info aria-pressed:text-info-contrast min-w-0 rounded border px-1 py-1 text-xs"
                onClick={() => {
                  preview(scale)
                  save()
                }}
              >
                {percent.format(scale / 100)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="text-info justify-self-start text-sm underline"
            onClick={() => {
              preview(100)
              save()
            }}
          >
            {t('appearanceScaleReset', { scale: defaultScale })}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-danger mt-2 text-sm">
            {t('appearanceScaleSaveFailed')}
          </p>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
