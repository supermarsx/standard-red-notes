import { useEffect, useMemo, useRef, useState } from 'react'
import { ApplicationEvent, ContentType, VaultLockServiceEvent, type SNNote } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'
import { useApplication } from '@/Components/ApplicationProvider'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { compareForkBodies } from './forkChanges'
import { canMergeFork, listForkRelations, mergeForkSelection, readForkPair } from './noteFork'

const buttonClass =
  'border-border bg-default text-text hover:bg-contrast rounded border px-2 py-1 text-xs disabled:opacity-50'
const pageSize = 30

export function ForkManager({ note, close }: { note: SNNote; close: () => void }) {
  const { t } = useTranslation(['editor', 'common'])
  const application = useApplication()
  const [relations, setRelations] = useState(() => listForkRelations(application, note.uuid))
  const [pair, setPair] = useState<Awaited<ReturnType<typeof readForkPair>>>()
  const [selected, setSelected] = useState(new Set<number>())
  const [shown, setShown] = useState(pageSize)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const request = useRef(0)
  const pairRef = useRef(pair)
  pairRef.current = pair
  const user = useRef(application.sessions.getUser())

  useEffect(() => {
    const refresh = () => {
      if (application.sessions.getUser() !== user.current) {
        request.current++
        setRelations({ source: undefined, forks: [] })
        setPair(undefined)
        setBusy(false)
        return
      }
      const current = listForkRelations(application, note.uuid)
      setRelations(current)
      const snapshot = pairRef.current
      if (
        snapshot &&
        current.source?.uuid !== snapshot.source.uuid &&
        !current.forks.some((fork) => fork.uuid === snapshot.fork.uuid)
      ) {
        setPair(undefined)
        setSelected(new Set())
      }
    }
    const items = application.items.addObserver([ContentType.TYPES.Note], refresh)
    const lock = application.vaultLocks.addEventObserver((event) => {
      if (event === VaultLockServiceEvent.VaultLocked || event === VaultLockServiceEvent.VaultUnlocked) {
        refresh()
      }
    })
    const lifecycle = application.addEventObserver(async (event) => {
      if (event === ApplicationEvent.PreparingForSignOut || event === ApplicationEvent.SignedOut) {
        request.current++
        setRelations({ source: undefined, forks: [] })
        setPair(undefined)
        setSelected(new Set())
        setBusy(false)
        return
      }
      if (
        event === ApplicationEvent.UnprotectedSessionExpired ||
        event === ApplicationEvent.UnprotectedSessionBegan ||
        event === ApplicationEvent.KeyStatusChanged ||
        event === ApplicationEvent.SignedIn ||
        event === ApplicationEvent.MajorDataChange
      ) {
        refresh()
      }
    })
    return () => {
      request.current++
      items()
      lock()
      lifecycle()
    }
  }, [application, note.uuid])

  const comparison = useMemo(() => pair && compareForkBodies(pair.source, pair.fork), [pair])
  const source = pair && application.items.findItem<SNNote>(pair.source.uuid)
  const fork = pair && application.items.findItem<SNNote>(pair.fork.uuid)
  const canWrite = Boolean(source && fork && canMergeFork(application, source, fork))

  async function compare(sourceUuid: string, forkUuid: string) {
    const id = ++request.current
    setBusy(true)
    setError('')
    setSaved(false)
    setPair(undefined)
    setSelected(new Set())
    setShown(pageSize)
    try {
      const next = await readForkPair(application, sourceUuid, forkUuid)
      if (id !== request.current) {
        return
      }
      if (next) {
        setPair(next)
      } else {
        setError('forkCompareUnavailable')
      }
    } catch {
      if (id === request.current) {
        setError('forkCompareUnavailable')
      }
    } finally {
      if (id === request.current) {
        setBusy(false)
      }
    }
  }

  async function merge() {
    if (!pair || !selected.size || busy || !canWrite) {
      return
    }
    const id = ++request.current
    setBusy(true)
    setError('')
    try {
      const merged = await mergeForkSelection(application, pair, selected)
      if (id !== request.current) {
        return
      }
      if (merged) {
        setSelected(new Set())
        setPair(undefined)
        setSaved(true)
      } else {
        setPair(undefined)
        setError('forkMergeFailed')
      }
    } catch {
      if (id === request.current) {
        setError('forkMergeFailed')
      }
    } finally {
      if (id === request.current) {
        setBusy(false)
      }
    }
  }

  function open(target: SNNote) {
    const live = application.items.findItem<SNNote>(target.uuid)
    if (!live || !application.isAuthorizedToRenderItem(live)) {
      setError('forkCompareUnavailable')
      return
    }
    void application.itemListController
      .selectItem(target.uuid, true)
      .then(close)
      .catch(() => setError('forkCompareUnavailable'))
  }

  const rows = [
    ...(relations.source ? [{ item: relations.source, source: true }] : []),
    ...relations.forks.map((item) => ({ item, source: false })),
  ]

  return (
    <ModalOverlay isOpen close={close} aria-label={t('forkManage')}>
      <Modal
        title={t('forkManage')}
        close={close}
        actions={[
          { type: 'cancel', label: t('common:done'), onClick: close },
          ...(pair && canWrite && comparison?.changes.length
            ? [
                {
                  type: 'primary' as const,
                  label: t('forkApplySelected', { count: selected.size }),
                  disabled: !selected.size || busy,
                  onClick: () => void merge(),
                },
              ]
            : []),
        ]}
      >
        <div className="flex flex-col gap-3 p-4">
          {!rows.length && <p className="text-passive-1 text-sm">{t('forkNoRelations')}</p>}
          {rows.length > 0 && (
            <ul className="max-h-44 space-y-1 overflow-y-auto pe-1">
              {rows.map(({ item, source: isSource }) => (
                <li
                  key={item.uuid}
                  className="border-border flex flex-wrap items-center gap-2 rounded border p-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-passive-1 me-2 text-xs">
                      {t(isSource ? 'forkSourceLabel' : 'forkChildLabel')}
                    </span>
                    <bdi>{item.title || t('forkUntitled')}</bdi>
                  </span>
                  <button type="button" className={buttonClass} onClick={() => open(item)} disabled={busy}>
                    {t('forkOpenRelated')}
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => void compare(isSource ? item.uuid : note.uuid, isSource ? note.uuid : item.uuid)}
                  >
                    {t('forkCompare')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {busy && (
            <p role="status" className="text-sm">
              {t('forkWorking')}
            </p>
          )}
          {error && (
            <p role="alert" className="text-danger text-sm">
              {t(error)}
            </p>
          )}
          {saved && (
            <p role="status" className="text-success text-sm">
              {t('forkMergeSuccess')}
            </p>
          )}
          {pair && (
            <>
              <p className="text-sm">
                <strong>{t('forkSourceLabel')}</strong> <bdi>{pair.source.title || t('forkUntitled')}</bdi>
                {' · '}
                <strong>{t('forkChildLabel')}</strong> <bdi>{pair.fork.title || t('forkUntitled')}</bdi>
              </p>
              {!comparison ? (
                <p className="text-passive-1 text-sm">{t('forkComparisonUnsupported')}</p>
              ) : comparison.changes.length === 0 ? (
                <p className="text-passive-1 text-sm">{t('forkNoDifferences')}</p>
              ) : (
                <>
                  <p className="text-passive-1 text-xs">
                    {t(canWrite ? 'forkPickDifferences' : 'forkCompareReadOnly')}
                  </p>
                  <ol className="max-h-[42vh] space-y-2 overflow-auto pe-1">
                    {comparison.changes.slice(0, shown).map((change) => (
                      <li key={change.id} className="border-border space-y-1 rounded border p-2 text-sm">
                        {canWrite && (
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={selected.has(change.id)}
                              disabled={busy}
                              onChange={(event) => {
                                const checked = event.target.checked
                                setSelected((prior) => {
                                  const next = new Set(prior)
                                  if (checked) {
                                    next.add(change.id)
                                  } else {
                                    next.delete(change.id)
                                  }
                                  return next
                                })
                              }}
                            />
                            {t('forkSelectDifference', { number: change.id + 1 })}
                          </label>
                        )}
                        <div dir="auto" className="space-y-1 break-words whitespace-pre-wrap">
                          {change.before && (
                            <del className="bg-danger/10 text-danger block rounded p-1">{change.before}</del>
                          )}
                          {change.after && (
                            <ins className="bg-success/10 text-success block rounded p-1">{change.after}</ins>
                          )}
                        </div>
                        {change.before === change.after && (
                          <details>
                            <summary className="text-passive-1 cursor-pointer text-xs">
                              {t('forkStructuralDifference')}
                            </summary>
                            <pre className="overflow-auto text-xs break-all whitespace-pre-wrap">
                              <del className="text-danger block">{change.remove.join('\n')}</del>
                              <ins className="text-success block">{change.insert.join('\n')}</ins>
                            </pre>
                          </details>
                        )}
                      </li>
                    ))}
                  </ol>
                  {comparison.changes.length > shown && (
                    <button type="button" className={buttonClass} onClick={() => setShown(shown + pageSize)}>
                      {t('forkShowMore')}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </Modal>
    </ModalOverlay>
  )
}
