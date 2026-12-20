import type { AccountStorageUsage, AccountStorageComponent } from '@standardrednotes/snjs'

const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const

export function storageBytes(value: number, locale?: string): string {
  const index = value === 0 ? 0 : Math.floor(Math.log(value) / Math.log(1024))
  const unit = units[index]
  const scaled = value / 1024 ** index
  if (!unit) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(scaled)} PB`
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(scaled)
}

function validReading(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function componentMeasurement(value: AccountStorageComponent | undefined) {
  if (value?.complete !== true) {
    return { state: 'partial' } as const
  }
  if (!validReading(value.bytes)) {
    return { state: 'unreported' } as const
  }
  return { state: 'measured', bytes: value.bytes } as const
}

export function presentStorageUsage(usage: AccountStorageUsage) {
  const components: Array<{ key: 'items' | 'files' | 'revisions'; value?: AccountStorageComponent }> = [
    {
      key: 'items',
      value: usage.components?.items ?? {
        bytes: usage.itemBytesUsed,
        count: usage.itemsMeasured,
        complete: usage.itemsUnmeasured === 0,
      },
    },
    { key: 'files', value: usage.components?.files },
    { key: 'revisions', value: usage.components?.revisions },
  ]
  const parts = components.map(({ key, value }) => ({
    key,
    ...componentMeasurement(value),
    count: validReading(value?.count) ? value.count : undefined,
  }))
  const sum = parts.reduce((total, part) => total + (part.state === 'measured' ? part.bytes : 0), 0)
  const complete =
    parts.every((part) => part.state === 'measured') &&
    usage.complete === true &&
    usage.totalBytesUsed === sum &&
    Number.isSafeInteger(sum)
  return {
    complete,
    totalBytes: complete ? sum : undefined,
    parts,
  }
}
