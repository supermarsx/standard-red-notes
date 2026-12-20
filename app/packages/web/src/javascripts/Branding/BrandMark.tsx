import { classNames } from '@standardrednotes/utils'
import { useState } from 'react'
import { bundledBrandAsset, useDeploymentBranding } from './DeploymentBranding'
import { useDarkBranding } from './DeploymentBrandingDocument'

/** Empty alt text when the adjacent wordmark already names the deployment. */
export function BrandMark({
  size,
  className,
  decorative = false,
}: {
  size: number
  className?: string
  decorative?: boolean
}) {
  const branding = useDeploymentBranding()
  const dark = useDarkBranding()
  const custom = dark ? branding.darkLogo : branding.lightLogo
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <img
      alt={decorative ? '' : branding.name}
      className={classNames('block shrink-0 rounded-[20%] object-contain', className)}
      width={size}
      height={size}
      style={{ colorScheme: dark ? 'dark' : 'light', width: size, height: size }}
      src={custom && custom !== failedUrl ? custom : bundledBrandAsset(`brand/icon-${dark ? 'dark' : 'light'}.svg`)}
      referrerPolicy="no-referrer"
      onError={custom ? () => setFailedUrl(custom) : undefined}
    />
  )
}

export function BrandLockup({ size, className }: { size: number; className?: string }) {
  const { name } = useDeploymentBranding()
  return (
    <div className={classNames('flex min-w-0 items-center gap-2 font-semibold', className)}>
      <BrandMark size={size} decorative />
      <bdi className="truncate" title={name}>
        {name}
      </bdi>
    </div>
  )
}
