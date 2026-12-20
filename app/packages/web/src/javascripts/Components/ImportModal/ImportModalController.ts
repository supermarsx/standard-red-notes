import {
  DecryptedItem,
  DecryptedItemInterface,
  PrefDefaults,
  PrefKey,
  SNNote,
  SNTag,
  TagContent,
  type ItemMutator,
} from '@standardrednotes/models'
import {
  ContentType,
  ApplicationEvent,
  InternalEventBusInterface,
  ItemManagerInterface,
  MutatorClientInterface,
  PreferenceServiceInterface,
  PreferencesServiceEvent,
  UuidGenerator,
  isLitePayload,
} from '@standardrednotes/snjs'
import {
  BackupImportPreview,
  ConversionResult,
  Importer,
  type ImportGeneratedCopy,
  StandardNotesBackupImportType,
  parseCsv,
  readFileAsText,
} from '@standardrednotes/ui-services'
import { ToastType } from '@standardrednotes/toast'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { action, makeObservable, observable, runInAction } from 'mobx'
import { NavigationController } from '../../Controllers/Navigation/NavigationController'
import { LinkingController } from '@/Controllers/LinkingController'
import { AbstractViewController } from '@/Controllers/Abstract/AbstractViewController'
import type { WebApplication } from '@/Application/WebApplication'
import { flushAssistantNoteEditors } from '@/Assistant/assistantNoteChanges'
import {
  type BatchItem,
  importBatchItem,
  importCreationFingerprint,
  importNameKey,
  isReversibleImportItem,
  previewItemName,
} from './importBatch'
import { describeImportFailure } from './importFailureCopy'

const importCopy = (key: string) => i18n.t(`settings:${key}`)

type ImportModalFileCommon = {
  id: string
  file: File
  service: string | null | undefined
}

export type ImportModalFile = (
  | { status: 'pending' }
  | { status: 'parsing' }
  | { status: 'importing' }
  | { status: 'uploading-files' }
  | ({ status: 'finished' } & ConversionResult)
  | { status: 'error'; error: Error }
) &
  ImportModalFileCommon

type PreviewEntry = { contentType: string; title: string; sameName: boolean }
export type ImportFilePreview = {
  id: string
  name: string
  entries: PreviewEntry[]
  links?: { item: string; target: string; targetType: string }[]
  skipped: ConversionResult['errored']
  backup?: BackupImportPreview
  error?: Error
}

type ImportReceipt = {
  id: string
  owner: string | undefined
  items: BatchItem[]
  topics: BatchItem[]
}
type ImportDestination = { kind: 'none' | 'new' } | { kind: 'topic'; uuid: string }

export class ImportModalController extends AbstractViewController {
  isVisible = false
  addImportsToTag = false
  shouldCreateTag = true
  existingTagForImports: SNTag | undefined = undefined
  files: ImportModalFile[] = []
  importTag: SNTag | undefined = undefined
  operation: 'idle' | 'preview' | 'import' | 'undo' = 'idle'
  preview: ImportFilePreview[] | undefined = undefined
  receipt: ImportReceipt | undefined = undefined
  undoStatus: 'unchanged' | 'undone' | 'failed' | undefined = undefined
  previewUnavailable = false
  private previewContext:
    { owner: string | undefined; destination: ImportDestination; generatedCopy: ImportGeneratedCopy } | undefined

  constructor(
    private importer: Importer,
    private navigationController: NavigationController,
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private linkingController: LinkingController,
    private preferences: PreferenceServiceInterface,
    eventBus: InternalEventBusInterface,
    private application: WebApplication,
  ) {
    super(eventBus)

    makeObservable(this, {
      isVisible: observable,
      setIsVisible: action,

      addImportsToTag: observable,
      setAddImportsToTag: action,

      shouldCreateTag: observable,
      setShouldCreateTag: action,

      existingTagForImports: observable,
      setExistingTagForImports: action,

      files: observable,
      setFiles: action,
      addFiles: action,
      updateFile: action,
      removeFile: action,

      importTag: observable,
      setImportTag: action,
      operation: observable,
      preview: observable,
      receipt: observable,
      undoStatus: observable,
      previewUnavailable: observable,
      resetPreview: action,
    })

    this.disposers.push(
      preferences.addEventObserver((event) => {
        if (event === PreferencesServiceEvent.PreferencesChanged) {
          runInAction(() => {
            this.addImportsToTag = preferences.getValue(PrefKey.AddImportsToTag, PrefDefaults[PrefKey.AddImportsToTag])
            this.shouldCreateTag = preferences.getValue(
              PrefKey.AlwaysCreateNewTagForImports,
              PrefDefaults[PrefKey.AlwaysCreateNewTagForImports],
            )
            const existingTagUuid = preferences.getValue(PrefKey.ExistingTagForImports)
            this.existingTagForImports = existingTagUuid ? this.items.findItem(existingTagUuid) : undefined
          })
        }
      }),
    )
    this.disposers.push(
      application.addEventObserver(async () => {
        runInAction(() => {
          this.preview = undefined
          this.previewContext = undefined
          this.receipt = undefined
          this.undoStatus = undefined
          this.files = []
          this.importTag = undefined
          this.isVisible = false
        })
      }, ApplicationEvent.SignedOut),
    )
  }

  setIsVisible = (isVisible: boolean) => {
    this.isVisible = isVisible
  }

  setAddImportsToTag = (addImportsToTag: boolean) => {
    this.preferences.setValue(PrefKey.AddImportsToTag, addImportsToTag).catch(console.error)
  }

  setShouldCreateTag = (shouldCreateTag: boolean) => {
    this.preferences.setValue(PrefKey.AlwaysCreateNewTagForImports, shouldCreateTag).catch(console.error)
  }

  setExistingTagForImports = (tag: SNTag | undefined) => {
    this.preferences.setValue(PrefKey.ExistingTagForImports, tag?.uuid).catch(console.error)
  }

  getImportFromFile = (file: File, service?: string) => {
    return {
      id: UuidGenerator.GenerateUuid(),
      file,
      service,
      status: 'pending',
    } as ImportModalFile
  }

  setFiles = (files: File[], service?: string) => {
    this.files = files.map((file) => this.getImportFromFile(file, service))
  }

  addFiles = (files: File[], service?: string) => {
    this.files = [...this.files, ...files.map((file) => this.getImportFromFile(file, service))]
  }

  updateFile = (file: ImportModalFile) => {
    this.files = this.files.map((f) => (f.id === file.id ? file : f))
  }

  removeFile = (id: ImportModalFile['id']) => {
    this.files = this.files.filter((f) => f.id !== id)
  }

  setImportTag = (tag: SNTag | undefined) => {
    this.importTag = tag
  }

  close = () => {
    if (this.operation !== 'idle') {
      return
    }
    this.setIsVisible(false)
    if (this.importTag) {
      this.navigationController
        .setSelectedTag(this.importTag, 'all', {
          userTriggered: true,
        })
        .catch(console.error)
    }
    this.setFiles([])
    this.setImportTag(undefined)
    this.resetPreview()
  }

  resetPreview = () => {
    this.preview = undefined
    this.previewContext = undefined
    this.previewUnavailable = false
  }

  private owner = () => this.application.sessions.getUser()?.uuid

  private canWrite(owner: string | undefined): boolean {
    return !this.dealloced && owner === this.owner() && !this.application.sessions.isCurrentSessionReadOnly()
  }

  private itemCanChange(item: DecryptedItem): boolean {
    if (isLitePayload(item.payload) || !this.application.isAuthorizedToRenderItem(item)) {
      return false
    }
    const vault = this.application.vaults.getItemVault(item)
    return (
      !item.locked &&
      (!vault?.isSharedVaultListing() || !this.application.vaultUsers.isCurrentUserReadonlyVaultMember(vault))
    )
  }

  private destination(): ImportDestination | undefined {
    if (!this.addImportsToTag) {
      return { kind: 'none' }
    }
    if (this.shouldCreateTag) {
      return { kind: 'new' }
    }
    const tag = this.existingTagForImports ? this.items.findItem<SNTag>(this.existingTagForImports.uuid) : undefined
    // The converter creates standalone notes with ordinary workspace keys. A
    // different-vault destination cannot receive references to those notes.
    return tag && !tag.key_system_identifier && this.itemCanChange(tag) ? { kind: 'topic', uuid: tag.uuid } : undefined
  }

  preparePreview = async () => {
    if (this.operation !== 'idle' || !this.files.length || this.files.some((file) => !file.service)) {
      return
    }
    const owner = this.owner()
    const destination = this.destination()
    if (!this.canWrite(owner) || !destination) {
      runInAction(() => {
        this.previewUnavailable = true
      })
      return
    }

    const previewCopy = i18n.getFixedT(i18n.resolvedLanguage ?? i18n.language, 'settings')
    const generatedCopy: ImportGeneratedCopy = {
      untitledNoteTitle: importCopy('importPlanUntitled'),
      googleKeep: {
        linksHeading: importCopy('importUiKeepLinksHeading'),
        attachmentsHeading: importCopy('importUiKeepAttachmentsHeading'),
        attachmentsNotice: importCopy('importUiKeepAttachmentsNotice'),
      },
      evernote: {
        noteTitle: (position) => previewCopy('importUiEvernoteNoteTitle', { position }),
        tagTitle: (position) => previewCopy('importUiEvernoteTagTitle', { position }),
      },
    }
    runInAction(() => {
      this.operation = 'preview'
      this.previewUnavailable = false
    })
    try {
      const known = new Set(
        this.items
          .getItems<DecryptedItem>([ContentType.TYPES.Note, ContentType.TYPES.Tag, ContentType.TYPES.File])
          .filter((item) => this.application.isAuthorizedToRenderItem(item))
          .flatMap((item) => {
            const key = importNameKey(item)
            return key ? [key] : []
          }),
      )
      const results: ImportFilePreview[] = []
      for (const file of this.files) {
        if (!this.canWrite(owner) || !file.service) {
          return
        }
        const base = { id: file.id, name: file.file.name }
        try {
          if (file.service === StandardNotesBackupImportType) {
            results.push({ ...base, entries: [], skipped: [], backup: await this.importer.previewBackup(file.file) })
          } else {
            const result = await this.importer.previewFromFile(file.file, file.service, generatedCopy)
            const entries = result.successful.map((item) => {
              const key = importNameKey(item)
              const sameName = Boolean(key && known.has(key))
              if (key) {
                known.add(key)
              }
              return { contentType: item.content_type, title: previewItemName(item).slice(0, 240), sameName }
            })
            const links = result.links.map(({ item, target }) => ({
              item: previewItemName(item).slice(0, 240),
              target: previewItemName(target).slice(0, 240),
              targetType: target.content_type,
            }))
            results.push({ ...base, entries, links, skipped: result.errored })
          }
        } catch (error) {
          results.push({
            ...base,
            entries: [],
            skipped: [],
            error: error instanceof Error ? error : new Error('Could not import file'),
          })
        }
      }
      if (this.canWrite(owner)) {
        runInAction(() => {
          this.previewContext = { owner, destination, generatedCopy }
          this.preview = results
        })
      }
    } finally {
      runInAction(() => {
        this.operation = 'idle'
      })
    }
  }

  undoLastImport = async (expectedReceiptId?: string) => {
    const receipt = this.receipt
    if (
      this.operation !== 'idle' ||
      !receipt ||
      (expectedReceiptId !== undefined && receipt.id !== expectedReceiptId) ||
      !this.canWrite(receipt.owner)
    ) {
      return
    }
    runInAction(() => {
      this.operation = 'undo'
      this.undoStatus = undefined
    })
    try {
      for (const entry of receipt.items) {
        if (this.items.findItem(entry.uuid)?.content_type === ContentType.TYPES.Note) {
          await flushAssistantNoteEditors(this.application, entry.uuid)
        }
      }

      const resolveUnchanged = (entry: BatchItem) => {
        const item = this.items.findItem<DecryptedItem>(entry.uuid)
        return item && this.itemCanChange(item) && importBatchItem(item).fingerprint === entry.fingerprint
          ? item
          : undefined
      }
      const internalIds = new Set([...receipt.items, ...receipt.topics].map(({ uuid }) => uuid))
      const validate = () =>
        (!this.canWrite(receipt.owner) ||
          [...receipt.items, ...receipt.topics].some((entry) => !resolveUnchanged(entry)) ||
          receipt.items.some(({ uuid }) =>
            this.items
              .getCollection()
              .uuidsThatReferenceUuid(uuid)
              .some((source) => !internalIds.has(source)),
          )) === false
      if (!validate()) {
        runInAction(() => {
          this.undoStatus = 'unchanged'
        })
        return
      }

      const live = receipt.items.map((entry) => this.items.findSureItem<DecryptedItem>(entry.uuid))
      const importedTopics = live.filter((item) => item.content_type === ContentType.TYPES.Tag)
      const trash = live.filter((item) => item.content_type !== ContentType.TYPES.Tag)
      const detach = receipt.topics.map((entry) => this.items.findSureItem<DecryptedItem>(entry.uuid))
      const transactions = [
        ...trash.map((item) => ({
          itemUuid: item.uuid,
          mutate: (mutator: ItemMutator) => {
            if (!('trashed' in mutator)) {
              throw new Error('Cannot trash imported item')
            }
            mutator.trashed = true
          },
        })),
        ...detach.map((topic) => ({
          itemUuid: topic.uuid,
          mutate: (mutator: ItemMutator) => {
            if (!('removeItemAsRelationship' in mutator) || typeof mutator.removeItemAsRelationship !== 'function') {
              throw new Error('Cannot detach imported items')
            }
            for (const item of live) {
              mutator.removeItemAsRelationship(item)
            }
          },
        })),
      ]
      const last = transactions.at(-1)
      if (last) {
        const mutate = last.mutate
        last.mutate = (mutator) => {
          // Other transactions may have awaited hydration. Check the entire receipt
          // again in the final synchronous callback before publishing the group.
          if (!validate()) {
            throw new Error('The import changed before undo could commit')
          }
          mutate(mutator)
        }
        const changed = await this.mutator.runTransactionalMutations(transactions)
        if (changed.length !== transactions.length) {
          throw new Error('Some imported items could not be changed')
        }
      }

      const freshTopics = importedTopics.map((topic) => {
        const entry = receipt.items.find(({ uuid }) => uuid === topic.uuid)!
        return resolveUnchanged(entry)
      })
      if (
        !this.canWrite(receipt.owner) ||
        freshTopics.some(
          (topic) =>
            !topic ||
            this.items
              .getCollection()
              .uuidsThatReferenceUuid(topic.uuid)
              .some((source) => !internalIds.has(source)),
        )
      ) {
        throw new Error('An imported topic changed before it could be removed')
      }
      if (importedTopics.length) {
        await this.mutator.deleteItems(importedTopics)
      }
      runInAction(() => {
        this.receipt = undefined
        this.undoStatus = 'undone'
      })
      if (this.importTag && importedTopics.some((tag) => tag.uuid === this.importTag?.uuid)) {
        this.setImportTag(undefined)
      }
      void this.application.sync.sync().catch(console.error)
    } catch (error) {
      console.error(error)
      runInAction(() => {
        this.undoStatus = 'failed'
      })
    } finally {
      runInAction(() => {
        this.operation = 'idle'
      })
    }
  }

  /**
   * Shows a success/failure toast (with row x column counts) for CSV imports.
   * No-op for non-CSV services so other importers keep their existing inline-only
   * feedback.
   */
  private maybeShowCsvToast = async (file: ImportModalFile, succeeded: boolean, error?: unknown) => {
    if (file.service !== 'csv-markdown' && file.service !== 'csv-spreadsheet') {
      return
    }

    if (!succeeded) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t('settings:importUiCsvFailed', {
          reason: error instanceof Error ? describeImportFailure(error, importCopy) : importCopy('importUiErrorFile'),
        }),
      }))
      return
    }

    try {
      const content = await readFileAsText(file.file)
      const rows = parseCsv(content)
      const rowCount = rows.length
      const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0)
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('settings:importUiCsvCounts', {
          target: importCopy(file.service === 'csv-spreadsheet' ? 'importUiSpreadsheetCsv' : 'importUiMarkdownCsv'),
          rows: rowCount,
          columns: columnCount,
        }),
      }))
    } catch {
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: importCopy('importUiCsvSuccess') }))
    }
  }

  /**
   * Shows a success/failure toast for Google Keep imports, reporting how many
   * notes were imported and how many entries were skipped (malformed/partial
   * JSON entries surface in the `errored` list).
   */
  private maybeShowGoogleKeepToast = (file: ImportModalFile, succeeded: boolean, error?: unknown) => {
    if (file.service !== 'google-keep') {
      return
    }

    if (!succeeded) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t('settings:importUiKeepFailed', {
          reason: error instanceof Error ? describeImportFailure(error, importCopy) : importCopy('importUiErrorFile'),
        }),
      }))
      return
    }

    if (file.status !== 'finished') {
      return
    }

    const importedNotes = file.successful.filter((item) => item.content_type === ContentType.TYPES.Note).length
    const skipped = file.errored.length
    addLocalizedToast({ type: skipped > 0 ? ToastType.Regular : ToastType.Success }, () => ({
      message: i18n.t('settings:importUiKeepCounts', { imported: importedNotes, skipped }),
    }))
  }

  parseAndImport = async () => {
    const preview = this.preview
    const context = this.previewContext
    if (this.operation !== 'idle' || !preview || !context) {
      return
    }
    const { owner, destination: previewDestination, generatedCopy } = context
    const destination = this.destination()
    if (!this.canWrite(owner) || !destination || JSON.stringify(destination) !== JSON.stringify(previewDestination)) {
      this.resetPreview()
      runInAction(() => {
        this.previewUnavailable = true
      })
      return
    }
    runInAction(() => {
      this.operation = 'import'
      this.undoStatus = undefined
      this.receipt = undefined
    })
    const created = new Map<string, string>()
    const topics = new Set<string>()
    try {
      await this.applyImport(preview, owner, destination, created, topics, generatedCopy)
    } catch (error) {
      console.error(error)
      runInAction(() => {
        this.previewUnavailable = true
      })
    } finally {
      if (this.canWrite(owner)) {
        const imported = [...created].flatMap(([uuid, fingerprint]) => {
          const item = this.items.findItem<DecryptedItem>(uuid)
          return item && this.itemCanChange(item) && importCreationFingerprint(item) === fingerprint
            ? [importBatchItem(item)]
            : []
        })
        if (imported.length > 0) {
          const trackedTopics = [...topics].flatMap((uuid) => {
            const topic = this.items.findItem<DecryptedItem>(uuid)
            return topic && this.itemCanChange(topic) ? [importBatchItem(topic)] : []
          })
          runInAction(() => {
            this.receipt = { id: UuidGenerator.GenerateUuid(), owner, items: imported, topics: trackedTopics }
          })
          void this.application.sync.sync().catch(console.error)
        }
      }
      runInAction(() => {
        this.preview = undefined
        this.previewContext = undefined
        this.operation = 'idle'
      })
    }
  }

  private async applyImport(
    preview: ImportFilePreview[],
    owner: string | undefined,
    destination: ImportDestination,
    created: Map<string, string>,
    topics: Set<string>,
    generatedCopy: ImportGeneratedCopy,
  ) {
    const remember = (item: DecryptedItemInterface) => {
      if (isReversibleImportItem(item)) {
        created.set(item.uuid, importCreationFingerprint(item))
      }
    }
    const importedItems: DecryptedItemInterface[] = []
    for (const file of this.files) {
      if (!this.canWrite(owner) || !file.service) {
        return
      }
      const plan = preview.find((entry) => entry.id === file.id)
      if (!plan) {
        return
      }
      if (plan.error !== undefined) {
        this.updateFile({ ...file, status: 'error', error: plan.error })
        continue
      }
      if (!plan.backup && plan.entries.length === 0) {
        this.updateFile({ ...file, status: 'finished', successful: [], errored: plan.skipped })
        continue
      }

      this.updateFile({
        ...file,
        status: 'parsing',
      })

      try {
        const { successful, errored } = await this.importer.importFromFile(
          file.file,
          file.service,
          remember,
          () => this.canWrite(owner),
          generatedCopy,
        )
        importedItems.push(...successful)
        const finishedFile: ImportModalFile = {
          ...file,
          status: 'finished',
          successful,
          errored,
        }
        this.updateFile(finishedFile)
        await this.maybeShowCsvToast(file, successful.length > 0)
        this.maybeShowGoogleKeepToast(finishedFile, true)
      } catch (error) {
        this.updateFile({
          ...file,
          status: 'error',
          error: error instanceof Error ? error : new Error('Could not import file'),
        })
        await this.maybeShowCsvToast(file, false, error)
        this.maybeShowGoogleKeepToast(file, false, error)
        console.error(error)
      }
    }
    if (!importedItems.length || !this.canWrite(owner)) {
      return
    }
    if (destination.kind !== 'none') {
      const currentDate = new Date()
      let importTag: SNTag | undefined
      if (destination.kind === 'new') {
        const importTagItem = this.items.createTemplateItem<TagContent, SNTag>(ContentType.TYPES.Tag, {
          title: i18n.t('settings:importUiTopicTitle', { date: currentDate.toLocaleString(i18n.resolvedLanguage) }),
          expanded: false,
          iconString: '',
          references: importedItems
            .filter((payload) => payload.content_type === ContentType.TYPES.Note)
            .map((payload) => ({
              content_type: ContentType.TYPES.Note,
              uuid: payload.uuid,
            })),
        })
        importTag = await this.mutator.insertItem<SNTag>(importTagItem)
        if (importedItems.every((item) => created.has(item.uuid))) {
          remember(importTag)
        } else if (importedItems.some((item) => created.has(item.uuid))) {
          topics.add(importTag.uuid)
        }
      } else if (destination.kind === 'topic') {
        try {
          const latestExistingTag = this.items.findSureItem<SNTag>(destination.uuid)
          if (!this.itemCanChange(latestExistingTag)) {
            return
          }
          for (const payload of importedItems) {
            if (payload.content_type !== ContentType.TYPES.Note) {
              continue
            }
            if (!this.canWrite(owner)) {
              return
            }
            const note = this.items.findSureItem<SNNote>(payload.uuid)
            const changed = await this.mutator.addTagToNote(
              note,
              latestExistingTag,
              this.linkingController.shouldLinkToParentFolders,
            )
            if (created.has(note.uuid)) {
              for (const topic of changed ?? []) {
                topics.add(topic.uuid)
              }
            }
          }
          importTag = this.items.findSureItem<SNTag>(destination.uuid)
        } catch (error) {
          console.error(error)
        }
      }
      if (importTag) {
        this.setImportTag(importTag as SNTag)
      }
    }
  }
}
