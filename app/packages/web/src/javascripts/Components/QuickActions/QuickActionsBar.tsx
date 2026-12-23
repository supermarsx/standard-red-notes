import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { defaultQuickActionLabel } from './quickActionLabels'
import QuickActionsConfig from './QuickActionsConfig'
import { loadQuickActions, QuickAction, saveQuickActions } from './quickActionsStorage'
import { defaultIconForAction, resolveQuickActionTarget, runQuickAction } from './runQuickAction'

type Props = {
  compact?: boolean
  application: WebApplication
}

const QuickActionsBar = ({ application, compact }: Props) => {
  const { t } = useTranslation(['notes', 'navigation', 'settings'])
  const [actions, setActions] = useState<QuickAction[]>(() => loadQuickActions())
  const [showConfig, setShowConfig] = useState(false)
  const configButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    saveQuickActions(actions)
  }, [actions])

  const toggleConfig = useCallback(() => setShowConfig((show) => !show), [])

  const handleRun = useCallback(
    (action: QuickAction) => {
      runQuickAction(application, action).catch(console.error)
    },
    [application],
  )

  return (
    <div
      className={
        compact
          ? 'explorer-actions flex min-w-0 items-center gap-1 overflow-x-auto'
          : 'border-border bg-default flex w-full items-center gap-1 overflow-x-auto border-b px-3 py-1.5'
      }
      role="toolbar"
      aria-label={t('quickActionsToolbar')}
    >
      {actions.length === 0 ? (
        <button
          className="text-passive-0 hover:bg-contrast hover:text-text flex items-center gap-1.5 rounded px-1.5 py-1 text-sm"
          onClick={toggleConfig}
          ref={configButtonRef}
          aria-label={t('quickActionsAdd')}
        >
          <Icon type="add" size="small" />
          <span>{t('quickActionsAdd')}</span>
        </button>
      ) : (
        <>
          {actions.map((action) => {
            const label =
              action.label || defaultQuickActionLabel(t, resolveQuickActionTarget(application, action), action.type)
            const icon =
              (action.icon as VectorIconNameOrEmoji) || (defaultIconForAction(action) as VectorIconNameOrEmoji)
            return (
              <StyledTooltip key={action.id} label={label} localizeLabel={false} showOnHover showOnMobile>
                <button
                  className={classNames(
                    'border-border flex flex-shrink-0 items-center gap-1.5 rounded border px-2 py-1',
                    'text-text hover:bg-contrast text-sm',
                  )}
                  onClick={() => handleRun(action)}
                  aria-label={label}
                >
                  <Icon type={icon} size="small" className="flex-shrink-0" />
                  <span className="max-w-[10rem] truncate" dir="auto">
                    {label}
                  </span>
                </button>
              </StyledTooltip>
            )
          })}
          <StyledTooltip label={t('quickActionsConfigure')} localizeLabel={false} showOnHover side="bottom">
            <button
              className="text-passive-0 hover:bg-contrast hover:text-text ms-auto flex flex-shrink-0 items-center rounded p-1"
              onClick={toggleConfig}
              ref={configButtonRef}
              aria-label={t('quickActionsConfigure')}
            >
              <Icon type="tune" size="small" />
            </button>
          </StyledTooltip>
        </>
      )}

      <Popover
        open={showConfig}
        anchorElement={configButtonRef}
        togglePopover={toggleConfig}
        align="end"
        title={t('quickActionsConfigure')}
        className="py-1"
      >
        <QuickActionsConfig application={application} actions={actions} onChange={setActions} />
      </Popover>
    </div>
  )
}

export default QuickActionsBar
