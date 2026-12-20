import type { BlockTypeKey } from '@standardrednotes/models'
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

export function localizedBlockLabel(key: BlockTypeKey, fallback: string, t: TFunction): string {
  if (key === 'callout') {
    return t('blockCallout', { defaultValue: fallback })
  }
  if (/^h[1-6]$/.test(key)) {
    return t('contextHeadingNumber', { level: Number(key.slice(1)), defaultValue: fallback })
  }
  const labelKey = galleryText[key]?.[0]
  return labelKey ? t(labelKey, { defaultValue: fallback }) : fallback
}

export function localizeGalleryBlock(descriptor: GalleryBlockDescriptor, t: TFunction): GalleryBlockDescriptor {
  const keys = galleryText[descriptor.key]
  const label = localizedBlockLabel(descriptor.key, descriptor.label, t)
  const sample = keys?.[1]
    ? t(keys[1], { defaultValue: descriptor.sample })
    : descriptor.key === 'code'
      ? descriptor.sample
      : label
  return { ...descriptor, label, sample }
}
