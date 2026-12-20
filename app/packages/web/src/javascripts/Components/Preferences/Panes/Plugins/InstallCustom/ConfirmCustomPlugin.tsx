import { ContentType, ThirdPartyFeatureDescription } from '@standardrednotes/snjs'
import Button from '@/Components/Button/Button'
import { Fragment, FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { Title, Text, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '../../../PreferencesComponents/PreferencesSegment'

const ConfirmCustomPlugin: FunctionComponent<{
  plugin: ThirdPartyFeatureDescription
  callback: (confirmed: boolean) => void
}> = ({ plugin, callback }) => {
  const { t } = useTranslation(['settings', 'common', 'notes', 'files', 'search', 'editor'])
  const types = {
    [ContentType.TYPES.Component]: t('search:noteTypeLabel'),
    [ContentType.TYPES.Theme]: t('editor:mermaidUiTheme'),
    [ContentType.TYPES.ActionsExtension]: t('pluginsTypeActions'),
    [ContentType.TYPES.ExtensionRepo]: t('pluginsTypeRepository'),
  }

  const fields = [
    {
      id: 'name',
      label: t('notes:nameLabel'),
      value: plugin.name,
    },
    {
      id: 'description',
      label: t('files:fileDescription'),
      value: plugin.description,
    },
    {
      id: 'version',
      label: t('notes:researchLibraryField_version'),
      value: plugin.version,
    },
    {
      id: 'hosted-url',
      label: t('pluginsHostedUrl'),
      value: plugin.url,
    },
    {
      id: 'download-url',
      label: t('pluginsDownloadUrl'),
      value: plugin.download_url,
    },
    {
      id: 'type',
      label: t('pluginsType'),
      value: Object.hasOwn(types, plugin.content_type) ? types[plugin.content_type as keyof typeof types] : undefined,
    },
  ]

  return (
    <PreferencesSegment>
      <Title>{t('pluginsConfirm')}</Title>

      {fields.map((field) => {
        if (!field.value) {
          return undefined
        }
        return (
          <Fragment key={field.id}>
            <Subtitle>{field.label}</Subtitle>
            <Text className="wrap mb-2">{field.value}</Text>
          </Fragment>
        )
      })}

      <div className="mt-3 flex flex-row">
        <Button className="min-w-20" label={t('common:cancel')} onClick={() => callback(false)} />

        <div className="min-w-3" />

        <Button className="min-w-20" label={t('pluginsInstall')} onClick={() => callback(true)} />
      </div>
    </PreferencesSegment>
  )
}

export default ConfirmCustomPlugin
