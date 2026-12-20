import { DialogWithClose } from '@/Utils/CloseOpenModalsAndPopovers'
import { Dialog, DialogStoreProps, useDialogStore } from '@ariakit/react'
import { classNames } from '@standardrednotes/snjs'
import { ReactNode, useCallback } from 'react'

const AlertDialog = ({
  children,
  closeDialog,
  className,
  'aria-labelledby': labelledBy,
  'aria-describedby': describedBy,
  ...props
}: {
  children: ReactNode
  closeDialog: () => void
  className?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
} & Partial<DialogStoreProps>) => {
  const dialog = useDialogStore({
    open: true,
    ...props,
  })

  const addCloseMethod = useCallback(
    (element: HTMLDivElement | null) => {
      if (element) {
        ;(element as DialogWithClose).close = closeDialog
      }
    },
    [closeDialog],
  )

  return (
    <Dialog
      store={dialog}
      role="alertdialog"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="z-modal pointer-events-auto fixed top-0 left-0 flex h-full w-full items-center justify-center"
      modal={false}
      portal={true}
      preventBodyScroll={true}
      ref={addCloseMethod}
    >
      <div
        className="bg-passive-5 absolute z-0 h-full w-full opacity-25 md:opacity-75"
        role="presentation"
        onClick={closeDialog}
      />
      <div
        className={classNames(
          'z-[1] w-[95vw] rounded border border-(--popover-border-color) bg-(--popover-background-color) px-6 py-5 shadow-xl [backdrop-filter:var(--popover-backdrop-filter)] md:w-auto',
          !className?.includes('max-w-') && 'max-w-[600px]',
          className,
        )}
      >
        {children}
      </div>
    </Dialog>
  )
}

export default AlertDialog
