import { PredicateJsonForm, PredicateOperator } from '@standardrednotes/snjs'
import { PredicateKeypath, predicateFieldLabelKeys, PredicateKeypathTypes } from './PredicateKeypaths'

/**
 * Pure, side-effect-free helpers that translate the low-level predicate model
 * (keypaths + raw operator symbols like "=", ">", "includes") into a friendly,
 * plain-language vocabulary for the guided Smart View builder.
 *
 * Nothing in this module renders UI or touches the application — it only maps
 * data, so it can be unit tested in isolation and keeps the React components
 * thin. The output always serializes back to the same PredicateJsonForm the
 * model already understands, so backward compatibility is preserved.
 */

export type PredicateFieldType = (typeof PredicateKeypathTypes)[PredicateKeypath]

/* -------------------------------------------------------------------------- */
/* Field picker: human labels, descriptions, and category grouping            */
/* -------------------------------------------------------------------------- */

export type FieldOption = {
  keypath: PredicateKeypath
  labelKey: string
  descriptionKey: string
}

export type FieldGroup = {
  labelKey: string
  fields: FieldOption[]
}

/** Short, plain-language explanation of what each field means. */
const fieldDescriptionKeys: { [k in PredicateKeypath]: string } = {
  title: 'smartViewHintTitle',
  text: 'smartViewHintText',
  pinned: 'smartViewHintPinned',
  starred: 'smartViewHintStarred',
  archived: 'smartViewHintArchived',
  protected: 'smartViewHintProtected',
  trashed: 'smartViewHintTrashed',
  locked: 'smartViewHintLocked',
  created_at: 'smartViewHintCreated',
  userModifiedDate: 'smartViewHintModified',
  serverUpdatedAt: 'smartViewHintSynced',
  noteType: 'smartViewHintType',
  editorIdentifier: 'smartViewHintEditor',
  'title.length': 'smartViewHintTitleLength',
  'text.length': 'smartViewHintTextLength',
  conflict_of: 'smartViewHintConflict',
  hidePreview: 'smartViewHintPreview',
  spellcheck: 'smartViewHintSpell',
}

/** Ordered category groups shown as <optgroup>s in the field picker. */
const FIELD_GROUPS: { labelKey: string; keypaths: PredicateKeypath[] }[] = [
  { labelKey: 'smartViewContent', keypaths: ['title', 'text'] },
  { labelKey: 'search:statusLabel', keypaths: ['pinned', 'starred', 'archived', 'protected', 'trashed', 'locked'] },
  { labelKey: 'smartViewDates', keypaths: ['created_at', 'userModifiedDate', 'serverUpdatedAt'] },
  { labelKey: 'researchLibraryType', keypaths: ['noteType', 'editorIdentifier'] },
  {
    labelKey: 'smartViewAdvanced',
    keypaths: ['title.length', 'text.length', 'conflict_of', 'hidePreview', 'spellcheck'],
  },
]

export const getFieldGroups = (): FieldGroup[] =>
  FIELD_GROUPS.map((group) => ({
    labelKey: group.labelKey,
    fields: group.keypaths.map((keypath) => ({
      keypath,
      labelKey: predicateFieldLabelKeys[keypath],
      descriptionKey: fieldDescriptionKeys[keypath],
    })),
  }))

export const getFieldDescriptionKey = (keypath: PredicateKeypath): string => fieldDescriptionKeys[keypath] ?? ''

/* -------------------------------------------------------------------------- */
/* Boolean fields rendered as a plain statement + Yes/No control              */
/* -------------------------------------------------------------------------- */

/** Normalizes a stored predicate value (boolean or "true"/"false") to a boolean. */
export const booleanValueIsTrue = (value: unknown): boolean => value === true || value === 'true'

/* -------------------------------------------------------------------------- */
/* Friendly operators, mapped per field type                                  */
/* -------------------------------------------------------------------------- */

export type FriendlyOperator = {
  operator: PredicateOperator
  labelKey: string
}

/**
 * Maps the raw operator symbols to human phrases appropriate for the field
 * type. Raw symbols ("=", ">", "includes") are never surfaced in the guided
 * path. Booleans and dates use dedicated controls, so they are handled
 * separately.
 */
export const friendlyOperatorsForType = (type: PredicateFieldType): FriendlyOperator[] => {
  switch (type) {
    case 'string':
      return [
        { operator: 'includes', labelKey: 'smartViewContains' },
        { operator: '=', labelKey: 'smartViewExact' },
        { operator: 'startsWith', labelKey: 'smartViewStarts' },
        { operator: '!=', labelKey: 'smartViewIsNot' },
        { operator: 'matches', labelKey: 'smartViewRegex' },
      ]
    case 'number':
      return [
        { operator: '>', labelKey: 'smartViewMore' },
        { operator: '<', labelKey: 'smartViewLess' },
        { operator: '=', labelKey: 'smartViewEquals' },
      ]
    case 'noteType':
    case 'editorIdentifier':
      return [
        { operator: '=', labelKey: 'smartViewIs' },
        { operator: '!=', labelKey: 'smartViewIsNot' },
      ]
    case 'date':
      return [
        { operator: '>', labelKey: 'smartViewAfter' },
        { operator: '<', labelKey: 'smartViewBefore' },
      ]
    case 'boolean':
      return [{ operator: '=', labelKey: 'smartViewIs' }]
  }
}

export const defaultOperatorForType = (type: PredicateFieldType): PredicateOperator =>
  friendlyOperatorsForType(type)[0].operator

/* -------------------------------------------------------------------------- */
/* Friendly relative-date helper                                              */
/* -------------------------------------------------------------------------- */

/**
 * Relative-date presets. Each `value` is a date DSL string in exactly the form
 * the model's predicate date parser accepts ("N.days.ago", "N.years.ago" —
 * verified against Predicate.spec.ts / dateFromDSLDateString). Combined with
 * the ">" operator these read as "the field is after N ago", i.e. "in the last
 * N".
 */
export type RelativeDateOption = {
  id: string
  labelKey: string
  days?: number
  value: string
}

export const RelativeDateOptions: RelativeDateOption[] = [
  { id: 'today', labelKey: 'smartViewToday', value: '1.days.ago' },
  { id: 'last7', labelKey: 'smartViewDays', days: 7, value: '7.days.ago' },
  { id: 'last30', labelKey: 'smartViewDays', days: 30, value: '30.days.ago' },
  { id: 'last90', labelKey: 'smartViewDays', days: 90, value: '90.days.ago' },
  { id: 'thisYear', labelKey: 'smartViewYear', value: '1.years.ago' },
]

export const DEFAULT_RELATIVE_DATE_VALUE = '7.days.ago'

/** True when a value is a relative "N.unit.ago" DSL string. */
export const isRelativeDateValue = (value: unknown): boolean => typeof value === 'string' && value.includes('.ago')

export type DateMode = 'inLast' | 'after' | 'before'

/**
 * Derives which of the three date UI modes a stored predicate represents, so
 * the builder can show the right control without keeping extra state:
 *  - "<"                       -> before an exact date
 *  - ">" with a relative value -> in the last N (relative)
 *  - ">" with an exact value   -> after an exact date
 */
export const dateModeFromPredicate = (operator: PredicateOperator, value: unknown): DateMode => {
  if (operator === '<') {
    return 'before'
  }
  if (isRelativeDateValue(value)) {
    return 'inLast'
  }
  return 'after'
}

/** YYYY-MM-DD string suitable for an <input type="date"> value. */
export const toDateInputValue = (date = new Date()): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** The predicate {operator, value} pair a given date mode should produce. */
export const predicatePartsForDateMode = (mode: DateMode): { operator: PredicateOperator; value: string } => {
  switch (mode) {
    case 'inLast':
      return { operator: '>', value: DEFAULT_RELATIVE_DATE_VALUE }
    case 'after':
      return { operator: '>', value: toDateInputValue() }
    case 'before':
      return { operator: '<', value: toDateInputValue() }
  }
}

/* -------------------------------------------------------------------------- */
/* Builder compatibility for quick-start templates                            */
/* -------------------------------------------------------------------------- */

const isSupportedKeypath = (keypath: unknown): keypath is PredicateKeypath =>
  typeof keypath === 'string' && keypath in PredicateKeypathTypes

/**
 * Whether a predicate can be represented by the guided builder's simple rows.
 * Compound "and"/"or" predicates are compatible when every leaf is compatible.
 * A leaf is compatible when its keypath is one of the supported simple fields
 * and its value is a scalar (nested predicate objects — e.g. `tags includes
 * {...}` — are not editable as a simple row and are excluded).
 */
export const isBuilderCompatiblePredicate = (json: PredicateJsonForm): boolean => {
  if (json.operator === 'and' || json.operator === 'or') {
    return (
      Array.isArray(json.value) &&
      json.value.length > 0 &&
      json.value.every((child) => isBuilderCompatiblePredicate(child as PredicateJsonForm))
    )
  }

  return isSupportedKeypath(json.keypath) && json.value !== null && typeof json.value !== 'object'
}
