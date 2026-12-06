import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { useTranslation } from 'react-i18next'

const EditorLoadingPlaceholder = ({ redNote = false }: { redNote?: boolean }) => {
  const { t } = useTranslation('editor')
  return (
    <SkeletonList
      count={8}
      className="h-full w-full p-4"
      rowClassName="first:mb-2 first:h-5 first:w-2/5 even:w-11/12 last-of-type:w-3/6"
      label={t(redNote ? 'noteRedEditorLoading' : 'noteEditorLoading')}
    />
  )
}

export default EditorLoadingPlaceholder
