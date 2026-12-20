import { useCallback, useId, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { Trans, useTranslation } from 'react-i18next'
import { NoteType, SNNote, isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { DEFAULT_LOCALE } from '@/Internationalization/Locales'
import { fallbackCopyTextToClipboard } from '@/Utils/copyTextToClipboard'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import { encryptShare, SharedNotePayload } from '../SharedView/shareCrypto'
import { createApplicationShareAssetSource, inlineShareAssets, ShareAssetOmission } from '../SharedView/shareAssets'
import { SHARE_ATTACHMENT_MESSAGES, sharedAttachmentPlaceholder } from '../SharedView/sharedAttachmentCopy'

type Props = {
  application: WebApplication
  note: SNNote
  isOpen: boolean
  close: () => void
}

function createErrorKey(status: number, message: string | undefined): string {
  if (status === 401) {
    return 'shareLinkSignIn'
  }
  if (status === 403) {
    return 'shareLinkPolicyBlocked'
  }
  if (status === 413) {
    return 'shareLinkPayloadTooLarge'
  }
  if (status === 400 && message === 'Could not create share: view expiry minutes must be a positive integer.') {
    return 'shareLinkMinutesInvalid'
  }
  return 'shareLinkCreateFailed'
}

/**
 * Copy the share link and report whether it ACTUALLY reached the clipboard.
 *
 * `navigator.clipboard` exists only in a secure context. The previous code wrote
 * `await navigator?.clipboard?.writeText(link)` — optional chaining, so where the
 * Clipboard API is absent the whole expression short-circuits to `undefined`,
 * nothing throws, and the `catch` that was meant to report the failure never
 * runs. Measured in Chrome with `navigator.clipboard` deleted: the modal said
 * "Share link copied to clipboard." and the panel repeated the claim, having
 * copied nothing at all.
 *
 * So presence is checked explicitly, and the shared `execCommand`-based fallback
 * (which needs no Clipboard API and mounts its own detached textarea, so it also
 * works before the link field has rendered) is tried before giving up.
 */
const copyShareLink = async (link: string): Promise<boolean> => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(link)
      return true
    } catch {
      // Permission denied / not focused: fall through to the fallback below.
    }
  }

  return fallbackCopyTextToClipboard(link)
}

const ShareLinkModalContent = observer(({ application, note, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation('sharing')
  const expiryInputId = useId()
  const [oneTimeView, setOneTimeView] = useState(false)
  const [useExpiry, setUseExpiry] = useState(false)
  const [expiryMinutes, setExpiryMinutes] = useState('15')
  const [submitting, setSubmitting] = useState(false)
  const [createdLink, setCreatedLink] = useState<string | null>(null)
  // What actually travelled with the link. A share that quietly dropped an
  // image leaves the author believing the reader can see it, so the counts and
  // the per-file reasons are reported here as well as on the reader's page.
  const [assetReport, setAssetReport] = useState<{ inlined: number; omitted: ShareAssetOmission[] } | null>(null)
  // Whether the link genuinely reached the clipboard. The panel below used to
  // assert it unconditionally, which is false whenever the copy did not happen.
  const [copied, setCopied] = useState(false)

  const parsedMinutes = Number(expiryMinutes)
  const expiryValid = !useExpiry || (Number.isInteger(parsedMinutes) && parsedMinutes > 0)

  const onCreate = useCallback(async () => {
    setSubmitting(true)
    try {
      // A share link has no session, so an embedded file's bytes are
      // unreachable from the reader's browser (both `/v1/files` and the
      // valet-token mint answer 401 without one) and its key was never in the
      // envelope. Inline the images HERE, while the owner still holds both, and
      // leave a visible placeholder for anything that could not come along.
      const language = i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LOCALE
      const shareCopy = i18n.getFixedT(language, 'sharing')
      const assets = await inlineShareAssets(
        note.text,
        createApplicationShareAssetSource(application),
        ({ name, reason }, sizeBytes) =>
          sharedAttachmentPlaceholder({ fileName: name, reason, sizeBytes }, language, shareCopy).text,
      )
      setAssetReport({ inlined: assets.inlined, omitted: assets.omitted })

      // Say WHICH kind of note this is. Without it the reader's viewer has only
      // the text to go on, so a plaintext note was markdown-interpreted (a
      // literal `*` came out italic), a legacy rich-text note had its markup
      // printed as text, and a code note was reflowed into a paragraph. The
      // vocabulary is `NoteType`'s own string values, which is what
      // `resolveSharedNoteFormat` keys on.
      //
      // It is a DISAMBIGUATOR, never a gate: a Super note is recognised from its
      // own bytes (`looksLikeSuperText`), so every link created before this field
      // existed still renders through the Super editor, and `JSON.stringify`
      // omits an `undefined` `noteType` entirely rather than writing a null the
      // viewer would have to special-case.
      //
      // Typed here rather than on `SharedNotePayload` because `shareCrypto.ts` is
      // the shared envelope module: the viewer already reads this field
      // structurally (`SharedView.sharedNoteType`) and tolerates its absence, so
      // neither side needs the envelope type widened to carry it.
      const payload: SharedNotePayload & { noteType?: NoteType } = {
        kind: 'note',
        title: note.title,
        text: assets.text,
        noteType: note.noteType,
      }

      const { encryptedPayload, keyHex } = await encryptShare(payload)

      const viewExpiresMinutes = useExpiry ? parsedMinutes : null

      const response = await application.legacyApi.createShare({
        type: 'note',
        encryptedPayload,
        oneTimeView,
        viewExpiresMinutes,
      })

      if (isErrorResponse(response)) {
        const data = response.data as { error?: { message?: string } } | undefined
        const key = createErrorKey(response.status, data?.error?.message)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`sharing:${key}`) }))
        return
      }

      const shareId = (response as { data?: { shareId?: string } }).data?.shareId
      if (!shareId) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('sharing:shareLinkMissingResponse') }))
        return
      }

      // The key lives only in the URL fragment and is never sent to the server.
      const link = `${window.location.origin}/?shared=${shareId}#${keyHex}`
      setCreatedLink(link)

      const didCopy = await copyShareLink(link)
      setCopied(didCopy)
      addLocalizedToast({ type: didCopy ? ToastType.Success : ToastType.Regular }, () => ({
        message: i18n.t(didCopy ? 'sharing:copiedToClipboard' : 'sharing:shareLinkManualCopy'),
      }))
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('sharing:shareLinkCreateFailed') }))
    } finally {
      setSubmitting(false)
    }
  }, [application, note, oneTimeView, useExpiry, parsedMinutes])

  return (
    <Modal
      title={t('notes:createShareLink')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t(createdLink ? 'common:done' : 'common:cancel'),
          type: createdLink ? 'primary' : 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
        ...(createdLink
          ? []
          : [
              {
                label: t(submitting ? 'shareLinkCreating' : 'shareLinkCreate'),
                type: 'primary' as const,
                onClick: () => void onCreate(),
                disabled: submitting || !expiryValid,
                mobileSlot: 'right' as const,
              },
            ]),
      ]}
    >
      <div className="flex flex-col gap-4">
        {!createdLink && (
          <>
            <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
              <div className="text-warning font-semibold">{t('linkWarningTitle')}</div>
              <p className="mt-1">{t('shareLinkReadOnlyWarning')}</p>
              <p className="mt-1">
                <Trans t={t} i18nKey="shareLinkAssetWarning" components={{ strong: <strong /> }} />
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={oneTimeView}
                onChange={(event) => setOneTimeView(event.target.checked)}
              />
              <span className="flex flex-col">
                <span className="font-semibold">{t('shareLinkSingleUse')}</span>
                <span className="text-passive-0 text-xs">
                  {t(useExpiry ? 'shareLinkSingleUseWithExpiry' : 'shareLinkSingleUseDescription')}
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={useExpiry}
                onChange={(event) => setUseExpiry(event.target.checked)}
              />
              <span className="flex flex-col">
                <span className="font-semibold">{t('shareLinkExpiry')}</span>
                <span className="text-passive-0 text-xs">{t('shareLinkExpiryDescription')}</span>
              </span>
            </label>

            {useExpiry && (
              <div className="ms-6 flex flex-col gap-1">
                <label className="text-sm font-semibold" htmlFor={expiryInputId}>
                  {t('shareLinkMinutes')}
                </label>
                <input
                  id={expiryInputId}
                  type="number"
                  min={1}
                  step={1}
                  className="border-border bg-default w-32 rounded border px-2 py-1.5 text-sm"
                  value={expiryMinutes}
                  onChange={(event) => setExpiryMinutes(event.target.value)}
                />
                {!expiryValid && <span className="text-danger text-xs">{t('shareLinkMinutesInvalid')}</span>}
              </div>
            )}
          </>
        )}

        {createdLink && assetReport !== null && (assetReport.inlined > 0 || assetReport.omitted.length > 0) && (
          <div
            className="border-border rounded border border-solid p-3 text-xs"
            data-share-asset-report={`${assetReport.inlined}/${assetReport.omitted.length}`}
          >
            <div className="font-semibold">
              {t('shareLinkAssetCounts', { included: assetReport.inlined, omitted: assetReport.omitted.length })}
            </div>
            {assetReport.omitted.length > 0 && (
              <ul className="mt-1 list-disc ps-5">
                {assetReport.omitted.map((omission, index) => (
                  <li key={`${omission.fileUuid}-${index}`}>
                    {t(SHARE_ATTACHMENT_MESSAGES[omission.reason], { name: omission.name || t('shareLinkAttachment') })}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {createdLink && (
          <div className="flex flex-col gap-2">
            <div className="text-sm">
              <p>{t('shareLinkReady')}</p>
              {useExpiry ? (
                <p>{t('linkExpires', { count: parsedMinutes })}</p>
              ) : (
                oneTimeView && <p>{t('shareLinkSingleUseDescription')}</p>
              )}
            </div>
            <textarea
              readOnly
              dir="ltr"
              aria-label={t('shareLinkUrl')}
              className="border-border bg-contrast h-24 w-full resize-none rounded border p-2 text-xs"
              value={createdLink}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              className="border-border bg-default hover:bg-contrast self-start rounded border px-3 py-1.5 text-sm"
              onClick={() => {
                void copyShareLink(createdLink).then((didCopy) => {
                  setCopied(didCopy)
                  addLocalizedToast({ type: didCopy ? ToastType.Success : ToastType.Error }, () => ({
                    message: i18n.t(didCopy ? 'sharing:copiedToClipboard' : 'sharing:shareLinkManualCopy'),
                  }))
                })
              }}
            >
              {t('shareLinkCopy')}
            </button>
            <div className="text-passive-0 text-xs">
              <p role="status">{t(copied ? 'copiedToClipboard' : 'shareLinkManualCopy')}</p>
              <p>
                <Trans t={t} i18nKey="shareLinkKeyWarning" components={{ code: <code /> }} />
              </p>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
})

const ShareLinkModal = ({ application, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[34rem]">
      <ShareLinkModalContent application={application} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(ShareLinkModal)
