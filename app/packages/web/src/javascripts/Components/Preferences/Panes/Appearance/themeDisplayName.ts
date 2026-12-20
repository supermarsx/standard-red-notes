import { NativeFeatureIdentifier } from '@standardrednotes/features'
import type { ThemeFeatureDescription, UIFeature } from '@standardrednotes/snjs'

const themeNameKeys = new Map<string, string>([
  [NativeFeatureIdentifier.TYPES.MidnightTheme, 'appearanceThemeMidnight'],
  [NativeFeatureIdentifier.TYPES.SolarizedDarkTheme, 'appearanceThemeSolarizedDark'],
  [NativeFeatureIdentifier.TYPES.AutobiographyTheme, 'appearanceThemeAutobiography'],
  [NativeFeatureIdentifier.TYPES.DarkTheme, 'appearanceModeDark'],
  [NativeFeatureIdentifier.TYPES.TitaniumTheme, 'appearanceThemeTitanium'],
  [NativeFeatureIdentifier.TYPES.DynamicTheme, 'appearanceThemeDynamicPanels'],
  [NativeFeatureIdentifier.TYPES.ProtonTheme, 'appearanceThemeCarbon'],
  [NativeFeatureIdentifier.TYPES.StandardBlueDarkTheme, 'appearanceThemeStandardBlueDark'],
  [NativeFeatureIdentifier.TYPES.DarkMintTheme, 'appearanceThemeDarkMint'],
  [NativeFeatureIdentifier.TYPES.LightsOutTheme, 'appearanceThemeLightsOut'],
])

export function themeDisplayName(
  theme: UIFeature<ThemeFeatureDescription>,
  t: (key: string, options: { defaultValue: string }) => string,
): string {
  const key = themeNameKeys.get(theme.featureIdentifier)
  return key ? t(key, { defaultValue: theme.displayName }) : theme.displayName
}
