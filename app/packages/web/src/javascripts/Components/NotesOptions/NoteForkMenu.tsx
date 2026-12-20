import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import type { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'
import Icon from '@/Components/Icon/Icon'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
import { useApplication } from '@/Components/ApplicationProvider'
import { ForkManager } from '@/Components/SuperEditor/Review/ForkManager'
import { canForkNote, forkNote, resolveForkSourceNote } from '@/Components/SuperEditor/Review/noteFork'
import { iconClass } from './ClassNames'

function NoteForkMenu({
  note,
  closeMenu,
  requestDisableClickOutside,
}: {
  note: SNNote
  closeMenu: () => void
  requestDisableClickOutside?: (disabled: boolean) => void
}) {
  const application = useApplication()
  const { t } = useTranslation('editor')
  const [managerOpen, setManagerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const canManage = !note.trashed && application.isAuthorizedToRenderItem(note)
  const canCreate = canManage && canForkNote(application, note)
  const source = canManage ? resolveForkSourceNote(application, note) : undefined

  useEffect(() => {
    if (!managerOpen || !canManage) {
      return
    }
    requestDisableClickOutside?.(true)
    return () => requestDisableClickOutside?.(false)
  }, [managerOpen, canManage, requestDisableClickOutside])

  if (!canManage) {
    return null
  }

  const openNote = async (
    target: () => Pick<SNNote, 'uuid'> | undefined | Promise<Pick<SNNote, 'uuid'> | undefined>,
  ) => {
    if (inFlight.current) {
      return
    }
    inFlight.current = true
    setBusy(true)
    try {
      const item = await target()
      if (!item) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('editor:forkNoteFailed') }))
        return
      }
      await application.itemListController.selectItem(item.uuid, true)
      closeMenu()
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('editor:forkNoteFailed') }))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <MenuSubmenu label={t('forkNoteGroup')} icon="merge">
        {canCreate && (
          <MenuItem
            disabled={busy}
            onClick={() =>
              openNote(() => forkNote(application, note, (current) => t('forkNoteTitle', { title: current.title })))
            }
          >
            <Icon type="merge" className={`${iconClass} rotate-180`} />
            {t('forkNote')}
          </MenuItem>
        )}
        {source && (
          <MenuItem disabled={busy} onClick={() => openNote(() => resolveForkSourceNote(application, note))}>
            <Icon type="file" className={iconClass} />
            {t('forkNoteOpenSource')}
          </MenuItem>
        )}
        <MenuItem onClick={() => setManagerOpen(true)} disabled={busy}>
          <Icon type="tune" className={iconClass} />
          {t('forkManage')}
        </MenuItem>
      </MenuSubmenu>
      {managerOpen && <ForkManager note={note} close={() => setManagerOpen(false)} />}
    </>
  )
}

export default observer(NoteForkMenu)
