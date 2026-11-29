import type { TFunction } from 'i18next'

export const calculateReadTime = (words: number, t: TFunction<'notes'>) => {
  const minutes = Math.round(words / 200)
  return minutes ? t('minuteCount', { count: minutes }) : t('lessThanMinute')
}
