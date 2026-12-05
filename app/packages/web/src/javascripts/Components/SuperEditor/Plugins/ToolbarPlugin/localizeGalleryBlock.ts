import type { BlockTypeKey } from '@standardnotes/models'
import type { TFunction } from 'i18next'
import type { GalleryBlockDescriptor } from './typographyGallery'

const galleryText: Partial<Record<BlockTypeKey, [string, string?]>> = {
  paragraph: ['normal', 'styleEditorBodySample'],
  normalSpaced: ['styleEditorSpaced', 'styleEditorSpacedSample'],
  title: ['notes:title'],
  accented: ['styleEditorAccented', 'styleEditorAccentSample'],
  strong: ['styleEditorStrong', 'styleEditorStrongSample'],
  emphasis: ['styleEditorEmphasis', 'styleEditorEmphasisSample'],
  quote: ['quote', 'styleEditorQuoteSample'],
  code: ['search:noteTypeCode'],
  bulletList: ['bulleted', 'styleEditorBulletSample'],
  numberedList: ['numbered', 'styleEditorNumberSample'],
  checkList: ['ribbonGroup_checklist', 'checklistItem'],
}

export function localizeGalleryBlock(descriptor: GalleryBlockDescriptor, t: TFunction): GalleryBlockDescriptor {
  const keys = galleryText[descriptor.key]
  if (!keys && !/^h[1-6]$/.test(descriptor.key)) {
    return descriptor
  }
  const label = keys
    ? t(keys[0], { defaultValue: descriptor.label })
    : t('contextHeadingNumber', { level: descriptor.key.slice(1), defaultValue: descriptor.label })
  const sample = keys?.[1]
    ? t(keys[1], { defaultValue: descriptor.sample })
    : descriptor.key === 'code'
      ? descriptor.sample
      : label
  return { ...descriptor, label, sample }
}
