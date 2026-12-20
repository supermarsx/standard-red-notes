import { PrefKey } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { playNarration, splitIntoSpeechChunks, type TtsIssue } from './tts'

const application = {
  getPreference: (key: PrefKey, fallback: unknown) =>
    key === PrefKey.AssistantBaseUrl ? 'https://example.test/v1' : fallback,
} as unknown as WebApplication

describe('narration playback errors', () => {
  it('uses a message key for browser voice errors and ignores an interrupted utterance', () => {
    const previousSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
    const previousUtterance = Object.getOwnPropertyDescriptor(window, 'SpeechSynthesisUtterance')
    const speak = jest.fn()
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak } })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {} })

    const onError = jest.fn()
    const onState = jest.fn()
    try {
      const handle = playNarration(application, { text: 'Read this', backend: 'web-speech', onError, onState })
      try {
        const utterance = speak.mock.calls[0][0]
        utterance.onerror({ error: 'interrupted' })
        expect(onError).not.toHaveBeenCalled()
        utterance.onerror({ error: 'language-unavailable' })
        expect(onError).toHaveBeenCalledWith({ key: 'narrationVoiceUnavailable' })
        expect(onState).toHaveBeenCalledWith('error')
      } finally {
        handle.stop()
      }
    } finally {
      if (previousSynthesis) Object.defineProperty(window, 'speechSynthesis', previousSynthesis)
      else Reflect.deleteProperty(window, 'speechSynthesis')
      if (previousUtterance) Object.defineProperty(window, 'SpeechSynthesisUtterance', previousUtterance)
      else Reflect.deleteProperty(window, 'SpeechSynthesisUtterance')
    }
  })

  it('relocalizes a model endpoint failure with its status and plain-text provider detail', async () => {
    initializeI18n()
    await changeLanguage('en-US')
    const originalFetch = globalThis.fetch
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: () => 'text/plain' },
      text: async () => 'Voice endpoint is busy',
    })
    try {
      const issue = await new Promise<TtsIssue>((onError) => {
        playNarration(application, { text: 'Read this', onError })
      })
      expect(issue.key).toBe('narrationPlaybackFailed')
      expect(issue.providerError?.describe()).toContain('Assistant endpoint returned HTTP 429.')
      await changeLanguage('pt-PT')
      expect(issue.providerError?.describe()).toContain('O ponto de acesso do assistente devolveu HTTP 429.')
      expect(issue.providerError?.describe()).toContain('Voice endpoint is busy')
    } finally {
      globalThis.fetch = originalFetch
      await changeLanguage('en-US')
    }
  })
})

describe('splitIntoSpeechChunks', () => {
  it('returns an empty array for blank input', () => {
    expect(splitIntoSpeechChunks('')).toEqual([])
    expect(splitIntoSpeechChunks('   \n\t ')).toEqual([])
  })

  it('keeps a short note as a single chunk', () => {
    expect(splitIntoSpeechChunks('Hello world.')).toEqual(['Hello world.'])
  })

  it('splits long text into multiple chunks all within the max length', () => {
    const sentence = 'This is a sentence that is reasonably sized. '
    const text = sentence.repeat(20) // ~900 chars
    const chunks = splitIntoSpeechChunks(text, 160)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.length <= 160)).toBe(true)
  })

  it('packs multiple sentences together up to the limit (not one chunk per sentence)', () => {
    const text = 'A. B. C. D. E. F. G. H.'
    const chunks = splitIntoSpeechChunks(text, 160)
    expect(chunks).toHaveLength(1)
  })

  it('hard-splits a single sentence longer than the limit on word boundaries', () => {
    const longWordRun = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ') // no sentence punctuation
    const chunks = splitIntoSpeechChunks(longWordRun, 80)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.length <= 80)).toBe(true)
    // No content is lost (every original word appears somewhere).
    expect(chunks.join(' ')).toContain('word0')
    expect(chunks.join(' ')).toContain('word59')
  })

  it('collapses whitespace and trims each chunk', () => {
    const chunks = splitIntoSpeechChunks('  Lots   of\n\nwhitespace   here.  ')
    expect(chunks).toEqual(['Lots of whitespace here.'])
  })

  it('preserves all sentence content across chunks', () => {
    const text = 'First sentence here. Second sentence here. Third sentence here.'
    const joined = splitIntoSpeechChunks(text, 25).join(' ')
    expect(joined).toContain('First sentence')
    expect(joined).toContain('Second sentence')
    expect(joined).toContain('Third sentence')
  })
})
