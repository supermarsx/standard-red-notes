import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { defaultAdminProfileCopy, type AdminProfileCopy } from './adminProfileCopy'

export type { AdminProfileCopy } from './adminProfileCopy'

export function useAdminProfileCopy(): AdminProfileCopy {
  const { t } = useTranslation('settings')
  return useCallback((key, values) => t(key, { ...values, defaultValue: defaultAdminProfileCopy(key, values) }), [t])
}
