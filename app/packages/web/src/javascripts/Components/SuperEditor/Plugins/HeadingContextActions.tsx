import { $isHeadingNode, type HeadingNode, type HeadingTagType } from '@lexical/rich-text'
import { $createParagraphNode, $isElementNode, type LexicalNode } from 'lexical'
import { useTranslation } from 'react-i18next'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
import { $isFootnotesNode } from '../Lexical/Nodes/FootnotesNode'
import { $duplicateContextBlocks } from '../Lexical/Utils/ListContextActions'

const levels: HeadingTagType[] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']

/** A nested heading owns siblings within its own container, including subordinate headings. */
function $sectionBlocks(heading: HeadingNode): LexicalNode[] {
  const blocks: LexicalNode[] = [heading]
  const level = heading.getTag()
  for (let block = heading.getNextSibling(); block; block = block.getNextSibling()) {
    // The footnotes block is maintained once for the entire document.
    if ($isFootnotesNode(block) || ($isHeadingNode(block) && block.getTag() <= level)) {
      break
    }
    blocks.push(block)
  }
  return blocks
}

function $selectSection(heading: HeadingNode): void {
  const blocks = $sectionBlocks(heading)
  const last = blocks[blocks.length - 1]
  const range = heading.select(0, 0)
  if ($isElementNode(last)) {
    range.focus.set(last.getKey(), last.getChildrenSize(), 'element')
  } else {
    range.focus.set(last.getParentOrThrow().getKey(), last.getIndexWithinParent() + 1, 'element')
  }
}

function $duplicateSection(heading: HeadingNode): void {
  const copies = $duplicateContextBlocks($sectionBlocks(heading))
  copies[0].selectStart()
}

export default function HeadingContextActions({
  headingTag,
  run,
}: {
  headingTag: HeadingTagType
  run: (apply: (heading: HeadingNode) => void) => void
}) {
  const { t } = useTranslation('editor')
  return (
    <>
      <MenuSubmenu icon="rich-text" label={t('contextHeadingLevel', { defaultValue: 'Heading level' })}>
        {levels.map((tag) => (
          <MenuItem
            key={tag}
            aria-current={tag === headingTag}
            icon={tag === headingTag ? 'check' : 'text'}
            onClick={() => run((heading) => heading.setTag(tag))}
          >
            {t('contextHeadingNumber', { defaultValue: 'Heading {{level, number}}', level: Number(tag.slice(1)) })}
          </MenuItem>
        ))}
      </MenuSubmenu>
      <MenuItem icon="select-all" onClick={() => run($selectSection)}>
        {t('contextSelectSection', { defaultValue: 'Select section' })}
      </MenuItem>
      <MenuItem icon="copy" onClick={() => run($duplicateSection)}>
        {t('contextDuplicateSection', { defaultValue: 'Duplicate section' })}
      </MenuItem>
      <MenuItem
        icon="arrow-up"
        onClick={() => run((heading) => heading.insertBefore($createParagraphNode()).selectStart())}
      >
        {t('contextParagraphBeforeHeading', { defaultValue: 'Insert paragraph above heading' })}
      </MenuItem>
      <MenuItem
        icon="arrow-down"
        onClick={() =>
          run((heading) => {
            const blocks = $sectionBlocks(heading)
            blocks[blocks.length - 1].insertAfter($createParagraphNode()).selectStart()
          })
        }
      >
        {t('contextParagraphAfterSection', { defaultValue: 'Insert paragraph below section' })}
      </MenuItem>
    </>
  )
}
