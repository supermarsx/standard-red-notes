import { useTranslation } from 'react-i18next'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent } from 'react'
import Icon from '@/Components/Icon/Icon'
import { TagColorOptions } from './TagColors'

type Props = {
  selectedColor?: string
  onChange: (color: string | undefined) => void
  className?: string
}

const TagColorPicker: FunctionComponent<Props> = ({ selectedColor, onChange, className }) => {
  const { t } = useTranslation('notes')
  return (
    <div className={classNames('flex flex-col', className)}>
      <div className="mb-1.5 font-semibold">{t('colorLabel')}</div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          aria-label={t('noColor')}
          title={t('noColor')}
          onClick={() => onChange(undefined)}
          className={classNames(
            'border-border flex h-5 w-5 items-center justify-center rounded-full border',
            !selectedColor && 'ring-info ring-offset-default ring-2 ring-offset-1',
          )}
        >
          <Icon type="close" size="small" className="text-neutral" />
        </button>
        {TagColorOptions.map((option) => {
          const label = t('palette' + option.label)
          const isSelected = selectedColor?.toLowerCase() === option.value.toLowerCase()
          return (
            <button
              key={option.value}
              aria-label={label}
              title={label}
              onClick={() => onChange(option.value)}
              className={classNames(
                'h-5 w-5 rounded-full border border-[rgba(0,0,0,0.1)]',
                isSelected && 'ring-info ring-offset-default ring-2 ring-offset-1',
              )}
              style={{ backgroundColor: option.value }}
            />
          )
        })}
      </div>
    </div>
  )
}

export default TagColorPicker
