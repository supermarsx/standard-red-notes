import { Dispatch, FunctionComponent, Ref, SetStateAction, forwardRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import DecoratedInput from './DecoratedInput'
import IconButton from '@/Components/Button/IconButton'
import { DecoratedInputProps } from './DecoratedInputProps'

const Toggle: FunctionComponent<{
  isToggled: boolean
  setIsToggled: Dispatch<SetStateAction<boolean>>
}> = ({ isToggled, setIsToggled }) => {
  const { t } = useTranslation('dialogs')
  const title = isToggled
    ? t('hidePassword', { defaultValue: 'Hide password' })
    : t('showPassword', { defaultValue: 'Show password' })

  return (
    <IconButton
      className="text-neutral hover:bg-passive-4 h-5 w-5 justify-center rounded-full p-0"
      icon={isToggled ? 'eye-off' : 'eye'}
      iconClassName="w-3.5 h-3.5"
      title={title}
      onClick={() => setIsToggled((isToggled) => !isToggled)}
      focusable={true}
    />
  )
}

/**
 * Password input that has a toggle to show/hide password and can be decorated on the left and right side
 */
const DecoratedPasswordInput = forwardRef((props: DecoratedInputProps, ref: Ref<HTMLInputElement>) => {
  const [isToggled, setIsToggled] = useState(false)

  const rightSideDecorations = props.right ? [...props.right] : []

  return (
    <DecoratedInput
      {...props}
      ref={ref}
      type={isToggled ? 'text' : 'password'}
      autocomplete={false}
      spellcheck={false}
      right={[...rightSideDecorations, <Toggle isToggled={isToggled} setIsToggled={setIsToggled} />]}
    />
  )
})

export default DecoratedPasswordInput
