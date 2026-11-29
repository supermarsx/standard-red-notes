import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import MobileItemsListButton from '../NoteGroupView/MobileItemsListButton'

type Props = {
  showAccountMenu: () => void
  onViewItem: () => void
  hasProtectionSources: boolean
  itemType: 'note' | 'file'
  requiresAppPasscode?: boolean
  hasAppPasscode?: boolean
  openSecurity?: () => void
}

const ProtectedItemOverlay = ({
  showAccountMenu,
  onViewItem,
  hasProtectionSources,
  itemType,
  requiresAppPasscode,
  hasAppPasscode,
  openSecurity,
}: Props) => {
  const { t } = useTranslation('auth')
  const isNote = itemType === 'note'
  const needsPasscodeSetup = requiresAppPasscode && !hasAppPasscode
  const instructionText = requiresAppPasscode
    ? needsPasscodeSetup
      ? t(isNote ? 'setupPasscodeNote' : 'setupPasscodeFile')
      : t(isNote ? 'enterPasscodeNote' : 'enterPasscodeFile')
    : hasProtectionSources
      ? t(isNote ? 'authenticateToViewNote' : 'files:authenticateToView')
      : t(isNote ? 'addPasscodeToViewNote' : 'files:addPasscodeToView')

  return (
    <div aria-label={t('protectedOverlay')} className="section editor sn-component p-5">
      <div className="flex h-full flex-grow flex-col justify-center md:flex-row md:items-center">
        <div className="mb-auto p-4 md:hidden">
          <MobileItemsListButton />
        </div>
        <div className="mb-auto flex max-w-md flex-col items-center justify-center text-center md:mb-0">
          <h1 className="m-0 w-full text-2xl font-bold">{t(isNote ? 'protectedNoteTitle' : 'protectedFileTitle')}</h1>
          <p className="mt-2 w-full text-lg">{instructionText}</p>
          <div className="mt-4 flex gap-3">
            {!requiresAppPasscode && !hasProtectionSources && (
              <Button
                primary
                small
                onClick={() => {
                  showAccountMenu()
                }}
              >
                {t('files:openAccountMenu')}
              </Button>
            )}
            {needsPasscodeSetup ? (
              <Button small primary onClick={openSecurity}>
                {t('openSecurity')}
              </Button>
            ) : (
              <Button small onClick={onViewItem}>
                {t(
                  requiresAppPasscode || hasProtectionSources ? 'authenticate' : isNote ? 'viewNote' : 'files:viewFile',
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ProtectedItemOverlay
