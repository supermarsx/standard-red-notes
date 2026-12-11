export class ImportFileReadError extends Error {
  constructor(
    readonly reason: 'unreadable' | 'empty',
    readonly cause?: unknown,
  ) {
    super(reason === 'empty' ? 'Import file is empty' : 'Could not read import file')
  }
}

export const readFileAsText = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.length > 0) {
          resolve(reader.result)
        } else {
          reject(new ImportFileReadError('empty'))
        }
      }
      const onReadFailure = () => reject(new ImportFileReadError('unreadable', reader.error))
      reader.onerror = onReadFailure
      reader.onabort = onReadFailure
      reader.readAsText(file)
    } catch (error) {
      reject(new ImportFileReadError('unreadable', error))
    }
  })
}

export const getBlobFromBase64 = (b64Data: string, contentType = '') => {
  const byteString = atob(b64Data.split(',')[1])

  if (!contentType) {
    contentType = b64Data.split(',')[0].split(':')[1].split(';')[0]
  }

  const buffer = new ArrayBuffer(byteString.length)
  const view = new Uint8Array(buffer)
  for (let i = 0; i < byteString.length; i++) {
    view[i] = byteString.charCodeAt(i)
  }

  const blob = new Blob([buffer], { type: contentType })
  return blob
}
