import { FunctionComponent, ReactNode, useRef } from 'react'
import { classNames } from '@standardrednotes/snjs'
import SettingsSections from './SettingsSections'
import { useIsWidePane } from './WidePaneContext'

const PreferencesPane: FunctionComponent<{ className?: string; children?: ReactNode; twoColumnLayout?: boolean }> = ({
  children,
  twoColumnLayout,
  className,
}) => {
  const pane = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const isWide = useIsWidePane()
  // Two standard 31.25rem cards plus the 1.5rem grid gap.
  const width = twoColumnLayout ? 'max-w-[64rem]' : isWide ? 'max-w-[62.5rem]' : 'max-w-125'

  return (
    <div
      ref={pane}
      className={classNames(
        'preferences-pane text-foreground flex h-full min-h-0 flex-grow flex-col overflow-y-auto md:flex-row',
        className,
      )}
    >
      <SettingsSections pane={pane} content={content} wide={!!(isWide || twoColumnLayout)} />
      <div
        className={classNames(
          'flex min-w-0 flex-grow flex-col items-center px-3 py-6 md:self-start',
          (isWide || twoColumnLayout) && 'md:px-6',
        )}
      >
        <div ref={content} className={classNames('@container/settings-pane flex w-full min-w-0 flex-col', width)}>
          {children != undefined && Array.isArray(children) ? children.filter((child) => child != undefined) : children}
        </div>
      </div>
    </div>
  )
}

export default PreferencesPane
