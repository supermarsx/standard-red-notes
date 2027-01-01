import { RevisionChangeTracker } from './RevisionChangeTracker'

const note = (text = 'body', timestamp = 1) => ({
  uuid: 'note',
  content_type: 'Note',
  updated_at_timestamp: timestamp,
  content: {
    title: 'Title',
    text,
    appData: { 'org.standardnotes.sn': { client_updated_at: 'first', collaborationRevision: { v: 1 } } },
  },
})
const upload = () => ({ uuid: 'note', content_type: 'Note', content: 'ciphertext' })
describe('revision significance without plaintext server metadata', () => {
  it('accumulates small edits across acknowledged saves and keeps a wipe as a checkpoint candidate', () => {
    const tracker = new RevisionChangeTracker()
    const body = 'An existing paragraph with enough content to establish a durable revision checkpoint.'
    const initial = upload()
    expect(tracker.prepare(note(body), initial)).toBe('automatic')
    tracker.acknowledge([initial], [{ uuid: 'note', updated_at_timestamp: 2 }])

    const minor = upload()
    expect(tracker.prepare(note(body + ' small'), minor)).toBe('metadata')
    tracker.acknowledge([minor], [{ uuid: 'note', updated_at_timestamp: 3 }])
    expect(tracker.prepare(note(body + ' small' + ' new work'.repeat(8)), upload())).toBe('automatic')
    expect(tracker.prepare(note(''), upload())).toBe('automatic')
  })
  it('marks metadata-only changes but preserves body, title, and collaborative comment changes', () => {
    const tracker = new RevisionChangeTracker()
    tracker.observe(note())
    const metadata = note()
    metadata.content.appData['org.standardnotes.sn'].client_updated_at = 'later'
    metadata.content.appData['org.standardnotes.sn'].collaborationRevision.v = 2
    Object.assign(metadata.content.appData['org.standardnotes.sn'], { pinned: true, archived: true, locked: true })
    expect(tracker.prepare(metadata, upload())).toBe('metadata')
    expect(tracker.prepare(note('changed'), upload())).toBe('automatic')
    expect(tracker.prepare({ ...metadata, content: { ...metadata.content, title: 'Renamed' } }, upload())).toBe(
      'automatic',
    )
    expect(
      tracker.prepare(
        { ...metadata, content: { ...metadata.content, appData: { comments: ['new comment'] } } },
        upload(),
      ),
    ).toBe('automatic')
    const wire = upload()
    tracker.prepare(metadata, wire)
    expect(wire).toEqual({ uuid: 'note', content_type: 'Note', content: 'ciphertext' })
  })
  it('does not suppress unacknowledged edits after a failed save or another metadata edit', () => {
    const tracker = new RevisionChangeTracker()
    tracker.observe(note())
    const changed = note('changed')
    expect(tracker.prepare(changed, upload())).toBe('automatic')
    expect(tracker.prepare(changed, upload())).toBe('automatic')
    tracker.acknowledge([upload()], [{ uuid: 'other', updated_at_timestamp: 2 }])
    expect(tracker.prepare(changed, upload())).toBe('automatic')
    const sent = upload()
    tracker.prepare(changed, sent)
    tracker.acknowledge([sent], [{ uuid: 'note', updated_at_timestamp: 2 }])
    expect(tracker.prepare(changed, upload())).toBe('metadata')
  })
  it('associates exact uploads despite equal base timestamps and ignores stale responses', () => {
    const tracker = new RevisionChangeTracker()
    const older = upload(),
      newer = upload()
    tracker.prepare(note('older'), older)
    tracker.prepare(note('newer'), newer)
    tracker.acknowledge([newer], [{ uuid: 'note', updated_at_timestamp: 30 }])
    tracker.acknowledge([older], [{ uuid: 'note', updated_at_timestamp: 20 }])
    tracker.observe(note('stale download', 10))
    expect(tracker.prepare(note('newer'), upload())).toBe('metadata')
    expect(tracker.prepare(note('older'), upload())).toBe('automatic')
  })
  it('skips metadata for oversized bodies and checks escaped length for smaller bodies', () => {
    const tracker = new RevisionChangeTracker()
    const large = note('x'.repeat(65_536))
    const readMetadata = jest.fn(() => ({}))
    Object.defineProperty(large.content, 'appData', { get: readMetadata })
    tracker.observe(large)
    expect(tracker.prepare(large, upload())).toBe('automatic')
    expect(readMetadata).not.toHaveBeenCalled()

    const escaped = note('\n'.repeat(33_000))
    tracker.observe(escaped)
    expect(tracker.prepare(escaped, upload())).toBe('automatic')
    const fitting = note('x'.repeat(65_000))
    tracker.observe(fitting)
    expect(tracker.prepare(fitting, upload())).toBe('metadata')
  })
  it('is conservative for unknown, oversized, recovered uploads and after teardown', () => {
    const tracker = new RevisionChangeTracker()
    expect(tracker.prepare(note(), upload())).toBe('automatic')
    tracker.observe(note('x'.repeat(70000)))
    expect(tracker.prepare(note('x'.repeat(70000)), upload())).toBe('automatic')
    expect(tracker.prepare({ ...note(), deleted: true }, upload())).toBeUndefined()
    tracker.acknowledge([upload()], [{ uuid: 'note', updated_at_timestamp: 2 }])
    expect(tracker.prepare(note(), upload())).toBe('automatic')
    tracker.observe(note())
    tracker.clear()
    expect(tracker.prepare(note(), upload())).toBe('automatic')
  })
})
