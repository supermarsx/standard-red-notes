export type PredicateKeypath =
  | 'title'
  | 'title.length'
  | 'text'
  | 'text.length'
  | 'noteType'
  | 'editorIdentifier'
  | 'userModifiedDate'
  | 'serverUpdatedAt'
  | 'created_at'
  | 'conflict_of'
  | 'protected'
  | 'trashed'
  | 'pinned'
  | 'archived'
  | 'locked'
  | 'starred'
  | 'hidePreview'
  | 'spellcheck'

export const predicateFieldLabelKeys: { [k in PredicateKeypath]: string } = {
  title: 'title',
  'title.length': 'smartViewTitleLength',
  text: 'editor:dataTableText',
  'text.length': 'smartViewTextLength',
  noteType: 'noteType',
  editorIdentifier: 'smartViewEditorId',
  userModifiedDate: 'dateModified',
  serverUpdatedAt: 'smartViewLastSync',
  created_at: 'creationDate',
  conflict_of: 'smartViewConflictOf',
  protected: 'protected',
  trashed: 'trashed',
  pinned: 'search:flagPinned',
  archived: 'archived',
  locked: 'settings:achievementFilterLocked',
  starred: 'starred',
  hidePreview: 'smartViewHidePreview',
  spellcheck: 'smartViewSpellcheck',
} as const

export const PredicateKeypathTypes: {
  [k in PredicateKeypath]: 'string' | 'noteType' | 'editorIdentifier' | 'number' | 'boolean' | 'date'
} = {
  title: 'string',
  'title.length': 'number',
  text: 'string',
  'text.length': 'number',
  noteType: 'noteType',
  editorIdentifier: 'editorIdentifier',
  userModifiedDate: 'date',
  serverUpdatedAt: 'date',
  created_at: 'date',
  conflict_of: 'string',
  protected: 'boolean',
  trashed: 'boolean',
  pinned: 'boolean',
  archived: 'boolean',
  locked: 'boolean',
  starred: 'boolean',
  hidePreview: 'boolean',
  spellcheck: 'boolean',
} as const
