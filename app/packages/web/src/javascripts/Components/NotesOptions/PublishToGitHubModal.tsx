import { useCallback, useId, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { observer } from 'mobx-react-lite'
import { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import type githubPublishCopy from '@/Internationalization/Resources/en/githubPublish'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import {
  GitHubPublishOutcome,
  GitHubPublishError,
  noteToMarkdown,
  parseOwnerRepo,
  publishNoteToGitHub,
  sanitizeFileName,
  sanitizeRepoPath,
} from '@/Integrations/GitHubPublish'
import {
  clearRememberedToken,
  loadGitHubPublishSettings,
  loadRememberedToken,
  saveGitHubPublishSettings,
  saveRememberedToken,
} from '@/Integrations/GitHubPublishSettings'

type Props = {
  application: WebApplication
  note: SNNote
  isOpen: boolean
  close: () => void
}

const inputClass = 'rounded border border-border bg-default px-2 py-1.5 text-sm'

const publishErrorKeys = new Map<string, keyof typeof githubPublishCopy>([
  ['missing-token', 'githubPublishMissingToken'],
  ['invalid-owner', 'githubPublishRepositoryInvalid'],
  ['invalid-repo', 'githubPublishRepositoryInvalid'],
  ['invalid-path', 'githubPublishInvalidFilePath'],
  ['content-too-large', 'githubPublishTooLarge'],
  ['path-is-directory', 'githubPublishDirectoryPath'],
  ['bad-token', 'githubPublishBadToken'],
  ['forbidden', 'githubPublishForbidden'],
  ['repo-not-found', 'githubPublishNotFound'],
  ['conflict', 'githubPublishConflict'],
  ['unprocessable', 'githubPublishUnprocessable'],
  ['invalid-input', 'githubPublishFailed'],
  ['publish-failed', 'githubPublishFailed'],
  ['request-unconfirmed', 'githubPublishUnconfirmed'],
  ['preparation-failed', 'githubPublishPreparationFailed'],
])

const getFailureMessage = (t: TFunction<'notes'>, outcome: GitHubPublishError): string => {
  const key = publishErrorKeys.get(outcome.tag ?? '')
  if (key) {
    return t(key)
  }
  if ((outcome.tag === 'github-error' || !outcome.message) && outcome.status !== undefined) {
    return t('githubPublishHttpError', { status: outcome.status })
  }
  return outcome.message
    ? t('githubPublishFailureDetail', { detail: `\u2068${outcome.message}\u2069` })
    : t('githubPublishFailed')
}

const PublishToGitHubModalContent = observer(({ application, note, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation(['notes', 'common'])
  const fieldId = useId()
  const initialSettings = useMemo(() => loadGitHubPublishSettings(), [])

  const [repo, setRepo] = useState(initialSettings.repo)
  const [branch, setBranch] = useState(initialSettings.branch || 'main')
  const [pathPrefix, setPathPrefix] = useState(initialSettings.pathPrefix)
  // Keep the draft's proposed repository path stable across language switches.
  const [untitledFileStem] = useState(() => t('githubPublishUntitledFileStem'))
  const [fileName, setFileName] = useState(() => sanitizeFileName(note.title, untitledFileStem))
  const [message, setMessage] = useState('')
  const [token, setToken] = useState(() => (initialSettings.rememberToken ? loadRememberedToken() : ''))
  const [rememberToken, setRememberToken] = useState(initialSettings.rememberToken)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<GitHubPublishOutcome | null>(null)

  const parsedRepo = useMemo(() => parseOwnerRepo(repo), [repo])

  const effectivePath = useMemo(() => {
    const prefix = sanitizeRepoPath(pathPrefix)
    const name = sanitizeFileName(fileName, untitledFileStem)
    return prefix ? `${prefix}/${name}` : name
  }, [pathPrefix, fileName, untitledFileStem])

  const canSubmit = Boolean(parsedRepo) && token.trim().length > 0 && effectivePath.length > 0 && !submitting

  const onSubmit = useCallback(async () => {
    if (!parsedRepo) {
      return
    }
    setSubmitting(true)
    setResult(null)

    // Persist the non-secret conveniences regardless of outcome.
    saveGitHubPublishSettings({
      repo,
      branch: branch.trim() || 'main',
      pathPrefix,
      rememberToken,
    })
    // Honor the PAT opt-in: store it only when remembered, otherwise wipe it.
    if (rememberToken) {
      saveRememberedToken(token)
    } else {
      clearRememberedToken()
    }

    const commitMessage = message.trim() || t('githubPublishCommitExample', { path: effectivePath })
    let outcome: GitHubPublishOutcome
    try {
      const { markdown } = await noteToMarkdown(application, note)

      outcome = await publishNoteToGitHub(application, {
        token: token.trim(),
        owner: parsedRepo.owner,
        repo: parsedRepo.repo,
        branch: branch.trim() || 'main',
        path: effectivePath,
        message: commitMessage,
        content: markdown,
      })
    } catch {
      outcome = { ok: false, tag: 'preparation-failed' }
    } finally {
      setSubmitting(false)
    }
    setResult(outcome)
    addLocalizedToast({ type: outcome.ok ? ToastType.Success : ToastType.Error }, () => ({
      message: outcome.ok
        ? i18n.t(outcome.created ? 'notes:githubPublishCreated' : 'notes:githubPublishUpdated')
        : getFailureMessage(i18n.getFixedT(null, 'notes'), outcome),
    }))
  }, [application, note, parsedRepo, repo, branch, pathPrefix, effectivePath, message, token, rememberToken, t])

  return (
    <Modal
      title={t('githubPublishTitle')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t(result?.ok ? 'common:close' : 'common:cancel'),
          type: 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
        {
          label: t(submitting ? 'githubPublishSubmitting' : 'githubPublishAction'),
          type: 'primary',
          onClick: () => void onSubmit(),
          disabled: !canSubmit,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {/* Prominent privacy/security disclosure — same callout style as Shares / AppPasswords. */}
        <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
          <div className="text-warning font-semibold">{t('githubPublishPrivacyTitle')}</div>
          <p className="mt-1">{t('githubPublishPrivacyDescription')}</p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor={`${fieldId}-repo`}>
            {t('githubPublishRepository')}
          </label>
          <input
            className={inputClass}
            id={`${fieldId}-repo`}
            dir="ltr"
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
            placeholder="owner/repo"
            autoComplete="off"
          />
          {repo.trim().length > 0 && !parsedRepo && (
            <span className="text-danger text-xs" role="alert">
              {t('githubPublishRepositoryInvalid')}
            </span>
          )}
        </div>

        <div className="flex gap-3">
          <div className="flex flex-1 flex-col gap-1">
            <label className="text-sm font-semibold" htmlFor={`${fieldId}-branch`}>
              {t('githubPublishBranch')}
            </label>
            <input
              className={inputClass}
              id={`${fieldId}-branch`}
              dir="auto"
              value={branch}
              onChange={(event) => setBranch(event.target.value)}
              placeholder="main"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <label className="text-sm font-semibold" htmlFor={`${fieldId}-folder`}>
              {t('githubPublishFolder')}
            </label>
            <input
              className={inputClass}
              id={`${fieldId}-folder`}
              dir="auto"
              value={pathPrefix}
              onChange={(event) => setPathPrefix(event.target.value)}
              placeholder={t('githubPublishFolderExample')}
              autoComplete="off"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor={`${fieldId}-filename`}>
            {t('githubPublishFilename')}
          </label>
          <input
            className={inputClass}
            id={`${fieldId}-filename`}
            dir="auto"
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
            placeholder={t('githubPublishFilenameExample')}
            autoComplete="off"
          />
          <span className="text-passive-0 text-xs">
            <Trans
              t={t}
              i18nKey="githubPublishPathPreview"
              components={{ path: <strong dir="auto">{effectivePath}</strong> }}
            />
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor={`${fieldId}-message`}>
            {t('githubPublishCommitMessage')}
          </label>
          <input
            className={inputClass}
            id={`${fieldId}-message`}
            dir="auto"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t('githubPublishCommitExample', { path: `\u2068${effectivePath}\u2069` })}
            autoComplete="off"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold" htmlFor={`${fieldId}-token`}>
            {t('githubPublishToken')}
          </label>
          <input
            className={inputClass}
            id={`${fieldId}-token`}
            dir="ltr"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder={t('githubPublishTokenExample')}
            autoComplete="off"
          />
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rememberToken}
              onChange={(event) => setRememberToken(event.target.checked)}
            />
            {t('githubPublishRememberToken')}
          </label>
          <span className="text-passive-0 text-xs">{t('githubPublishTokenHelp')}</span>
        </div>

        {result && result.ok && (
          <div className="border-border bg-contrast rounded border p-3 text-sm" role="status">
            <Trans
              t={t}
              i18nKey={result.created ? 'githubPublishCreatedAt' : 'githubPublishUpdatedAt'}
              components={{
                path: result.contentUrl ? (
                  <a className="text-info hover:underline" href={result.contentUrl} target="_blank" rel="noreferrer">
                    <bdi>{result.path}</bdi>
                  </a>
                ) : (
                  <strong dir="auto">{result.path}</strong>
                ),
              }}
            />
            {result.commitUrl && (
              <>
                {' · '}
                <a className="text-info hover:underline" href={result.commitUrl} target="_blank" rel="noreferrer">
                  {t('githubPublishViewCommit')}
                </a>
              </>
            )}
          </div>
        )}
        {result && !result.ok && (
          <p className="text-danger text-sm" role="alert">
            {getFailureMessage(t, result)}
          </p>
        )}
      </div>
    </Modal>
  )
})

const PublishToGitHubModal = ({ application, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[36rem]">
      <PublishToGitHubModalContent application={application} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(PublishToGitHubModal)
