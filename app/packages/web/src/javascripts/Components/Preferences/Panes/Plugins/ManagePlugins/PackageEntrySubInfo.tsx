import { useApplication } from '@/Components/ApplicationProvider'
import Button from '@/Components/Button/Button'
import { FunctionComponent, useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AnyPackageType } from '../AnyPackageType'
import { ComponentInterface, ComponentMutator } from '@standardrednotes/snjs'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import { builtInReplacement } from '../builtInReplacement'

type Props = {
  plugin: AnyPackageType
}

const PluginEntrySubInfo: FunctionComponent<Props> = ({ plugin }) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'notes'])
  const application = useApplication()
  const replacement = builtInReplacement({
    identifier: 'identifier' in plugin ? plugin.identifier : undefined,
    content_type: plugin.content_type,
  })

  const isThirdParty = 'identifier' in plugin && application.features.isThirdPartyFeature(plugin.identifier)

  const [isRenaming, setIsRenaming] = useState(false)
  const [newPluginName, setNewPluginName] = useState<string>(plugin.name)

  const renameable = isThirdParty

  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus()
    }
  }, [inputRef, isRenaming])

  const startRenaming = () => {
    setNewPluginName(plugin.name)
    setIsRenaming(true)
  }

  const cancelRename = () => {
    setNewPluginName(plugin.name)
    setIsRenaming(false)
  }

  const confirmRename = () => {
    if (!newPluginName) {
      return
    }
    changeName(newPluginName)
    setIsRenaming(false)
  }

  const [_, setPluginName] = useState(plugin.displayName)

  const changeName = (newName: string) => {
    setPluginName(newName)
    application.changeAndSaveItem
      .execute<ComponentMutator>(plugin, (mutator) => {
        mutator.name = newName
      })
      .then((result) => {
        const component = result.getValue() as ComponentInterface
        setPluginName(component.name)
      })
      .catch(console.error)
  }

  const uninstall = async () => {
    try {
      const shouldRemove = await confirmDialog({
        text: () => i18n.t('settings:pluginsUninstallQuestion'),
        title: () => i18n.t('settings:pluginsUninstallTitle'),
        confirmButtonText: () => i18n.t('settings:pluginsUninstall'),
        confirmButtonStyle: 'danger',
      })
      if (shouldRemove) {
        await application.mutator.deleteItem(plugin)
        void application.sync.sync()
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: () => i18n.t('settings:pluginsUninstallFailed') }).catch(console.error)
    }
  }

  return (
    <div className="my-2.5 min-w-0">
      {replacement && (
        <div className="border-border bg-contrast mb-2 rounded border p-2 text-xs">
          <strong>{t('pluginsReplacementTitle')}</strong>
          <p className="my-1">
            {t(replacement.description)} {t('pluginsReplacementKeepsData')}
          </p>
          <Button small onClick={() => application.openPreferences(replacement.pane)}>
            {t(replacement.action)}
          </Button>
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <input
          ref={inputRef}
          aria-label={t('notes:nameLabel')}
          disabled={!isRenaming || !renameable}
          autoComplete="off"
          className="no-border bg-default text-text me-2 min-w-0 flex-grow rounded-sm px-0 py-1 text-sm font-bold"
          type="text"
          value={newPluginName}
          onChange={({ target: input }) => setNewPluginName((input as HTMLInputElement)?.value)}
        />

        {isRenaming && (
          <div className="flex gap-1">
            <Button small className="cursor-pointer" onClick={confirmRename}>
              {t('common:confirm')}
            </Button>
            <Button small className="cursor-pointer" onClick={cancelRename}>
              {t('common:cancel')}
            </Button>
          </div>
        )}

        {!isRenaming && (
          <div className="flex flex-row flex-wrap justify-end gap-2">
            {renameable && !isRenaming && (
              <Button small className="cursor-pointer" onClick={startRenaming}>
                {t('common:rename')}
              </Button>
            )}
            <Button small className="min-w-20" label={t('pluginsUninstall')} onClick={uninstall} />
          </div>
        )}
      </div>
    </div>
  )
}

export default PluginEntrySubInfo
