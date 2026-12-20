import { ComponentAction, NativeFeatureIdentifier } from '@standardrednotes/features'
import { ContentType } from '@standardnotes/domain-core'
import {
  DecryptedPayload,
  Environment,
  FillItemContent,
  NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  Platform,
  SNNote,
} from '@standardrednotes/models'
import { ComponentViewer } from './ComponentViewer'

describe('ComponentViewer saves', () => {
  it.each([false, true])('only dirties a note when an embedded editor edits it (%s)', async (edited) => {
    const note = new SNNote(
      new DecryptedPayload<NoteContent>(
        {
          ...PayloadTimestampDefaults(),
          uuid: 'sheet',
          content_type: ContentType.TYPES.Note,
          content: FillItemContent<NoteContent>({ title: 'Sheet', text: 'Original workbook' }),
        },
        PayloadSource.Constructor,
      ),
    )
    const changeItems = jest.fn().mockResolvedValue([])
    const sync = jest.fn().mockResolvedValue(undefined)
    let saveCompleted: Promise<void> | undefined
    const viewer = new ComponentViewer(
      { uniqueIdentifier: { value: NativeFeatureIdentifier.TYPES.SheetsEditor } } as never,
      {
        items: {
          addObserver: jest.fn(),
          findItemsIncludingBlanks: jest.fn().mockReturnValue([note]),
          findItem: jest.fn().mockReturnValue(note),
        },
        mutator: { changeItems },
        preferences: { getValue: jest.fn().mockReturnValue(true) },
        sync: { sync },
        features: { addEventObserver: jest.fn() },
        logger: { info: jest.fn() },
      } as never,
      { item: { uuid: note.uuid }, url: 'https://example.test/editor' },
      {
        environment: Environment.Web,
        platform: Platform.MacWeb,
        componentManagerFunctions: {
          runWithPermissionsUseCase: {
            execute: (_identifier: string, _permissions: unknown, run: () => Promise<void>) => {
              saveCompleted = run()
            },
          },
        } as never,
      },
    )

    viewer.handleMessage({
      action: ComponentAction.SaveItems,
      data: {
        items: [
          {
            uuid: note.uuid,
            content_type: note.content_type,
            content: { ...viewer.contentForItem(note), text: edited ? 'Updated workbook' : note.text },
            clientData: {},
          },
        ],
      },
    })
    expect(saveCompleted).toBeDefined()
    await saveCompleted
    expect(changeItems).toHaveBeenCalledTimes(edited ? 1 : 0)
    expect(sync).toHaveBeenCalledTimes(1)
  })
})
