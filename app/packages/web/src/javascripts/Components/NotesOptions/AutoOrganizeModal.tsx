import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { FolderContent, FolderContentType, FolderMutator, SNFolder, SNNote, SNTag } from '@standardnotes/snjs'
import { ToastType } from '@standardnotes/toast'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { WebApplication } from '@/Application/WebApplication'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import Icon from '../Icon/Icon'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { notePlaintextForTags } from '@/Assistant/tagSuggestions'
import {
  buildOrganizeDigest,
  DEFAULT_MAX_NOTES,
  ParsedPlan,
  requestCurrentNotePlan,
  requestOrganizePlan,
} from '@/Assistant/autoOrganize'
import { describeAutoOrganizeFailure } from './autoOrganizeFailureCopy'

type Mode = 'current-note' | 'all-notes'

type Props = {
  application: WebApplication
  /** The active note — required for the current-note mode, optional for all-notes. */
  note?: SNNote
  mode: Mode
  isOpen: boolean
  close: () => void
}

/** A per-note assignment resolved to a live note plus its proposed folder/tags. */
type ResolvedAssignment = {
  note: SNNote
  folder: string
  tags: string[]
}

/** What the preview shows + what apply consumes. */
type Preview = {
  /** Folder names that do not yet exist (will be created). */
  newFolders: string[]
  /** Tag names that do not yet exist (will be created). */
  newTags: string[]
  /** Resolved per-note assignments (notes that survived id validation). */
  assignments: ResolvedAssignment[]
  /** How many notes were considered for the digest. */
  consideredCount: number
  /** How many notes were skipped because of the cap / budget. */
  skippedCount: number
}

type GenerationError = { kind: 'missing-note' } | { kind: 'request'; detail: string }

const lower = (value: string): string => value.trim().toLowerCase()

const AutoOrganizeModalContent = observer(({ application, note, mode, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation(['notes', 'common', 'settings'])
  const aiAvailability = getSelectionAIAvailability(application, (key) => t(`settings:${key}`))

  const existingTags = useMemo(() => application.items.getDisplayableTags(), [application])
  const existingFolders = useMemo(() => application.navigationController.folders, [application])

  const [preview, setPreview] = useState<Preview | null>(null)
  const [generating, setGenerating] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<GenerationError | null>(null)
  const [ranOnce, setRanOnce] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const existingFolderNames = useMemo(() => new Set(existingFolders.map((f) => lower(f.title))), [existingFolders])
  const existingTagNames = useMemo(() => new Set(existingTags.map((t) => lower(t.title))), [existingTags])

  const buildPreviewFromPlan = useCallback(
    (
      folders: string[],
      tags: string[],
      assignments: ResolvedAssignment[],
      considered: number,
      skipped: number,
    ): Preview => {
      const newFolders = folders.filter((name) => !existingFolderNames.has(lower(name)))
      const newTags = tags.filter((name) => !existingTagNames.has(lower(name)))
      return { newFolders, newTags, assignments, consideredCount: considered, skippedCount: skipped }
    },
    [existingFolderNames, existingTagNames],
  )

  const generate = useCallback(async () => {
    if (!aiAvailability.available) {
      return
    }
    setGenerating(true)
    setError(null)
    setRanOnce(true)
    setPreview(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const existingFolderTitles = existingFolders.map((f) => f.title)
      const existingTagTitles = existingTags.map((t) => t.title)

      if (mode === 'current-note') {
        if (!note) {
          setError({ kind: 'missing-note' })
          return
        }
        const plaintext = notePlaintextForTags(note.text ?? '', note.noteType)
        if (!plaintext.trim() && !(note.title ?? '').trim()) {
          addLocalizedToast({ type: ToastType.Regular }, () => ({ message: i18n.t('notes:autoOrganizeEmptyNote') }))
          setGenerating(false)
          return
        }
        const plan = await requestCurrentNotePlan(
          application,
          {
            title: note.title ?? '',
            plaintext,
            existingFolders: existingFolderTitles,
            existingTags: existingTagTitles,
          },
          { signal: controller.signal },
        )
        const assignments: ResolvedAssignment[] =
          plan.folder || plan.tags.length > 0 ? [{ note, folder: plan.folder, tags: plan.tags }] : []
        const folders = plan.folder ? [plan.folder] : []
        setPreview(buildPreviewFromPlan(folders, plan.tags, assignments, 1, 0))
      } else {
        // All-notes: snapshot the library, build a budgeted/capped digest keyed by uuid.
        const allNotes = application.items.getDisplayableNotes()
        const digest = buildOrganizeDigest(
          allNotes.map((n) => ({
            id: n.uuid,
            title: n.title ?? '',
            plaintext: notePlaintextForTags(n.text ?? '', n.noteType),
          })),
          { maxNotes: DEFAULT_MAX_NOTES },
        )
        if (digest.includedCount === 0) {
          addLocalizedToast({ type: ToastType.Regular }, () => ({ message: i18n.t('notes:autoOrganizeEmptyLibrary') }))
          setGenerating(false)
          return
        }
        const plan: ParsedPlan = await requestOrganizePlan(
          application,
          {
            digest: digest.text,
            validIds: digest.includedIds,
            existingFolders: existingFolderTitles,
            existingTags: existingTagTitles,
          },
          { signal: controller.signal },
        )
        const byUuid = new Map(allNotes.map((n) => [n.uuid, n]))
        const assignments: ResolvedAssignment[] = plan.assignments
          .map((a) => {
            const resolved = byUuid.get(a.id)
            return resolved ? { note: resolved, folder: a.folder, tags: a.tags } : undefined
          })
          .filter((a): a is ResolvedAssignment => !!a)
        setPreview(
          buildPreviewFromPlan(plan.folders, plan.tags, assignments, digest.includedCount, digest.omittedCount),
        )
      }
    } catch (err) {
      setError({ kind: 'request', detail: err instanceof Error ? err.message : String(err) })
    } finally {
      setGenerating(false)
      abortRef.current = null
    }
  }, [aiAvailability.available, application, buildPreviewFromPlan, existingFolders, existingTags, mode, note])

  const apply = useCallback(async () => {
    if (!preview || preview.assignments.length === 0) {
      return
    }
    setApplying(true)
    try {
      // Resolve / create folders and tags by name, case-insensitively. Folder/tag
      // creation is ADDITIVE — we never delete or move anything destructively.
      const folderByName = new Map<string, SNFolder>()
      for (const folder of application.navigationController.folders) {
        folderByName.set(lower(folder.title), folder)
      }
      const tagByName = new Map<string, SNTag>()
      for (const tag of application.items.getDisplayableTags()) {
        tagByName.set(lower(tag.title), tag)
      }

      const ensureFolder = async (name: string): Promise<SNFolder> => {
        const existing = folderByName.get(lower(name))
        if (existing) {
          return existing
        }
        const template = application.items.createTemplateItem<FolderContent, SNFolder>(FolderContentType, {
          title: name,
        } as unknown as FolderContent)
        const created = await application.mutator.insertItem<SNFolder>(template)
        folderByName.set(lower(name), created)
        return created
      }

      const ensureTag = async (name: string): Promise<SNTag> => {
        const existing = tagByName.get(lower(name))
        if (existing) {
          return existing
        }
        const created = await application.mutator.findOrCreateTag(name)
        tagByName.set(lower(name), created)
        return created
      }

      let foldersAssigned = 0
      let tagsAdded = 0
      for (const assignment of preview.assignments) {
        if (assignment.folder) {
          const folder = await ensureFolder(assignment.folder)
          // Add folder membership without removing the note from any other folder is
          // not what moveNoteToFolder does (folders are single-location), so we add
          // membership directly via the folder mutator — additive, no trashing.
          await application.mutator.changeItem<FolderMutator>(folder, (m) => m.addNote(assignment.note))
          foldersAssigned += 1
        }
        for (const tagName of assignment.tags) {
          const tag = await ensureTag(tagName)
          // Link without syncing per-tag; we sync once at the end.
          await application.linkingController.addTagToItem(tag, assignment.note, false)
          tagsAdded += 1
        }
      }

      await application.sync.sync()

      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('notes:autoOrganizeApplied', { notes: preview.assignments.length, foldersAssigned, tagsAdded }),
      }))
      close()
    } catch (err) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message:
          err instanceof Error
            ? i18n.t('notes:autoOrganizeApplyErrorDetail', { detail: describeAutoOrganizeFailure(err.message) })
            : i18n.t('notes:autoOrganizeApplyError'),
      }))
    } finally {
      setApplying(false)
    }
  }, [application, preview, close])

  const noPlan = ranOnce && !generating && !error && (!preview || preview.assignments.length === 0)
  const canApply = !!preview && preview.assignments.length > 0 && !applying && !generating

  const titleLabel = t(mode === 'current-note' ? 'autoOrganizeTitle' : 'autoOrganizeAllTitle')

  return (
    <Modal
      title={titleLabel}
      className="p-4"
      close={close}
      actions={[
        {
          label: t('common:cancel'),
          type: 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
        {
          label: t(applying ? 'autoOrganizeApplying' : 'autoOrganizeApplyPlan'),
          type: 'primary',
          onClick: () => void apply(),
          disabled: !canApply,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {/* Data-exposure notice — same pattern as Suggest tags / Narrate. */}
        <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
          <div className="text-warning font-semibold">{t('autoOrganizeConsentTitle')}</div>
          <p className="mt-1">
            {mode === 'current-note'
              ? t('autoOrganizeConsentNote')
              : t('autoOrganizeConsentAll', { limit: DEFAULT_MAX_NOTES })}{' '}
            {t('autoOrganizeConsentApply')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            onClick={() => void generate()}
            disabled={!aiAvailability.available || generating || applying}
          >
            <Icon type="dashboard" size="small" />
            {t(generating ? 'autoOrganizePlanning' : ranOnce ? 'autoOrganizePlanAgain' : 'autoOrganizeGenerate')}
          </button>
        </div>

        {!aiAvailability.available && <p className="text-passive-0 text-xs">{aiAvailability.reason}</p>}
        {error && (
          <p className="text-danger text-sm" role="alert">
            {t('autoOrganizeGenerateError', {
              detail:
                error.kind === 'missing-note'
                  ? t('autoOrganizeMissingNote')
                  : describeAutoOrganizeFailure(error.detail),
            })}
          </p>
        )}
        {noPlan && <p className="text-passive-0 text-sm">{t('autoOrganizeNoPlan')}</p>}

        {preview && preview.assignments.length > 0 && (
          <div className="flex flex-col gap-3">
            {mode === 'all-notes' && preview.skippedCount > 0 && (
              <p className="text-passive-0 text-xs">
                {t('autoOrganizePartial', {
                  considered: preview.consideredCount,
                  skipped: preview.skippedCount,
                  limit: DEFAULT_MAX_NOTES,
                })}
              </p>
            )}

            {(preview.newFolders.length > 0 || preview.newTags.length > 0) && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t('autoOrganizeWillCreate')}</span>
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  {preview.newFolders.map((name) => (
                    <span key={`f-${name}`} className="bg-contrast flex items-center gap-1 rounded px-2 py-0.5">
                      <Icon type="folder" size="small" className="text-info" />
                      <bdi>{name}</bdi>
                    </span>
                  ))}
                  {preview.newTags.map((name) => (
                    <span key={`t-${name}`} className="bg-contrast flex items-center gap-1 rounded px-2 py-0.5">
                      <Icon type="hashtag" size="small" className="text-info" />
                      <bdi>{name}</bdi>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">
                {t('autoOrganizeAssignments', { assigned: preview.assignments.length })}
              </span>
              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                {preview.assignments.map((assignment) => (
                  <div key={assignment.note.uuid} className="border-border rounded border p-2 text-sm">
                    <div className="font-medium">
                      {assignment.note.title ? <bdi>{assignment.note.title}</bdi> : t('autoOrganizeUntitled')}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {assignment.folder && (
                        <span className="text-neutral flex items-center gap-1">
                          <Icon type="folder" size="small" />
                          <bdi>{assignment.folder}</bdi>
                        </span>
                      )}
                      {assignment.tags.map((tag) => (
                        <span key={tag} className="text-neutral flex items-center gap-0.5">
                          <Icon type="hashtag" size="small" />
                          <bdi>{tag}</bdi>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
})

const AutoOrganizeModal = ({ application, note, mode, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[36rem]">
      <AutoOrganizeModalContent application={application} note={note} mode={mode} close={close} />
    </ModalOverlay>
  )
}

export default observer(AutoOrganizeModal)
