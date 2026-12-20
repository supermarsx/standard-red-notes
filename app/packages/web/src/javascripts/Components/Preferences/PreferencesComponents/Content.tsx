import { ButtonStyle, getColorsForPrimaryVariant } from '@/Components/Button/Button'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, MouseEventHandler, ReactNode } from 'react'

type Props = {
  className?: string
  children: ReactNode
}

export const Title: FunctionComponent<Props> = ({ children, className }) => (
  <h2 className={classNames('text-info m-0 mb-2 text-lg font-bold md:text-base', className)}>{children}</h2>
)

export const Subtitle: FunctionComponent<Props> = ({ children, className }) => (
  <h4 className={classNames('m-0 mb-1 text-base font-medium lg:text-sm', className)}>{children}</h4>
)

export const SubtitleLight: FunctionComponent<Props> = ({ children, className }) => (
  <h4 className={classNames('m-0 mb-1 text-base font-normal lg:text-sm', className)}>{children}</h4>
)

export const Text: FunctionComponent<Props> = ({ children, className }) => (
  <p className={classNames('text-base leading-relaxed lg:text-xs', className)}>{children}</p>
)

export const SmallText: FunctionComponent<Props> = ({ children, className }) => (
  <p className={classNames('text-sm lg:text-xs', className)}>{children}</p>
)

export const LinkButton: FunctionComponent<{
  label: string
  link: string
  className?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
}> = ({ label, link, className, onClick }) => (
  <a
    target="_blank"
    // `link` is an outbound third-party URL (a changelog download page today),
    // so deny the opened tab a window.opener handle and withhold the Referer
    // that would otherwise disclose this instance's origin. Modern browsers
    // imply noopener for target="_blank", but noreferrer is never implied and
    // the desktop app's embedded browser is not guaranteed to be modern.
    rel="noopener noreferrer"
    className={classNames(
      'border-border bg-normal-button text-text hover:bg-contrast focus:bg-contrast block w-fit rounded border border-solid px-4 py-1.5 text-base font-bold lg:text-sm',
      className,
    )}
    href={link}
    onClick={onClick}
  >
    {label}
  </a>
)

type PillProps = Props & {
  style: ButtonStyle
}

export const Pill: FunctionComponent<PillProps> = ({ children, className, style }) => {
  const colorClass = getColorsForPrimaryVariant(style)
  return (
    <div className={classNames('ml-2 rounded px-2 py-1 text-[0.625rem] font-bold', className, colorClass)}>
      {children}
    </div>
  )
}
