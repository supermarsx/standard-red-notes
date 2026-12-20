import type { ProductivityNote, ProductivityResult, ProductivityTool } from './McpProductivityTypes'

// Mirror References/references.ts without pulling web dependencies into the bridge.
const kinds = [
  'article',
  'book',
  'chapter',
  'web',
  'report',
  'thesis',
  'conference',
  'newspaper',
  'magazine',
  'dataset',
  'software',
  'preprint',
  'patent',
  'case',
  'legislation',
  'other',
]
const strings = [
  'url',
  'publisher',
  'notes',
  'containerTitle',
  'edition',
  'volume',
  'issue',
  'pages',
  'doi',
  'isbn',
  'publisherPlace',
  'editors',
  'version',
  'number',
  'authority',
  'jurisdiction',
  'publicationDate',
  'accessedDate',
]
const fields = ['kind', 'authors', 'tags', 'year', ...strings]

const builtins = new Map([
  [
    'literature-review',
    [
      'Research question',
      'Search strategy',
      'Inclusion and exclusion criteria',
      'Sources and evidence',
      'Themes and disagreements',
      'Gaps',
      'Conclusions',
      'References',
    ],
  ],
  [
    'experiment',
    [
      'Hypothesis',
      'Variables and controls',
      'Materials',
      'Procedure',
      'Observations',
      'Results',
      'Sources of error',
      'Conclusion',
      'Next steps',
    ],
  ],
  [
    'research-proposal',
    [
      'Background',
      'Research question',
      'Objectives',
      'Methods',
      'Ethics',
      'Timeline',
      'Expected outcomes',
      'References',
    ],
  ],
  [
    'paper-summary',
    ['Citation', 'Research question', 'Methods', 'Key findings', 'Limitations', 'Relevance', 'Follow-up questions'],
  ],
  ['field-notes', ['Date and location', 'Context', 'Observations', 'Interpretation', 'Open questions', 'Follow-up']],
])

export const libraryTools: ProductivityTool[] = [
  {
    name: 'research.list',
    mutating: false,
    description: 'Args {}. Return this note’s native Research reference if marked.',
  },
  {
    name: 'research.set',
    mutating: true,
    description:
      'Mark this note as a reference and patch metadata. All args optional. kind: string (' +
      kinds.join('|') +
      '), year: integer 0–9999, authors and tags: string[] (max 256 nonblank entries of up to 512 characters), each of ' +
      strings.join(', ') +
      ': nonblank string (max 16384 characters). URL must be HTTP(S) without credentials, stored only. Any field may be null to clear it.',
  },
  { name: 'research.remove', mutating: true, description: 'Args {}. Remove this note’s Research metadata.' },
  {
    name: 'templates.list',
    mutating: false,
    description: 'Args {}. Return built-in template IDs and this note if marked as a template.',
  },
  {
    name: 'templates.set',
    mutating: true,
    description: 'Args {isTemplate: boolean}. Mark an existing note as a reusable template or unmark it.',
  },
  {
    name: 'templates.apply',
    mutating: true,
    description:
      'Fill an empty note. Exactly one of {builtin: string (' +
      Array.from(builtins.keys()).join('|') +
      ')} for plain, plain-text, markdown or super, or {templateUuid: string (UUID)} for a visible template with the same editor. No inline text or remote sources.',
  },
]

type Args = Record<string, unknown>
function record(value: unknown): value is Args {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  )
}

function validate(args: Args, allowed: string[]) {
  if (!record(args)) {
    throw new Error('Invalid library arguments')
  }
  for (const key of Reflect.ownKeys(args)) {
    const descriptor = Object.getOwnPropertyDescriptor(args, key)
    if (typeof key !== 'string' || !allowed.includes(key) || !descriptor?.enumerable || !('value' in descriptor)) {
      throw new Error('Invalid library argument')
    }
  }
}

function clean(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || !value.trim() || value.includes('\0')) {
    throw new Error('Invalid reference text')
  }
  return value.trim()
}

function metadataValue(key: string, value: unknown) {
  switch (key) {
    case 'kind':
      if (typeof value !== 'string' || !kinds.includes(value)) {
        throw new Error('Invalid reference kind')
      }
      return value
    case 'year':
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 9999) {
        throw new Error('Invalid reference year')
      }
      return value
    case 'authors':
    case 'tags':
      if (!Array.isArray(value) || value.length > 256) {
        throw new Error('Invalid reference list')
      }
      return Array.from(value, (entry) => clean(entry, 512))
    case 'url': {
      const url = clean(value, 16384)
      const parsed = new URL(url)
      if (!/^https?:\/\//i.test(url) || parsed.username || parsed.password || /[\s\\]/.test(url)) {
        throw new Error('Invalid reference URL')
      }
      return url
    }
    default:
      return clean(value, 16384)
  }
}

function readReference(raw: unknown): Args | undefined {
  if (!record(raw) || raw.isReference !== true) {
    return
  }
  const result: Args = { isReference: true }
  for (const key of fields) {
    if (!Object.hasOwn(raw, key)) {
      continue
    }
    try {
      result[key] = metadataValue(key, raw[key])
    } catch {
      // Ignore malformed legacy fields on read.
    }
  }
  return result
}

function empty(note: ProductivityNote): boolean {
  if (!note.text.trim()) {
    return true
  }
  if (note.noteType !== 'super') {
    return false
  }
  try {
    const { root } = JSON.parse(note.text)
    return (
      root.type === 'root' &&
      Array.isArray(root.children) &&
      root.children.every(
        (node: Args) =>
          node.type === 'paragraph' &&
          Array.isArray(node.children) &&
          node.children.every((child) => child.type === 'text' && child.text === ''),
      )
    )
  } catch {
    return false
  }
}

function render(sections: string[], editor: string): string {
  if (editor === 'plain' || editor === 'plain-text' || editor === 'markdown') {
    return sections.map((title) => (editor === 'markdown' ? '## ' + title : title)).join('\n\n') + '\n\n'
  }
  if (editor !== 'super') {
    throw new Error('Unsupported built-in template editor')
  }
  const block = { version: 1, direction: null, format: '', indent: 0 }
  const children = sections.flatMap((text) => [
    {
      ...block,
      type: 'heading',
      tag: 'h2',
      children: [{ type: 'text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text }],
    },
    { ...block, type: 'paragraph', children: [] },
  ])
  return JSON.stringify({ root: { ...block, type: 'root', children } })
}

// The caller must resolve scopedTemplate from its own visible notes. Never spread
// relay arguments into this parameter or accept a serialized source from a client.
export function runLibraryTool(
  name: string,
  note: ProductivityNote,
  args: Args,
  scopedTemplate?: ProductivityNote,
): ProductivityResult {
  const identity = { uuid: note.uuid, title: note.title }
  switch (name) {
    case 'research.list': {
      validate(args, [])
      const metadata = readReference(note.data.reference)
      return { rows: metadata ? [{ ...identity, metadata }] : [] }
    }
    case 'research.set': {
      validate(args, fields)
      const raw = note.data.reference
      const reference: Args = record(raw) && raw.isReference === true ? { ...raw } : { isReference: true }
      for (const [key, value] of Object.entries(args)) {
        if (value === null) {
          delete reference[key]
        } else {
          reference[key] = metadataValue(key, value)
        }
      }
      return { data: { reference } }
    }
    case 'research.remove':
      validate(args, [])
      return { data: { reference: null } }
    case 'templates.list': {
      validate(args, [])
      const rows: Args[] = Array.from(builtins.keys(), (builtin) => ({ builtin }))
      if (note.data.isTemplate === true) {
        rows.push({ templateUuid: note.uuid, title: note.title, noteType: note.noteType })
      }
      return { rows }
    }
    case 'templates.set':
      validate(args, ['isTemplate'])
      if (!Object.hasOwn(args, 'isTemplate') || typeof args.isTemplate !== 'boolean') {
        throw new Error('Expected isTemplate boolean')
      }
      return { data: { isTemplate: args.isTemplate } }
    case 'templates.apply': {
      validate(args, ['builtin', 'templateUuid'])
      if (Object.keys(args).length !== 1) {
        throw new Error('Select exactly one template')
      }
      if (!empty(note)) {
        throw new Error('Template requires an empty note')
      }
      if (Object.hasOwn(args, 'builtin')) {
        const sections = typeof args.builtin === 'string' && builtins.get(args.builtin)
        if (!sections) {
          throw new Error('Unknown built-in template')
        }
        return { text: render(sections, note.noteType) }
      }
      const id = args.templateUuid
      if (
        typeof id !== 'string' ||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ||
        !scopedTemplate ||
        scopedTemplate.uuid !== id ||
        id === note.uuid ||
        scopedTemplate.data.isTemplate !== true ||
        !note.noteType ||
        scopedTemplate.noteType !== note.noteType ||
        empty(scopedTemplate)
      ) {
        throw new Error('Expected a visible nonempty template with the same editor')
      }
      return { text: scopedTemplate.text }
    }
    default:
      throw new Error('Unknown library tool')
  }
}
