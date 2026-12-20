import { libraryTools, runLibraryTool as run } from './McpLibraryTools'
import type { ProductivityNote } from './McpProductivityTypes'

const note: ProductivityNote = {
  uuid: '0627c557-2e93-45f1-b5dd-41ac9b72bd45',
  title: 'Source',
  noteType: 'plain-text',
  text: '',
  data: { pinned: true },
}
const source = { ...note, uuid: '21823a0c-31e7-4e31-bf63-f4e17446d7ee', text: 'Outline', data: { isTemplate: true } }
const selection = { templateUuid: source.uuid }

describe('MCP library tools', () => {
  it('marks only reads as nonmutating', () => {
    expect(libraryTools.filter((t) => !t.mutating).map((t) => t.name)).toEqual(['research.list', 'templates.list'])
    expect(libraryTools).toHaveLength(6)
  })
  it('creates, lists, patches and clears reference metadata independently of the note body', () => {
    expect(run('research.list', note, {})).toEqual({ rows: [] })
    const fields = {
      kind: 'article',
      year: 2026,
      authors: ['A'],
      tags: ['Study'],
      doi: '10.1/test',
      url: 'https://example.org',
      containerTitle: 'Journal',
    }
    const metadata = { isReference: true, ...fields }
    const result = run('research.set', source, { ...fields, authors: [' A '] })
    expect(result).toEqual({ data: { reference: metadata } })
    const marked = { ...note, data: { ...note.data, ...result.data } }
    expect(run('research.list', marked, {})).toEqual({ rows: [{ uuid: note.uuid, title: note.title, metadata }] })
    expect(run('research.set', marked, { year: null, notes: 'New' })).toStrictEqual({
      data: {
        reference: {
          isReference: true,
          kind: 'article',
          authors: ['A'],
          tags: ['Study'],
          doi: fields.doi,
          url: fields.url,
          containerTitle: 'Journal',
          notes: 'New',
        },
      },
    })
    expect(marked.data).toEqual({ pinned: true, reference: metadata })
    expect(run('research.remove', marked, {})).toEqual({ data: { reference: null } })
    expect(run('research.list', { ...note, data: { reference: null } }, {})).toEqual({ rows: [] })
  })
  it('rejects invalid metadata and unexpected keys', () => {
    for (const args of [
      { year: 1.2 },
      { year: '2000' },
      { year: 10000 },
      { kind: 'bad' },
      { tags: [1] },
      { authors: [' '] },
      { url: 'javascript:alert(1)' },
      { url: 'https://user@example.com' },
      { notes: {} },
      { isReference: false },
      JSON.parse('{"__proto__":{}}'),
      Object.create({ kind: 'article' }),
      null,
      [],
    ]) {
      expect(() => run('research.set', note, args)).toThrow()
    }
    for (const name of ['research.remove', 'templates.list', 'research.list', 'bad'])
      expect(() => run(name, note, { extra: true })).toThrow()
  })
  it('marks and lists a template without exposing its body', () => {
    expect(run('templates.set', note, { isTemplate: true })).toEqual({ data: { isTemplate: true } })
    expect(run('templates.list', source, {}).rows).toContainEqual({
      ...selection,
      title: source.title,
      noteType: source.noteType,
    })
    expect(run('templates.set', source, { isTemplate: false })).toEqual({ data: { isTemplate: false } })
    expect(() => run('templates.set', note, { isTemplate: 'true' })).toThrow()
  })
  it('renders every advertised built-in for text and Super notes', () => {
    const rows = run('templates.list', note, {}).rows!
    expect(rows).toEqual(expect.arrayContaining([{ builtin: 'literature-review' }, { builtin: 'experiment' }]))
    const text = JSON.stringify({ root: { type: 'root', children: [{ type: 'paragraph', children: [] }] } })
    for (const args of rows) {
      const plain = run('templates.apply', note, args).text!
      expect(plain.length).toBeGreaterThan(20)
      expect(run('templates.apply', { ...note, noteType: 'markdown' }, args).text).toMatch(/^## /)
      const doc = JSON.parse(run('templates.apply', { ...note, noteType: 'super', text }, args).text!)
      expect(doc.root.children[0].children[0].text).toEqual(plain.split('\n')[0])
    }
  })
  it('never overwrites existing content or puts plain text into a structured editor', () => {
    for (const target of [
      source,
      { ...note, noteType: 'spreadsheet' },
      { ...note, noteType: 'super', text: '{' },
      { ...note, noteType: 'super', text: JSON.stringify({ root: { type: 'root', children: [{ type: 'image' }] } }) },
    ]) {
      expect(() => run('templates.apply', target, { builtin: 'experiment' })).toThrow()
    }
  })
  it('copies only a scoped same-editor template, without propagating its marker', () => {
    expect(run('templates.apply', note, selection, source)).toEqual({ text: source.text })
    for (const candidate of [
      undefined,
      { ...source, data: {} },
      { ...source, noteType: 'super' },
      { ...source, uuid: note.uuid },
      { ...source, text: '' },
    ]) {
      expect(() => run('templates.apply', note, selection, candidate)).toThrow()
    }
    for (const args of [
      {},
      { builtin: 'constructor' },
      { templateUuid: 'https://example.org' },
      { ...selection, builtin: 'experiment' },
      { ...selection, text: 'injected' },
      { ...selection, templateText: 'injected' },
      { ...selection, scopedTemplate: source },
    ]) {
      expect(() => run('templates.apply', note, args, source)).toThrow()
    }
  })
})
