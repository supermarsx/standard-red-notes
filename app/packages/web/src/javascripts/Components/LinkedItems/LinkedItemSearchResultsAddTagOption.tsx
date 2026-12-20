import { classNames } from '@standardrednotes/utils'
import { ComponentPropsWithoutRef, ForwardedRef, forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'

type Props = {
  searchQuery: string
  onClickCallback?: (searchQuery: string) => void
  isFocused?: boolean
} & ComponentPropsWithoutRef<'button'>

export const LinkedItemSearchResultsAddTagOption = forwardRef(
  ({ searchQuery, onClickCallback, isFocused, ...props }: Props, ref: ForwardedRef<HTMLButtonElement>) => {
    const { t } = useTranslation('notes')
    return (
      <button
        className={classNames(
          'group hover:bg-contrast hover:text-foreground flex w-full items-center gap-2 overflow-hidden px-3 py-2',
          'focus:bg-info-backdrop [&[data-active-item]]:bg-info-backdrop',
        )}
        onClick={() => {
          if (onClickCallback) {
            onClickCallback(searchQuery)
          }
        }}
        ref={ref}
        {...props}
      >
        <span className="flex-shrink-0 align-middle text-sm lg:text-xs">{t('linkedItemsCreateTopic')}</span>
        <span
          className={classNames(
            'inline-flex min-w-0 items-center gap-1 rounded py-1 ps-1 pe-2 align-middle text-xs',
            'group-hover:bg-info group-hover:text-info-contrast',
            isFocused ? 'bg-info text-info-contrast' : 'bg-contrast text-text',
          )}
        >
          <Icon
            type="hashtag"
            className={classNames(
              'group-hover:text-info-contrast flex-shrink-0',
              isFocused ? 'text-info-contrast' : 'text-info',
            )}
            size="small"
          />
          <span className="min-w-0 overflow-hidden text-ellipsis" dir="auto">
            {searchQuery}
          </span>
        </span>
      </button>
    )
  },
)
