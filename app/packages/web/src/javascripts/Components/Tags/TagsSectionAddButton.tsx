import IconButton from '@/Components/Button/IconButton'
import { CREATE_NEW_TAG_COMMAND } from '@standardrednotes/ui-services'
import { useShortcutLabel } from '../KeyboardShortcutIndicator/shortcutKeyLabel'
import { observer } from 'mobx-react-lite'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useKeyboardService } from '../KeyboardServiceProvider'
import { useApplication } from '../ApplicationProvider'

type Props = {
  isFolder?: boolean
}

function TagsSectionAddButton({ isFolder = false }: Props) {
  const application = useApplication()
  const keyboardService = useKeyboardService()
  const { t } = useTranslation('navigation')
  const shortcutLabel = useShortcutLabel()

  const addNewTag = useCallback(() => {
    if (isFolder) {
      application.navigationController.createNewFolderTemplate()
    } else {
      application.navigationController.createNewTemplate()
    }
  }, [application.navigationController, isFolder])

  const shortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(CREATE_NEW_TAG_COMMAND)),
    [keyboardService, shortcutLabel],
  )

  return (
    <IconButton
      focusable={true}
      icon="add"
      title={`${isFolder ? t('createNewFolder') : t('createNewTag')} (${shortcut})`}
      className="text-neutral p-0"
      onClick={addNewTag}
    />
  )
}

export default observer(TagsSectionAddButton)
