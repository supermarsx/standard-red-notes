import { predicateFromJson, PredicateJsonForm } from '@standardrednotes/snjs'

/**
 * A copy-paste-able example predicate that a user can insert into the custom
 * JSON predicate field with a single click. Every preset here is verified to
 * parse with the real `predicateFromJson` parser (see PredicateGuidance.spec.ts).
 */
export type PredicatePreset = {
  labelKey: string
  descriptionKey: string
  topic?: string
  predicate: PredicateJsonForm
}

/**
 * Build the list of preset predicates. A factory is used so callers that need a
 * tag-specific example can pass the tag title the user is interested in.
 */
export const getPredicatePresets = (exampleTagTitle = 'todo'): PredicatePreset[] => [
  {
    labelKey: 'smartViewNoTopics',
    descriptionKey: 'navigation:untagged',
    predicate: {
      keypath: 'tags',
      operator: 'includes',
      value: {
        keypath: 'title',
        operator: '=',
        value: '',
      },
    },
  },
  {
    labelKey: 'smartViewPinned',
    descriptionKey: 'smartViewHintPinned',
    predicate: {
      keypath: 'pinned',
      operator: '=',
      value: true,
    },
  },
  {
    labelKey: 'smartViewStarred',
    descriptionKey: 'smartViewHintStarred',
    predicate: {
      keypath: 'starred',
      operator: '=',
      value: true,
    },
  },
  {
    labelKey: 'smartViewEditedWeek',
    descriptionKey: 'smartViewHintModified',
    predicate: {
      keypath: 'userModifiedDate',
      operator: '>',
      value: '7.days.ago',
    },
  },
  {
    labelKey: 'smartViewWithTopic',
    descriptionKey: 'smartViewWithTopicHint',
    topic: exampleTagTitle,
    predicate: {
      keypath: 'tags',
      operator: 'includes',
      value: {
        keypath: 'title',
        operator: '=',
        value: exampleTagTitle,
      },
    },
  },
  {
    labelKey: 'smartViewOutsideTrash',
    descriptionKey: 'smartViewOutsideTrashHint',
    topic: exampleTagTitle,
    predicate: {
      operator: 'and',
      value: [
        {
          keypath: 'trashed',
          operator: '=',
          value: false,
        },
        {
          keypath: 'text',
          operator: 'includes',
          value: exampleTagTitle,
        },
      ],
    },
  },
  {
    labelKey: 'smartViewLong',
    descriptionKey: 'smartViewHintTextLength',
    predicate: {
      keypath: 'text.length',
      operator: '>',
      value: 1000,
    },
  },
  {
    labelKey: 'smartViewProtected',
    descriptionKey: 'smartViewHintProtected',
    predicate: {
      keypath: 'protected',
      operator: '=',
      value: true,
    },
  },
  {
    labelKey: 'smartViewArchived',
    descriptionKey: 'smartViewHintArchived',
    predicate: {
      keypath: 'archived',
      operator: '=',
      value: true,
    },
  },
  {
    labelKey: 'smartViewEditedToday',
    descriptionKey: 'smartViewHintModified',
    predicate: {
      keypath: 'userModifiedDate',
      operator: '>',
      value: '1.days.ago',
    },
  },
]

export const presetToJsonString = (preset: PredicatePreset): string => JSON.stringify(preset.predicate, null, 2)

export type PredicateValidationResult = {
  isValid: boolean
  /** A user-facing explanation of why the predicate is invalid, when applicable. */
  errorKey?:
    | 'smartViewErrorEmpty'
    | 'smartViewErrorJson'
    | 'smartViewErrorArray'
    | 'smartViewErrorObject'
    | 'smartViewErrorOperator'
    | 'smartViewErrorParse'
}

/**
 * Validate a raw JSON string the user typed into the custom predicate field.
 * Reuses the real `predicateFromJson` parser so that what passes here is exactly
 * what the smart view will later accept. Returns a friendly error message that
 * can be shown inline.
 */
export const validatePredicateJsonString = (rawJson: string | undefined): PredicateValidationResult => {
  if (!rawJson || rawJson.trim().length === 0) {
    return { isValid: false, errorKey: 'smartViewErrorEmpty' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return {
      isValid: false,
      errorKey: 'smartViewErrorJson',
    }
  }

  if (Array.isArray(parsed)) {
    return {
      isValid: false,
      errorKey: 'smartViewErrorArray',
    }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return {
      isValid: false,
      errorKey: 'smartViewErrorObject',
    }
  }

  if (!('operator' in parsed)) {
    return {
      isValid: false,
      errorKey: 'smartViewErrorOperator',
    }
  }

  try {
    const predicate = predicateFromJson(parsed as PredicateJsonForm)
    if (!predicate) {
      return { isValid: false, errorKey: 'smartViewErrorParse' }
    }
    return { isValid: true }
  } catch {
    return { isValid: false, errorKey: 'smartViewErrorParse' }
  }
}
