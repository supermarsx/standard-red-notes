import {
  ContentType,
  FeatureStatus,
  PreferencesServiceEvent,
  ThemeFeatureDescription,
  UIFeature,
} from '@standardrednotes/snjs'
import { NativeFeatureIdentifier } from '@standardrednotes/features'
import { GetAllThemesUseCase } from '@standardrednotes/ui-services'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { sortThemes } from '@/Utils/SortThemes'
import { Subtitle, Text } from '../../PreferencesComponents/Content'
import { hasSelectedCustomTheme, selectBuiltInTheme, STANDARD_RED_SWATCH } from './ThemeSelection'
import { themeDisplayName } from './themeDisplayName'

type Props = {
  application: WebApplication
  /** Test seam for exercising stream refreshes without constructing sync items. */
  loadThemes?: () => UIFeature<ThemeFeatureDescription>[]
}

const BaseThemePalette: FunctionComponent<Props> = ({ application, loadThemes }) => {
  const { t } = useTranslation('settings')
  const premiumModal = usePremiumModal()
  const [themes, setThemes] = useState<UIFeature<ThemeFeatureDescription>[]>([])

  const reloadThemes = useCallback(() => {
    if (loadThemes) {
      setThemes(
        [...loadThemes()]
          .filter((theme) => theme.featureIdentifier !== NativeFeatureIdentifier.TYPES.StandardRedTheme)
          .sort(sortThemes),
      )
      return
    }
    const usecase = new GetAllThemesUseCase(application.items)
    const { native, thirdParty } = usecase.execute({ excludeLayerable: true })
    setThemes(
      [...thirdParty, ...native]
        .filter((theme) => theme.featureIdentifier !== NativeFeatureIdentifier.TYPES.StandardRedTheme)
        .sort(sortThemes),
    )
  }, [application, loadThemes])

  useEffect(() => {
    reloadThemes()
    const removeThemeStream = application.items.streamItems(ContentType.TYPES.Theme, reloadThemes)
    const removePreferenceObserver = application.preferences.addEventObserver((event) => {
      if (event === PreferencesServiceEvent.LocalPreferencesChanged) {
        reloadThemes()
      }
    })

    return () => {
      removeThemeStream()
      removePreferenceObserver()
    }
  }, [application, reloadThemes])

  const customThemeActive = hasSelectedCustomTheme(application)
  const activeBaseTheme = application.componentManager.getActiveThemes().find((theme) => !theme.layerable)
  const standardRedActive =
    !customThemeActive &&
    (!activeBaseTheme || activeBaseTheme.featureIdentifier === NativeFeatureIdentifier.TYPES.StandardRedTheme)

  const activateTheme = useCallback(
    (theme: UIFeature<ThemeFeatureDescription>) => {
      const isThirdPartyTheme = application.features.isThirdPartyFeature(theme.featureIdentifier)
      const entitled = application.features.getFeatureStatus(theme.uniqueIdentifier) === FeatureStatus.Entitled
      if (!entitled && !isThirdPartyTheme) {
        premiumModal.activate(t('appearanceNamedTheme', { name: themeDisplayName(theme, t) }))
        return
      }

      void selectBuiltInTheme(application, theme)
    },
    [application, premiumModal, t],
  )

  const paletteButtonClasses = (active: boolean) =>
    classNames(
      'border-border bg-default hover:border-info flex min-h-16 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
      'focus:border-info focus:ring-info focus:ring-2 focus:ring-offset-2 focus:ring-offset-default focus:outline-none',
      active && 'border-info bg-info-backdrop',
    )

  return (
    <section className="mt-4" aria-label={t('appearanceBaseTheme')}>
      <Subtitle>{t('appearanceBaseTheme')}</Subtitle>
      <Text>{t('appearanceBaseThemeHelp')}</Text>
      <div
        className="mt-3 grid grid-cols-1 gap-2 @min-[34rem]/settings-pane:grid-cols-2 @min-[50rem]/settings-pane:grid-cols-3"
        role="radiogroup"
        aria-label={t('appearanceBaseTheme')}
      >
        <button
          type="button"
          role="radio"
          aria-checked={standardRedActive}
          data-theme-id={NativeFeatureIdentifier.TYPES.StandardRedTheme}
          className={paletteButtonClasses(standardRedActive)}
          onClick={() => void selectBuiltInTheme(application)}
        >
          <span
            className="border-contrast h-8 w-8 flex-shrink-0 rounded-full border-2 shadow-sm"
            style={{ backgroundColor: STANDARD_RED_SWATCH }}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Standard Red</span>
            <span className="text-passive-0 block text-xs">{t('appearanceBuiltInDarkBase')}</span>
          </span>
          {standardRedActive && <span className="text-info text-xs font-bold">{t('customThemeActive')}</span>}
        </button>

        {themes.map((theme) => {
          const active = !customThemeActive && application.componentManager.isThemeActive(theme)
          const swatch = theme.dockIcon?.background_color ?? 'var(--sn-stylekit-info-color)'
          return (
            <button
              type="button"
              role="radio"
              aria-checked={active}
              data-theme-id={theme.uniqueIdentifier.value}
              className={paletteButtonClasses(active)}
              onClick={() => activateTheme(theme)}
              key={theme.uniqueIdentifier.value}
            >
              <span
                className="border-contrast h-8 w-8 flex-shrink-0 rounded-full border-2 shadow-sm"
                style={{ backgroundColor: swatch }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{themeDisplayName(theme, t)}</span>
                <span className="text-passive-0 block text-xs">
                  {t(
                    application.features.isThirdPartyFeature(theme.featureIdentifier)
                      ? 'appearanceInstalledTheme'
                      : 'appearanceBuiltInTheme',
                  )}
                </span>
              </span>
              {active && <span className="text-info text-xs font-bold">{t('customThemeActive')}</span>}
            </button>
          )
        })}
      </div>
    </section>
  )
}

export default BaseThemePalette
