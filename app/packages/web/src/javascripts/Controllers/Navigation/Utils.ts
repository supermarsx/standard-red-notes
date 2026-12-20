import i18n from '@/Internationalization/i18n'
import { ItemManagerInterface, SNTag } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'

export const rootTags = (items: ItemManagerInterface): SNTag[] => {
  const hasNoParent = (tag: SNTag) => !items.getTagParent(tag)

  const allTags = items.getDisplayableTags()
  const rootTags = allTags.filter(hasNoParent)

  return rootTags
}

export const tagSiblings = (items: ItemManagerInterface, tag: SNTag): SNTag[] => {
  const withoutCurrentTag = (tags: SNTag[]) => tags.filter((other) => other.uuid !== tag.uuid)

  const isTemplateTag = items.isTemplateItem(tag)
  const parentTag = !isTemplateTag && items.getTagParent(tag)

  if (parentTag) {
    const siblingsAndTag = items.getTagChildren(parentTag)
    return withoutCurrentTag(siblingsAndTag)
  }

  return withoutCurrentTag(rootTags(items))
}

export const isValidFutureSiblings = (futureSiblings: SNTag[], tag: SNTag): boolean => {
  const siblingWithSameName = futureSiblings.find((otherTag) => otherTag.title === tag.title)

  if (siblingWithSameName) {
    const name = escapeHtmlString(tag.title)
    alertDialog({ text: () => i18n.t('navigation:topicNameExistsAtDestination', { name }) }).catch(console.error)
    return false
  }
  return true
}
