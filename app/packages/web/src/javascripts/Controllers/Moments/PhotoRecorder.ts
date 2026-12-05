import { decodeDataUrlBytes } from '@/Components/FilePreview/fetchBoundedSourceBytes'
import { MAX_LOCAL_FILE_SIZE } from '@/Constants/Constants'

export class PhotoRecorder {
  public video!: HTMLVideoElement
  public devices!: MediaDeviceInfo[]
  public selectedDevice!: MediaDeviceInfo

  private canvas?: HTMLCanvasElement
  private width!: number
  private height!: number
  private stream?: MediaStream
  private deviceRequest = 0
  private finished = false

  public static async isSupported(): Promise<boolean> {
    if (!navigator.mediaDevices) {
      return false
    }
    const devices = await navigator.mediaDevices.enumerateDevices()
    const hasCamera = devices.some((device) => device.kind === 'videoinput')
    return hasCamera
  }

  public async setDevice(deviceId: string) {
    const device = this.devices.find((entry) => entry.deviceId === deviceId)
    if (!device || this.finished) {
      return
    }
    const request = ++this.deviceRequest
    const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId }, audio: false })
    if (this.finished || request !== this.deviceRequest) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    this.stream?.getTracks().forEach((track) => track.stop())
    this.selectedDevice = device
    this.stream = stream
    this.video.srcObject = stream
    await this.video.play()
    if (this.finished || request !== this.deviceRequest) {
      return
    }
    const settings = stream.getVideoTracks()[0].getSettings()
    this.width = settings.width ?? 1280
    this.height = settings.height ?? 720
    this.canvas!.width = this.width
    this.canvas!.height = this.height
  }

  public async initialize() {
    this.devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput')
    if (this.finished || this.devices.length === 0) {
      return
    }
    this.video = document.createElement('video')
    this.video.playsInline = true
    this.video.style.position = 'absolute'
    this.video.style.display = 'none'
    this.video.oncontextmenu = (e) => e.preventDefault()

    this.canvas = document.createElement('canvas')

    document.body.append(this.video)
    await this.setDevice(this.devices[0].deviceId)
  }

  public async takePhoto(fileName: string): Promise<File | undefined> {
    if (!this.canvas) {
      return undefined
    }

    const context = this.canvas.getContext('2d')
    context?.drawImage(this.video, 0, 0, this.width, this.height)
    const dataUrl = this.canvas.toDataURL('image/png')

    const isFailedImage = dataUrl.length < 100000

    if (isFailedImage) {
      return undefined
    }

    /**
     * Decoded in-process, never `fetch`ed. `fetch('data:…')` is governed by CSP
     * `connect-src`, which this app's policy does not open to `data:` (a blocked
     * data: fetch dumps the whole payload into the violation report). The bytes
     * are already here; there is nothing to request.
     */
    const bytes = decodeDataUrlBytes(dataUrl, MAX_LOCAL_FILE_SIZE)
    const file = new File([bytes as BlobPart], fileName, { type: 'image/png' })
    bytes.fill(0)
    return file
  }

  public finish() {
    this.finished = true
    this.video?.pause()
    this.video?.remove()
    this.canvas?.remove()
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
  }
}
