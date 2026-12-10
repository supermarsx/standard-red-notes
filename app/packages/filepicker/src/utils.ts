export async function readFile(file: File): Promise<Uint8Array> {
  const reader = new FileReader()
  reader.readAsArrayBuffer(file)
  return new Promise((resolve) => {
    reader.onload = (readerEvent) => {
      const target = readerEvent.target as FileReader
      const content = target.result as ArrayBuffer
      resolve(new Uint8Array(content))
    }
  })
}

export function saveFile(name: string, bytes: Uint8Array): void {
  const link = document.createElement('a')
  const blob = new Blob([bytes as BlobPart], {
    type: 'text/plain;charset=utf-8',
  })
  link.href = window.URL.createObjectURL(blob)
  link.setAttribute('download', name)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(link.href)
}

const BYTES_IN_ONE_KILOBYTE = 1_024
const BYTES_IN_ONE_MEGABYTE = 1_048_576
const BYTES_IN_ONE_GIGABYTE = 1_073_741_824

const localizedByteUnits = { B: 'byte', KB: 'kilobyte', MB: 'megabyte', GB: 'gigabyte' } as const

export function formatSizeToReadableString(bytes: number, locale?: string): string {
  let size = bytes
  let unit: keyof typeof localizedByteUnits = 'B'
  if (bytes >= BYTES_IN_ONE_GIGABYTE) {
    size = bytes / BYTES_IN_ONE_GIGABYTE
    unit = 'GB'
  } else if (bytes >= BYTES_IN_ONE_MEGABYTE) {
    size = bytes / BYTES_IN_ONE_MEGABYTE
    unit = 'MB'
  } else if (bytes >= BYTES_IN_ONE_KILOBYTE) {
    size = bytes / BYTES_IN_ONE_KILOBYTE
    unit = 'KB'
  }
  const whole = Number.isInteger(size)
  if (locale) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: localizedByteUnits[unit],
      unitDisplay: 'short',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(size)
  }
  return `${whole ? size : size.toFixed(2)} ${unit}`
}
