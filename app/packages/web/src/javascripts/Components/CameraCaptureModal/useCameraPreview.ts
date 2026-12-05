import { useEffect, useRef, useState } from 'react'

type CameraSession = {
  initialize(): Promise<void>
  finish(): void
  video: HTMLVideoElement
}

export function useCameraPreview<Session extends CameraSession>(
  makeSession: () => Session,
  active: boolean,
  permissionError: 'capturePhotoPermission' | 'captureVideoPermission',
) {
  const previewRef = useRef<HTMLDivElement>(null)
  const [recorder, setRecorder] = useState<Session>()
  const [error, setError] = useState<'capturePhotoPermission' | 'captureVideoPermission' | 'captureUnavailable'>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setRecorder(undefined)
    setError(undefined)
    if (!active) {
      return
    }

    const session = makeSession()
    let current = true
    void session
      .initialize()
      .then(() => {
        if (!current) {
          return
        }
        if (!session.video || !previewRef.current) {
          session.finish()
          setError('captureUnavailable')
          return
        }
        session.video.style.position = ''
        session.video.style.display = ''
        session.video.style.height = '100%'
        previewRef.current.append(session.video)
        setRecorder(session)
      })
      .catch((failure: unknown) => {
        session.finish()
        if (current) {
          const name = failure instanceof Error ? failure.name : undefined
          setError(name === 'NotAllowedError' || name === 'SecurityError' ? permissionError : 'captureUnavailable')
        }
      })
    return () => {
      current = false
      session.finish()
    }
  }, [active, attempt, makeSession, permissionError])

  return { previewRef, recorder, error, retry: () => setAttempt((value) => value + 1) }
}

export function useCaptureUrl(file?: File) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!file) {
      setUrl(undefined)
      return
    }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url
}
