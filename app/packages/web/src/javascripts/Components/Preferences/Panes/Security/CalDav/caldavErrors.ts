export function caldavWriteErrorKey(data: unknown, fallback: string): string {
  const tag = (data as { error?: { tag?: string } } | undefined)?.error?.tag
  if (tag === 'caldav-disabled') {
    return 'caldavTokensServerDisabled'
  }
  if (tag === 'caldav-not-allowed') {
    return 'caldavTokensAccountDisabled'
  }
  return fallback
}
