import { useTranslation } from 'react-i18next'

const SyncResolutionMenu = ({ close }: { close: () => void }) => {
  const { t } = useTranslation(['notes', 'common'])

  return (
    <div className="sn-component">
      <div
        id="sync-resolution-menu"
        className="z-footer-bar-item-panel border-border bg-default shadow-main absolute end-0 bottom-[40px] mt-4 flex max-h-[85vh] min-w-[300px] flex-col border border-solid"
      >
        <div className="border-border bg-contrast text-text flex shrink-0 items-center justify-between border-b border-solid px-6 py-3">
          <div className="text-base font-medium">{t('syncResolutionTitle')}</div>
          <button type="button" onClick={close} className="text-info text-sm font-bold">
            {t('common:close')}
          </button>
        </div>
        <div className="h-full grow overflow-auto p-6 text-sm leading-tight">
          <div className="mb-3.5">{t('syncResolutionMismatch')}</div>
          <div className="mb-3.5">
            <div className="mb-2 font-bold">{t('syncResolutionRestart')}</div>
            <div>{t('syncResolutionRestartDescription')}</div>
          </div>
          <div>
            <div className="mb-2 font-bold">{t('syncResolutionSignInAgain')}</div>
            <div>{t('syncResolutionSignInAgainDescription')}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SyncResolutionMenu
