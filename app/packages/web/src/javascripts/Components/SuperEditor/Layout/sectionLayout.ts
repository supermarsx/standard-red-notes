import { DEFAULT_NOTE_LAYOUT, normalizeNoteLayout, type NoteLayout } from './layoutSettings'

/** Physical settings for the section beginning after a section-break node. */
export type SectionLayout = Pick<
  NoteLayout,
  | 'pageSizeId'
  | 'customPageWidthMm'
  | 'customPageHeightMm'
  | 'orientation'
  | 'marginId'
  | 'customMargin'
  | 'columns'
  | 'columnSizing'
  | 'pageNumbering'
  | 'header'
  | 'footer'
>

export function normalizeSectionLayout(value: unknown): SectionLayout | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }

  const layout = normalizeNoteLayout(value)
  return {
    ...sectionGeometryForPrint(layout),
    pageNumbering: layout.pageNumbering,
    header: layout.header,
    footer: layout.footer,
  }
}

export function sectionLayoutForFields(section: SectionLayout): NoteLayout {
  return { ...DEFAULT_NOTE_LAYOUT, ...section }
}

/** Project only print geometry into the sanitized DOM. Running bands belong to the DOCX export. */
export function sectionGeometryForPrint(section: SectionLayout) {
  const {
    pageSizeId,
    customPageWidthMm,
    customPageHeightMm,
    orientation,
    marginId,
    customMargin,
    columns,
    columnSizing,
  } = section

  return {
    pageSizeId,
    customPageWidthMm,
    customPageHeightMm,
    orientation,
    marginId,
    customMargin,
    columns,
    columnSizing,
  }
}
