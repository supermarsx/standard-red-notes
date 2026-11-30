import { useSkeletonLoaders } from '../Skeleton/LoadingAppearance'

type Props = {
  className?: string
  label?: string
  /**
   * When true, the ring is drawn in `border-info-contrast` (for colored/filled
   * buttons) while still guaranteeing the visible spin gap: `border-r-transparent`
   * is emitted LAST so it wins source order over the contrast color. Replaces the
   * old pattern of callers appending a full `border-info-contrast` class, which
   * could fill the gap and make the ring look solid/static.
   */
  contrast?: boolean
}

const LoadingIndicator = ({ className = '', contrast = false, label }: Props) => {
  const skeleton = useSkeletonLoaders()
  const hasSize = /(?:^|\s)[wh]-/.test(className)
  const sizeClass = hasSize ? '' : 'h-4 w-4'
  const appearance = skeleton
    ? `animate-pulse rounded ${contrast ? 'bg-info-contrast opacity-50' : 'bg-passive-3'}`
    : `animate-spin rounded-full border border-solid ${contrast ? 'border-info-contrast' : 'border-info'} border-r-transparent`
  return (
    <span
      className={`inline-block shrink-0 ${sizeClass} ${className} ${appearance}`.trim()}
      role={label ? 'status' : undefined}
      aria-hidden={!label || undefined}
    >
      {label && <span className="sr-only">{label}</span>}
    </span>
  )
}

export default LoadingIndicator
