import { useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import type { DecryptedItemInterface, VaultListingInterface } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { useApplication } from '../ApplicationProvider'
import Icon from '../Icon/Icon'
import Popover from '../Popover/Popover'
import { VaultMenu } from './AddToVaultMenuOption'
import type { NoteViewController } from '../NoteView/Controller/NoteViewController'

export default observer(function NoteVaultPicker({
  item,
  vault,
}: {
  item: DecryptedItemInterface
  vault?: VaultListingInterface
}) {
  const application = useApplication()
  const { t, i18n } = useTranslation('sharing')
  const [open, setOpen] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  if (!application.featuresController?.isVaultsEnabled()) {
    return null
  }
  const disabled =
    preparing ||
    !!(
      vault &&
      (application.vaultLocks.isVaultLocked(vault) ||
        (vault.isSharedVaultListing() &&
          (application.vaultUsers.isCurrentUserReadonlyVaultMember(vault) ||
            !application.vaultUsers.isCurrentUserSharedVaultAdmin(vault))))
    )
  return (
    <>
      <button
        type="button"
        ref={anchor}
        aria-label={t('noteVaultPickerTitle')}
        aria-expanded={open}
        aria-busy={preparing}
        disabled={disabled}
        className="border-border hover:bg-contrast flex h-6 max-w-52 items-center gap-1 rounded border px-2 text-xs disabled:opacity-50"
        onClick={() => {
          setPreparing(true)
          const controllers = application.itemControllerGroup.itemControllers.filter(
            (controller): controller is NoteViewController =>
              controller.item?.uuid === item.uuid && 'flushAndAwaitPendingSave' in controller,
          )
          void Promise.all(controllers.map((controller) => controller.flushAndAwaitPendingSave()))
            .then(async () => {
              if (application.items.isTemplateItem(item) && !application.items.findItem(item.uuid)) {
                const controller = controllers.find((candidate) => candidate.isTemplateNote)
                if (!controller) {
                  throw new Error('The draft note is not available to save.')
                }
                await controller.insertTemplatedNote()
              }
              setOpen(!open)
            })
            .catch((error) => {
              console.error(error)
              void alertDialog({ text: () => i18n.t('sharing:noteVaultPickerSaveFailed') })
            })
            .finally(() => setPreparing(false))
        }}
      >
        <Icon type={vault?.iconString ?? 'safe-square'} size="small" />
        <span className="truncate">{vault?.name ?? t('noteVaultPickerAdd')}</span>
        <Icon type="chevron-down" size="small" />
      </button>
      <Popover
        title={t('noteVaultPickerTitle')}
        open={open}
        togglePopover={() => setOpen(false)}
        anchorElement={anchor}
        side="bottom"
        align="start"
      >
        <VaultMenu
          items={[application.items.findItem(item.uuid) ?? item]}
          allowMovingBetweenVaults
          onMoved={() => setOpen(false)}
        />
      </Popover>
    </>
  )
})
