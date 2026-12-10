import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { defaultAdminProfileCopy, type AdminProfileCopy } from './adminProfileCopy'
import i18n from './i18n'

export type { AdminProfileCopy } from './adminProfileCopy'

const translateProfile = i18n.getFixedT(null, 'settings')
export const currentAdminProfileCopy: AdminProfileCopy = (key, values) => {
  const defaultValue = defaultAdminProfileCopy(key, values)
  return i18n.isInitialized ? translateProfile(key, { ...values, defaultValue }) : defaultValue
}

export function useAdminProfileCopy(): AdminProfileCopy {
  const { t } = useTranslation('settings')
  return useCallback((key, values) => t(key, { ...values, defaultValue: defaultAdminProfileCopy(key, values) }), [t])
}
