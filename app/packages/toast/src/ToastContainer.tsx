import { FunctionComponent } from 'react'
import { useStore } from '@nanostores/react'
import { toastStore } from './toastStore'
import { ToastTimer } from './ToastTimer'

type Props = {
  dismissLabel?: string
}

export const ToastContainer: FunctionComponent<Props> = ({ dismissLabel = 'Dismiss notification' }) => {
  const toasts = useStore(toastStore)

  if (!toasts.length) {
    return null
  }

  return (
    <div className="z-toast fixed bottom-6 right-6 flex w-[calc(100%-3rem)] flex-col items-end md:w-auto">
      {toasts.map((toast, index) => (
        <ToastTimer toast={toast} index={index} dismissLabel={dismissLabel} key={toast.id} />
      ))}
    </div>
  )
}
