/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { PhotoRecorder } from '@/Controllers/Moments/PhotoRecorder'
import type { ModalAction } from '../Modal/Modal'
import PhotoCaptureModal from './PhotoCaptureModal'
import VideoCaptureModal from './VideoCaptureModal'

jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, actions, children }: { title: string; actions: ModalAction[]; children: React.ReactNode }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions
        .filter((action) => !action.hidden)
        .map((action) => (
          <button key={action.type} onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </button>
        ))}
    </section>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const getUserMedia = jest.fn()
const releaseTrack = jest.fn()
const uploadNewFile = jest.fn()
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(async () => {
  jest.clearAllMocks()
  initializeI18n()
  await changeLanguage('en-US')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const track = { stop: releaseTrack, getSettings: () => ({ width: 640, height: 480 }) }
  getUserMedia.mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: async () => [
        { deviceId: 'camera-a', kind: 'videoinput', label: '' },
        { deviceId: 'camera-b', kind: 'videoinput', label: 'Studio camera' },
      ],
      getUserMedia,
    },
  })
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  URL.createObjectURL = jest.fn(() => 'blob:captured')
  URL.revokeObjectURL = jest.fn()
})

afterEach(async () => {
  await act(() => root.unmount())
  host.remove()
  jest.restoreAllMocks()
})

function button(label: string) {
  const match = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
  if (!match) {
    throw new Error('Missing capture action ' + label)
  }
  return match
}

async function rename(value: string) {
  const field = host.querySelector('input')!
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('keeps the active camera, captured photo URL and edited upload name on language change', async () => {
  jest
    .spyOn(PhotoRecorder.prototype, 'takePhoto')
    .mockResolvedValue(new File(['png'], 'first.png', { type: 'image/png' }))
  await act(() => root.render(<PhotoCaptureModal filesController={{ uploadNewFile } as never} close={jest.fn()} />))
  const preview = host.querySelector('video')
  expect(preview).not.toBeNull()
  await rename('équipe.png')
  await act(() => changeLanguage('pt-BR'))
  expect(host.querySelector('video')).toBe(preview)
  expect(host.textContent).toContain('Câmera (camera-a)')
  expect(host.querySelector('input')?.value).toBe('équipe.png')
  expect(getUserMedia).toHaveBeenCalledTimes(1)
  await act(() => button('Capturar').click())
  expect(host.querySelector('img')?.alt).toBe('Foto capturada')
  expect(releaseTrack).toHaveBeenCalledTimes(1)
  const image = host.querySelector('img')
  await act(() => changeLanguage('de'))
  expect(host.querySelector('img')).toBe(image)
  expect(image?.alt).toBe('Aufgenommenes Foto')
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
  await rename('最終.png')
  await act(() => button(i18n.t('common:upload')).click())
  expect(uploadNewFile.mock.calls[0][0]).toMatchObject({ name: '最終.png', type: 'image/png' })
  await act(() => button('Erneut versuchen').click())
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captured')
  expect(getUserMedia).toHaveBeenCalledTimes(2)
})

it('keeps recording and playback active as controls change language', async () => {
  const start = jest.fn()
  class TestRecorder {
    state = 'inactive'
    ondataavailable?: (event: { data: Blob }) => void
    start() {
      start()
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['webm'], { type: 'video/webm' }) })
    }
  }
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: TestRecorder })
  await act(() => root.render(<VideoCaptureModal filesController={{ uploadNewFile } as never} close={jest.fn()} />))
  await act(() => button('Record').click())
  await rename('clip.webm')
  await act(() => changeLanguage('fr'))
  expect(host.querySelector('[role="status"]')?.textContent).toBe(i18n.t('notes:audioRecorderRecording'))
  expect(start).toHaveBeenCalledTimes(1)
  expect(releaseTrack).not.toHaveBeenCalled()
  await act(() => button(i18n.t('notes:audioRecorderStop')).click())
  const player = host.querySelector<HTMLVideoElement>('video[controls]')
  expect(player?.getAttribute('aria-label')).toBe('Vidéo enregistrée')
  await act(() => changeLanguage('ja'))
  expect(host.querySelector('video[controls]')).toBe(player)
  expect(player?.getAttribute('aria-label')).toBe('録画した動画')
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
  expect(getUserMedia).toHaveBeenCalledTimes(1)
  await act(() => button(i18n.t('common:upload')).click())
  expect(uploadNewFile.mock.calls[0][0]).toMatchObject({ name: 'clip.webm', type: 'video/webm' })
})

it('retranslates a denied permission and retries only after an explicit click', async () => {
  getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
  await act(() => root.render(<PhotoCaptureModal filesController={{ uploadNewFile } as never} close={jest.fn()} />))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Allow camera access')
  await act(() => changeLanguage('pt-BR'))
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('Permita o acesso à câmera para tirar uma foto.')
  expect(button('Capturar').disabled).toBe(true)
  expect(getUserMedia).toHaveBeenCalledTimes(1)
  await act(() => button('Tentar de novo').click())
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(button('Capturar').disabled).toBe(false)
})

it('releases a camera granted after the dialog closes', async () => {
  let allow!: (stream: MediaStream) => void
  getUserMedia.mockImplementationOnce(
    () =>
      new Promise<MediaStream>((resolve) => {
        allow = resolve
      }),
  )
  await act(() => root.render(<PhotoCaptureModal filesController={{ uploadNewFile } as never} close={jest.fn()} />))
  expect(getUserMedia).toHaveBeenCalledTimes(1)
  await act(() => root.render(null))
  await act(async () => allow({ getTracks: () => [{ stop: releaseTrack }] } as unknown as MediaStream))
  expect(releaseTrack).toHaveBeenCalledTimes(1)
  expect(document.querySelector('video')).toBeNull()
})
