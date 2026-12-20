import { Deferred } from '@standardrednotes/snjs'

export class VideoRecorder {
  public video!: HTMLVideoElement

  private finished = false
  private stream?: MediaStream
  private recorder!: MediaRecorder

  private dataReadyPromise = Deferred<File>()

  constructor(private fileName: string) {}

  public static async isSupported(): Promise<boolean> {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const hasCamera = devices.some((device) => device.kind === 'videoinput')
    return hasCamera
  }

  public async initialize() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    if (this.finished) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    this.stream = stream
    this.recorder = new MediaRecorder(this.stream)

    this.video = document.createElement('video')
    this.video.playsInline = true
    this.video.style.position = 'absolute'
    this.video.style.display = 'none'
    this.video.muted = true

    document.body.append(this.video)
    this.video.srcObject = this.stream

    await this.video.play()
  }

  public async startRecording(): Promise<void> {
    this.recorder.ondataavailable = this.onData
    this.recorder.start()
  }

  private onData = async (event: BlobEvent) => {
    /**
     * The recorded Blob goes straight into the File. It used to be round-tripped
     * through `URL.createObjectURL` + `fetch`, which copied the whole recording
     * for no reason, leaked the object URL, and made the recorder depend on CSP
     * `connect-src` admitting `blob:`.
     */
    const file = new File([event.data], this.fileName, { type: event.data.type || this.recorder.mimeType })

    this.dataReadyPromise.resolve(file)
  }

  public async stop(): Promise<File> {
    this.finish()
    return this.dataReadyPromise.promise
  }

  public finish() {
    this.finished = true
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop()
    }
    this.video?.pause()
    this.video?.remove()
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
  }
}
