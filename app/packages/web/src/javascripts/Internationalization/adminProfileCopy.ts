import englishDetails from './Resources/en/adminProfileDetails'
import englishProfiles from './Resources/en/adminProfilesExtras'

export const englishAdminProfiles = {
  ...englishProfiles,
  ...englishDetails,
  'common:delete': 'Delete',
  'common:enabled': 'Enabled',
  'auth:username': 'Username',
}

export type AdminProfileCopy = (
  key: keyof typeof englishAdminProfiles,
  values?: Record<string, string | number>,
) => string

export const defaultAdminProfileCopy: AdminProfileCopy = (key, values) => {
  const phrase = englishAdminProfiles[key]
  return values
    ? phrase.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => String(values[name] ?? placeholder))
    : phrase
}
