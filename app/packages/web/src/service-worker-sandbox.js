// Inlined into both service workers so the fallback can render without a network request.
const sandboxOfflineCopy = /* __SANDBOX_OFFLINE_COPY__ */ {}

function sandboxLocale(url) {
  const locale = url.searchParams.get('lang')
  return locale && [...url.searchParams].length === 1 && Object.hasOwn(sandboxOfflineCopy, locale) ? locale : undefined
}

function unavailableSandboxResponse(locale) {
  const language = locale ?? 'en-US'
  return new Response(sandboxOfflineCopy[language], {
    status: 503,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Language': language,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}
