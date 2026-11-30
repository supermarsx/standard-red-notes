import { SkeletonList } from '@/Components/Skeleton/Skeleton'

const EditorLoadingPlaceholder = ({ label = 'editor' }: { label?: string }) => (
  <SkeletonList
    count={8}
    className="h-full w-full p-4"
    rowClassName="first:mb-2 first:h-5 first:w-2/5 even:w-11/12 last-of-type:w-3/6"
    label={`Loading ${label}…`}
  />
)

export default EditorLoadingPlaceholder
