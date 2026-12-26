import { NoteType } from '@standardrednotes/snjs'
import { computePlaintextStats, extractPlaintextFromNoteText, NOTE_STATS_MAX_SCAN_LENGTH } from './NoteStats'

describe('computePlaintextStats', () => {
  it('returns all zeros for an empty string', () => {
    expect(computePlaintextStats('')).toEqual({
      characters: 0,
      charactersNoSpaces: 0,
      words: 0,
      lines: 0,
      paragraphs: 0,
    })
  })

  it('counts characters with and without spaces', () => {
    const stats = computePlaintextStats('ab cd')
    expect(stats.characters).toBe(5)
    expect(stats.charactersNoSpaces).toBe(4)
  })

  it('counts words ignoring extra whitespace', () => {
    expect(computePlaintextStats('  hello   world  ').words).toBe(2)
    expect(computePlaintextStats('one\ntwo\tthree').words).toBe(3)
  })

  it('counts lines as newline count + 1 and normalizes CRLF', () => {
    expect(computePlaintextStats('single line').lines).toBe(1)
    expect(computePlaintextStats('a\nb\nc').lines).toBe(3)
    expect(computePlaintextStats('a\r\nb').lines).toBe(2)
  })

  it('counts paragraphs separated by blank lines', () => {
    expect(computePlaintextStats('only one paragraph\nwith two lines').paragraphs).toBe(1)
    expect(computePlaintextStats('para one\n\npara two\n\n\npara three').paragraphs).toBe(3)
  })

  it('treats whitespace-only text as zero words/paragraphs but counts lines', () => {
    const stats = computePlaintextStats('   \n   ')
    expect(stats.words).toBe(0)
    expect(stats.paragraphs).toBe(0)
    expect(stats.lines).toBe(2)
  })

  it('caps the scanned text length for very large notes', () => {
    const huge = 'a'.repeat(NOTE_STATS_MAX_SCAN_LENGTH + 500)
    expect(computePlaintextStats(huge).characters).toBe(NOTE_STATS_MAX_SCAN_LENGTH)
  })
})

describe('extractPlaintextFromNoteText', () => {
  it('returns the text as-is for plain notes', () => {
    expect(extractPlaintextFromNoteText('hello world', NoteType.Plain)).toBe('hello world')
  })

  it('extracts text nodes from Super (Lexical) JSON', () => {
    const lexical = JSON.stringify({
      root: {
        children: [
          { children: [{ text: 'Hello' }, { text: ' world' }], type: 'paragraph' },
          { children: [{ text: 'Second' }], type: 'paragraph' },
        ],
        type: 'root',
      },
    })
    expect(extractPlaintextFromNoteText(lexical, NoteType.Super)).toBe('Hello\n world\nSecond')
  })

  it('falls back to the raw string when Super JSON is invalid', () => {
    expect(extractPlaintextFromNoteText('not json', NoteType.Super)).toBe('not json')
  })

  it('returns empty string for empty Super note text', () => {
    expect(extractPlaintextFromNoteText('', NoteType.Super)).toBe('')
  })
})

it('matches word and paragraph counts for mixed whitespace and line endings', () => {
  for (const space of [' ', '\r\n', '\n', '\u00a0', '\t', '\f', '\u2002', '\u2028', '\uFEFF']) {
    for (const br of ['\r', '\n', '\r\n']) {
      const text = ['', 'one', 'ç語😀', '', '', 'three', '', 'four', ''].join(space + br + space)
      const normalized = text.replace(/\r\n?/g, '\n')
      expect(computePlaintextStats(text)).toEqual({
        characters: text.length,
        charactersNoSpaces: text.replace(/\s/g, '').length,
        words: text.split(/\s+/).filter(Boolean).length,
        lines: normalized.split('\n').length,
        paragraphs: normalized.split(/\n\s*\n/).filter((block) => block.trim()).length,
      })
    }
  }
})
it('extracts exactly the indexed prefix across nested Super nodes and malformed input', () => {
  const raw = JSON.stringify({ root: { children: [{ text: 'a' }, { children: [{ text: 'bcd' }, { text: 'efg' }] }] } })
  for (let n = 0; n < 12; n++) {
    expect(extractPlaintextFromNoteText(raw, NoteType.Super, n)).toBe('a\nbcd\nefg'.slice(0, n))
    expect(extractPlaintextFromNoteText('malformed', NoteType.Super, n)).toBe('malformed'.slice(0, n))
  }
  const deep = '{"children":['.repeat(15000) + '{"text":"deep"}' + ']}'.repeat(15000)
  expect(extractPlaintextFromNoteText(deep, NoteType.Super)).toBe('deep')
})

it('recognizes the same UTF-16 whitespace as JavaScript', () => {
  const codes = Array.from({ length: 65536 }, (_, i) => String.fromCharCode(i)).join('')
  const separated = codes.split('').join('x')
  expect(computePlaintextStats(separated).charactersNoSpaces).toBe(separated.replace(/\s/g, '').length)
  expect(computePlaintextStats(separated).words).toBe(separated.split(/\s+/).filter(Boolean).length)
})
