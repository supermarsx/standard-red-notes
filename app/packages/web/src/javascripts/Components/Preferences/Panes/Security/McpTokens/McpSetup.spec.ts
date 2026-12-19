import { bridgeConfig, validBridgeEndpoint } from './McpSetup'
it('only offers bearer configuration for HTTPS or local bridge URLs', () => {
  expect(validBridgeEndpoint('http://127.0.0.1:3010/mcp')).toBe(true)
  expect(validBridgeEndpoint('https://tools.example/rednotes/mcp')).toBe(true)
  for (const url of [
    'http://tools.example/mcp',
    'https://tools.example/mcp?token=key',
    'https://user@tools.example/mcp',
    'bad',
  ])
    expect(validBridgeEndpoint(url)).toBe(false)
})
it('separates local decryption credentials from HTTP client credentials', () => {
  const configs = bridgeConfig(
    'https://api.example',
    false,
    'C:\\Red Notes\\index.cjs',
    'private',
    'full.secret.key',
    'https://tools.example/mcp',
    'other-secret',
  )
  const desktop = JSON.parse(configs.desktop).mcpServers.rednotes
  expect(desktop.env.STANDARD_RED_NOTES_ALLOW_WRITES).toBe('0')
  expect(desktop.env.STANDARD_RED_NOTES_SERVER_URL).toBe('https://api.example')
  expect(JSON.parse(configs.service).MCP_HTTP_TOKEN).toBe('other-secret')
  expect(JSON.parse(configs.remote).mcpServers.rednotes.headers.Authorization).toBe('Bearer other-secret')
  expect(configs.remote).not.toContain('full.secret.key')
})
