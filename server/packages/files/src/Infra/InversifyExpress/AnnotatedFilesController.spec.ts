import 'reflect-metadata'

import { ValetTokenOperation } from '@standardrednotes/security'
import { results } from 'inversify-express-utils'
const { BadRequestErrorMessageResult } = results
import { Result } from '@standardrednotes/domain-core'
import { Logger } from 'winston'
import { Request, Response } from 'express'
import { Writable, Readable } from 'stream'

import { CreateUploadSession } from '../../Domain/UseCase/CreateUploadSession/CreateUploadSession'
import { FinishUploadSession } from '../../Domain/UseCase/FinishUploadSession/FinishUploadSession'
import { StreamDownloadFile } from '../../Domain/UseCase/StreamDownloadFile/StreamDownloadFile'
import { UploadFileChunk } from '../../Domain/UseCase/UploadFileChunk/UploadFileChunk'
import { AnnotatedFilesController } from './AnnotatedFilesController'
import { GetFileMetadata } from '../../Domain/UseCase/GetFileMetadata/GetFileMetadata'
import { RemoveFile } from '../../Domain/UseCase/RemoveFile/RemoveFile'

describe('AnnotatedFilesController', () => {
  let uploadFileChunk: UploadFileChunk
  let createUploadSession: CreateUploadSession
  let finishUploadSession: FinishUploadSession
  let streamDownloadFile: StreamDownloadFile
  let getFileMetadata: GetFileMetadata
  let removeFile: RemoveFile
  let request: Request
  let response: Response
  let readStream: Readable
  const maxChunkBytes = 100_000
  const fileDownloadDeadlineMs = 30_000
  let logger: Logger

  const createController = () =>
    new AnnotatedFilesController(
      uploadFileChunk,
      createUploadSession,
      finishUploadSession,
      streamDownloadFile,
      getFileMetadata,
      removeFile,
      maxChunkBytes,
      fileDownloadDeadlineMs,
      logger,
    )

  const expectJsonError = (result: unknown, statusCode: number, message: string) => {
    expect(result).toBeInstanceOf(results.JsonResult)
    expect(result).toEqual(expect.objectContaining({ statusCode }))
    expect((result as results.JsonResult).json).toEqual({ error: expect.objectContaining({ message }) })
  }

  beforeEach(() => {
    logger = {} as jest.Mocked<Logger>
    logger.error = jest.fn()
    logger.warn = jest.fn()

    readStream = {} as jest.Mocked<Readable>
    readStream.pipe = jest.fn().mockReturnValue(new Writable())
    readStream.once = jest.fn().mockReturnThis()
    readStream.removeListener = jest.fn().mockReturnThis()
    readStream.destroy = jest.fn().mockReturnThis()

    streamDownloadFile = {} as jest.Mocked<StreamDownloadFile>
    streamDownloadFile.execute = jest.fn().mockReturnValue({ success: true, readStream })

    uploadFileChunk = {} as jest.Mocked<UploadFileChunk>
    uploadFileChunk.execute = jest.fn().mockReturnValue({ success: true })

    createUploadSession = {} as jest.Mocked<CreateUploadSession>
    createUploadSession.execute = jest.fn().mockReturnValue({ success: true, uploadId: '123' })

    finishUploadSession = {} as jest.Mocked<FinishUploadSession>
    finishUploadSession.execute = jest.fn().mockReturnValue(Result.ok())

    getFileMetadata = {} as jest.Mocked<GetFileMetadata>
    getFileMetadata.execute = jest.fn().mockReturnValue(Result.ok(555_555))

    removeFile = {} as jest.Mocked<RemoveFile>
    removeFile.execute = jest.fn().mockReturnValue(Result.ok())

    request = {
      body: {},
      headers: {},
    } as jest.Mocked<Request>
    request.once = jest.fn().mockReturnThis()
    request.removeListener = jest.fn().mockReturnThis()
    response = {
      locals: {},
    } as jest.Mocked<Response>
    response.locals.userUuid = '1-2-3'
    response.locals.permittedResources = [
      {
        remoteIdentifier: '2-3-4',
        unencryptedFileSize: 123,
      },
    ]
    response.writeHead = jest.fn()
    response.once = jest.fn().mockReturnThis()
    response.removeListener = jest.fn().mockReturnThis()
    response.setHeader = jest.fn().mockReturnThis()
    response.destroy = jest.fn().mockReturnThis()
    response.end = jest.fn().mockReturnValue(new Writable())
  })

  it('should return a writable stream upon file download', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['range'] = 'bytes=0-'

    const result = (await createController().download(request, response)) as () => Writable

    expect(response.writeHead).toHaveBeenCalledWith(206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': 100000,
      'Content-Range': 'bytes 0-99999/555555',
      'Content-Type': 'application/octet-stream',
    })

    expect(result()).toBeInstanceOf(Writable)
  })

  it('should not allow download on invalid operation in the valet token', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    request.headers['range'] = 'bytes=0-'

    const result = await createController().download(request, response)

    expectJsonError(result, 400, 'Not permitted for this operation')
  })

  it('attaches an error handler that destroys the response without throwing on a mid-transfer stream error', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=0-'

    const result = (await createController().download(request, response)) as () => Writable

    // Invoking the returned pipe function must register the 'error' listener.
    expect(() => result()).not.toThrow()
    expect(readStream.once).toHaveBeenCalledWith('error', expect.any(Function))

    // Simulate the storage stream erroring mid-transfer.
    const onCalls = (readStream.once as jest.Mock).mock.calls
    const errorHandler = onCalls.find((call) => call[0] === 'error')[1]
    expect(() => errorHandler(new Error('S3 stream blew up'))).not.toThrow()

    expect(logger.error).toHaveBeenCalled()
    expect(readStream.destroy).toHaveBeenCalled()
    expect(response.destroy).toHaveBeenCalled()
  })

  it('destroys the read stream when the client disconnects (response close)', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=0-'

    const result = (await createController().download(request, response)) as () => Writable
    result()

    const closeCall = (response.once as jest.Mock).mock.calls.find((call) => call[0] === 'close')
    expect(closeCall).toBeDefined()
    closeCall[1]()
    expect(readStream.destroy).toHaveBeenCalled()
  })

  it('responds 416 with a Content-Range and does not send a 206 for an out-of-bounds range', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    // fileSize is 555_555, so a start beyond the file is unsatisfiable.
    request.headers['range'] = 'bytes=999999999-'

    const result = (await createController().download(request, response)) as () => Writable
    // Invoking the returned function ends the (already-headed) 416 response.
    result()

    expect(response.writeHead).toHaveBeenCalledWith(416, {
      'Content-Range': 'bytes */555555',
      'Accept-Ranges': 'bytes',
      'Content-Type': 'application/octet-stream',
    })
    expect(response.end).toHaveBeenCalled()
    expect(response.writeHead).not.toHaveBeenCalledWith(206, expect.anything())
    // The storage stream must never be opened for an invalid range.
    expect(streamDownloadFile.execute).not.toHaveBeenCalled()
  })

  it('responds 416 for a malformed range header', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'not-a-range'

    await createController().download(request, response)

    expect(response.writeHead).toHaveBeenCalledWith(416, expect.objectContaining({ 'Content-Range': 'bytes */555555' }))
    expect(streamDownloadFile.execute).not.toHaveBeenCalled()
  })

  it('honors an explicit range end', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=10-19'

    await createController().download(request, response)

    expect(streamDownloadFile.execute).toHaveBeenCalledWith(expect.objectContaining({ startRange: 10, endRange: 19 }))
  })

  it('responds 416 when the explicit range end precedes its start', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=10-9'

    const result = (await createController().download(request, response)) as () => Writable
    result()

    expect(response.writeHead).toHaveBeenCalledWith(416, expect.objectContaining({ 'Content-Range': 'bytes */555555' }))
    expect(streamDownloadFile.execute).not.toHaveBeenCalled()
  })

  it('should return proper byte range on consecutive calls', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['range'] = 'bytes=0-'
    ;(await createController().download(request, response)) as () => Writable

    request.headers['range'] = 'bytes=100000-'
    ;(await createController().download(request, response)) as () => Writable

    expect(response.writeHead).toHaveBeenNthCalledWith(1, 206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': 100000,
      'Content-Range': 'bytes 0-99999/555555',
      'Content-Type': 'application/octet-stream',
    })

    expect(response.writeHead).toHaveBeenNthCalledWith(2, 206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': 100000,
      'Content-Range': 'bytes 100000-199999/555555',
      'Content-Type': 'application/octet-stream',
    })
  })

  it('should return a writable stream with custom chunk size', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['x-chunk-size'] = '50000'
    request.headers['range'] = 'bytes=0-'

    const result = (await createController().download(request, response)) as () => Writable

    expect(response.writeHead).toHaveBeenCalledWith(206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': 50000,
      'Content-Range': 'bytes 0-49999/555555',
      'Content-Type': 'application/octet-stream',
    })

    expect(result()).toBeInstanceOf(Writable)
  })

  it('should default to maximum chunk size if custom chunk size is too large', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['x-chunk-size'] = '200000'
    request.headers['range'] = 'bytes=0-'

    const result = (await createController().download(request, response)) as () => Writable

    expect(response.writeHead).toHaveBeenCalledWith(206, {
      'Accept-Ranges': 'bytes',
      'Content-Length': 100000,
      'Content-Range': 'bytes 0-99999/555555',
      'Content-Type': 'application/octet-stream',
    })

    expect(result()).toBeInstanceOf(Writable)
  })

  it('should not return a writable stream if bytes range is not provided', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    const httpResponse = await createController().download(request, response)

    expectJsonError(httpResponse, 400, 'File download requires range header to be set.')
  })

  it.each([
    ['Encrypted file data was not found on this server.', 404],
    ['Encrypted file storage is temporarily unavailable.', 503],
  ])('maps a metadata failure to its public download contract', async (message, statusCode) => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['range'] = 'bytes=0-'

    getFileMetadata.execute = jest.fn().mockReturnValue(Result.fail(message))

    const httpResponse = await createController().download(request, response)

    expectJsonError(httpResponse, statusCode, message)
    if (statusCode === 503) {
      expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '1')
    }
  })

  it('should not return a writable stream if creating download stream fails', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    request.headers['range'] = 'bytes=0-'

    streamDownloadFile.execute = jest.fn().mockReturnValue({ success: false, message: 'error' })

    const httpResponse = await createController().download(request, response)

    expectJsonError(httpResponse, 503, 'Encrypted file storage is temporarily unavailable.')
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '1')
  })

  it('closes without success headers when the client disconnects at the stream-acquisition handoff', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=0-'
    streamDownloadFile.execute = jest.fn().mockImplementation(({ abortSignal }) => {
      const originalRemoveEventListener = abortSignal.removeEventListener.bind(abortSignal)
      jest.spyOn(abortSignal, 'removeEventListener').mockImplementation((type, listener, options) => {
        originalRemoveEventListener(type, listener, options)
        const disconnect = (request.once as jest.Mock).mock.calls.find(
          ([event]) => event === 'aborted',
        )[1] as () => void
        disconnect()
      })
      return { success: true, readStream }
    })

    const closedResponse = (await createController().download(request, response)) as () => Writable

    expect(response.writeHead).not.toHaveBeenCalled()
    expect(readStream.destroy).toHaveBeenCalled()
    expect(closedResponse()).toBe(response)
  })

  it('destroys an already-headed response when download preparation rejects', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=0-'
    const failure = new Error('metadata failed after headers')
    Object.assign(response, { headersSent: true })
    getFileMetadata.execute = jest.fn().mockRejectedValue(failure)

    const closedResponse = (await createController().download(request, response)) as () => Writable

    expect(response.destroy).toHaveBeenCalledWith(failure)
    expect(closedResponse()).toBe(response)
  })

  it('returns a retryable storage error for an unexpected preparation rejection', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read
    request.headers['range'] = 'bytes=0-'
    getFileMetadata.execute = jest.fn().mockRejectedValue('metadata backend failed')

    const httpResponse = await createController().download(request, response)

    expectJsonError(httpResponse, 503, 'Encrypted file storage is temporarily unavailable.')
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '1')
    expect(logger.error).toHaveBeenCalledWith('File download preparation failed.', expect.any(Object))
  })

  it('should create an upload session', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    await createController().startUpload(request, response)

    expect(createUploadSession.execute).toHaveBeenCalledWith({
      resourceRemoteIdentifier: '2-3-4',
      ownerUuid: '1-2-3',
    })
  })

  it('should not create an upload session on invalid operation in the valet token', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    const result = await createController().startUpload(request, response)

    expect(result).toBeInstanceOf(BadRequestErrorMessageResult)
  })

  it('should return bad request if upload session could not be created', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    createUploadSession.execute = jest.fn().mockReturnValue({ success: false })

    const httpResponse = await createController().startUpload(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should finish an upload session', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    await createController().finishUpload(request, response)

    expect(finishUploadSession.execute).toHaveBeenCalledWith({
      resourceRemoteIdentifier: '2-3-4',
      userUuid: '1-2-3',
    })
  })

  it('should not finish an upload session on invalid operation in the valet token', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    const result = await createController().finishUpload(request, response)

    expect(result).toBeInstanceOf(BadRequestErrorMessageResult)
  })

  it('should return bad request if upload session could not be finished', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    finishUploadSession.execute = jest.fn().mockReturnValue(Result.fail('Oops'))

    const httpResponse = await createController().finishUpload(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should remove a file', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Delete

    await createController().remove(request, response)

    expect(removeFile.execute).toHaveBeenCalledWith({
      userInput: {
        resourceRemoteIdentifier: '2-3-4',
        userUuid: '1-2-3',
      },
    })
  })

  it('should report a real removal without the already-absent flag', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Delete

    removeFile.execute = jest.fn().mockResolvedValue(Result.ok('removed'))

    const httpResponse = await createController().remove(request, response)

    expect((httpResponse as results.JsonResult).json).toEqual({
      success: true,
      alreadyAbsent: false,
      message: 'File removed successfully',
    })
  })

  it('should report success and flag already-absent when storage had nothing to remove', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Delete

    removeFile.execute = jest.fn().mockResolvedValue(Result.ok('already-absent'))

    const httpResponse = await createController().remove(request, response)

    expect((httpResponse as results.JsonResult).json).toEqual({
      success: true,
      alreadyAbsent: true,
      message: 'File was already absent from storage',
    })
  })

  it('should return bad request if file removal could not be completed', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Delete

    removeFile.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const httpResponse = await createController().remove(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should return bad request if file removal is not permitted on valet token', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    const httpResponse = await createController().remove(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should upload a chunk to an upload session', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    request.headers['x-chunk-id'] = '2'
    request.body = Buffer.from([123])

    await createController().uploadChunk(request, response)

    expect(uploadFileChunk.execute).toHaveBeenCalledWith({
      chunkId: 2,
      data: Buffer.from([123]),
      resourceRemoteIdentifier: '2-3-4',
      resourceUnencryptedFileSize: 123,
      ownerUuid: '1-2-3',
    })
  })

  it('should return bad request if chunk could not be uploaded', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    request.headers['x-chunk-id'] = '2'
    request.body = Buffer.from([123])
    uploadFileChunk.execute = jest.fn().mockReturnValue({ success: false })

    const httpResponse = await createController().uploadChunk(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should return bad request if valet token is not permitted', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Read

    const httpResponse = await createController().uploadChunk(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })

  it('should return bad request if chunk id is missing', async () => {
    response.locals.permittedOperation = ValetTokenOperation.Write

    request.body = Buffer.from([123])

    const httpResponse = await createController().uploadChunk(request, response)
    const result = await httpResponse.executeAsync()

    expect(result.statusCode).toEqual(400)
  })
})
