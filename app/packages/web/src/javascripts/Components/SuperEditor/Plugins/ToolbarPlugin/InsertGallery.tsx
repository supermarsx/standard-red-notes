import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import ToolbarButton from './ToolbarButton'

type Command = { name: string; icon: string; keywords: string[]; run: () => void }

export default function InsertGallery({ label, commands }: { label: string; commands: Command[] }) {
  const { t } = useTranslation('editor')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const anchor = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const visible = commands.filter((command) =>
    [command.name, ...command.keywords].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  )
  return (
    <>
      <ToolbarButton
        ref={anchor}
        name={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        active={open}
        onSelect={() => (open ? close() : setOpen(true))}
        className="h-20 min-w-20 md:h-(--super-ribbon-command-height) [&>div]:h-full"
      >
        <span className="flex h-full max-w-28 flex-col items-center justify-center gap-1 px-1">
          <Icon type={commands[0].icon} size="custom" className="text-info h-7 w-7" />
          <span className="text-center text-xs leading-tight whitespace-normal">{label}</span>
          <Icon type="chevron-down" size="small" />
        </span>
      </ToolbarButton>
      <Popover
        title={label}
        anchorElement={anchor}
        open={open}
        togglePopover={close}
        side="bottom"
        align="start"
        portal
        disableMobileFullscreenTakeover
        containerClassName="md:!w-64"
      >
        <div
          className="flex max-h-[60vh] flex-col gap-1 p-2"
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Escape') {
              close()
              anchor.current?.focus()
            }
          }}
        >
          <input
            type="search"
            autoFocus
            aria-label={t('common:search')}
            placeholder={t('common:search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="bg-default border-border rounded border px-2 py-1 text-sm"
          />
          <div className="overflow-y-auto">
            {visible.map((command) => (
              <button
                type="button"
                key={command.name}
                className="hover:bg-contrast focus-visible:bg-contrast flex w-full items-center gap-2 rounded px-2 py-2 text-start text-sm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  close()
                  command.run()
                }}
              >
                <Icon type={command.icon} size="medium" className="text-info shrink-0" />
                {command.name}
              </button>
            ))}
            {!visible.length && (
              <span role="status" className="text-passive-1 text-xs">
                {t('dataTableNoRows')}
              </span>
            )}
          </div>
        </div>
      </Popover>
    </>
  )
}
