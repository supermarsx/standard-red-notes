import { ComponentAction, ComponentPermission } from '@standardrednotes/features'
import { ComponentInterface, ContentType } from '@standardrednotes/snjs'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import ModalDialogButtons from '../Modal/ModalDialogButtons'
import Modal from '../Modal/Modal'

type Props = {
  callback: (approved: boolean) => void
  dismiss: () => void
  component: ComponentInterface
  permissions: readonly ComponentPermission[]
}

const batchTypeLabels = new Map<string, string>([
  [ContentType.TYPES.FilesafeCredentials, 'deviceStorageTypeFileSafeCredentials'],
  [ContentType.TYPES.FilesafeFileMetadata, 'componentPermissionFileSafeMetadata'],
  [ContentType.TYPES.FilesafeIntegration, 'deviceStorageTypeFileSafeIntegrations'],
])

const PermissionsModal = ({ callback, component, dismiss, permissions }: Props) => {
  const { t } = useTranslation(['settings', 'common'])
  const accept = useCallback(() => {
    callback(true)
    dismiss()
  }, [callback, dismiss])

  const deny = useCallback(() => {
    callback(false)
    dismiss()
  }, [callback, dismiss])

  const contextRequested = permissions.some(({ name }) => name === ComponentAction.StreamContextItem)
  const batchTypes = [
    ...new Set(
      permissions
        .filter(({ name }) => name === ComponentAction.StreamItems)
        .flatMap(({ content_types }) => content_types ?? []),
    ),
  ]
  const otherPermissions = [
    ...new Set(
      permissions
        .map(({ name }) => name)
        .filter((name) => name !== ComponentAction.StreamContextItem && name !== ComponentAction.StreamItems),
    ),
  ]
  const allow = t('componentPermissionAllow')

  return (
    <Modal
      title={t('componentPermissionTitle')}
      close={deny}
      actions={[
        { label: t('common:cancel'), onClick: deny, type: 'cancel', mobileSlot: 'left' },
        {
          label: allow,
          onClick: accept,
          type: 'primary',
          mobileSlot: 'right',
        },
      ]}
      customFooter={
        <ModalDialogButtons className="hidden md:flex">
          <Button primary fullWidth onClick={accept} className="block">
            {allow}
          </Button>
        </ModalDialogButtons>
      }
    >
      <div className="flex flex-col gap-3 px-4 py-4 text-sm">
        <p className="text-base font-semibold [overflow-wrap:anywhere]">
          <bdi>{component.displayName}</bdi>
        </p>
        <p>{t('componentPermissionRequest')}</p>
        {contextRequested || batchTypes.length || otherPermissions.length ? (
          <ul className="flex list-disc flex-col gap-2 ps-5">
            {contextRequested && <li>{t('componentPermissionContext')}</li>}
            {batchTypes.length > 0 && (
              <li>
                {t('componentPermissionBatch')}
                <ul className="list-disc ps-5 [overflow-wrap:anywhere]">
                  {batchTypes.map((type) => {
                    const label = batchTypeLabels.get(type)
                    return <li key={type}>{label ? t(label) : t('componentPermissionOtherType', { type })}</li>
                  })}
                </ul>
              </li>
            )}
            {otherPermissions.map((permission) => (
              <li key={permission} className="[overflow-wrap:anywhere]">
                {t('componentPermissionOtherAction', { permission })}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('componentPermissionNoScope')}</p>
        )}
        <p className="text-passive-0">{t('componentPermissionSaved')}</p>
      </div>
    </Modal>
  )
}

export default PermissionsModal
