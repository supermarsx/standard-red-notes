import { useState } from 'react'
import CopyButton from '../TwoFactorAuth/CopyButton'

export function validBridgeEndpoint(value: string) {
  try {
    const url = new URL(value)
    return (
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname.endsWith('/mcp') &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))
    )
  } catch {
    return false
  }
}

export function bridgeConfig(
  host: string,
  writes: boolean,
  path: string,
  directory: string,
  token: string,
  endpoint: string,
  bearer: string,
) {
  const env = {
    STANDARD_RED_NOTES_SERVER_URL: host,
    STANDARD_RED_NOTES_MCP_TOKEN: token,
    STANDARD_RED_NOTES_ALLOW_WRITES: writes ? '1' : '0',
    STANDARD_RED_NOTES_DATA_DIR: directory,
  }
  const json = (config: object) => JSON.stringify({ mcpServers: { rednotes: config } }, null, 2)
  const desktop = { command: 'node', args: [path], env: { ...env, MCP_TRANSPORT: 'stdio' } }
  return {
    desktop: json(desktop),
    openClaw: JSON.stringify(
      {
        mcp: {
          local: {
            ...desktop,
            env: { ...desktop.env, STANDARD_RED_NOTES_MCP_TOKEN: undefined },
            env_from: ['STANDARD_RED_NOTES_MCP_TOKEN'],
            scopes: writes ? ['read', 'write'] : ['read'],
          },
        },
      },
      null,
      2,
    ),
    servers: JSON.stringify({ servers: { rednotes: { type: 'stdio', ...desktop } } }, null, 2),
    service: JSON.stringify(
      { ...env, MCP_TRANSPORT: 'http', MCP_HTTP_HOST: '127.0.0.1', MCP_HTTP_PORT: '3010', MCP_HTTP_TOKEN: bearer },
      null,
      2,
    ),
    remote: json({ type: 'http', url: endpoint, headers: { Authorization: 'Bearer ' + bearer } }),
  }
}

function Snippet({ value }: { value: string }) {
  return (
    <div dir="ltr" className="my-2 flex items-center gap-2">
      <pre className="bg-contrast min-w-0 flex-1 rounded p-2 text-xs break-all whitespace-pre-wrap select-text">
        {value}
      </pre>
      <CopyButton copyValue={value} />
    </div>
  )
}

export function McpSetup({ host, writes, token }: { host: string; writes: boolean; token?: string }) {
  const [path, setPath] = useState('/absolute/path/to/standard-red-notes/mcp/dist/index.cjs')
  const [dir, setDir] = useState('/private/path/to/rednotes-profile')
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:3010/mcp')
  const [secret, setSecret] = useState('')
  const [include, setInclude] = useState(false)
  const config = bridgeConfig(
    host,
    writes,
    path,
    dir,
    include && token ? token : '<paste full Red Notes key here>',
    endpoint,
    secret || '<separate MCP_HTTP_TOKEN>',
  )
  const field = (title: string, value: string, set: (next: string) => void) => (
    <label className="my-2 block">
      {title}
      <input
        dir="ltr"
        className="bg-default border-border block w-full rounded border p-2 font-mono text-xs"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </label>
  )
  return (
    <details open={!!token} className="my-3 text-sm">
      <summary className="cursor-pointer font-semibold">
        Connect an MCP client · {writes ? 'Write enabled' : 'Read only'}
      </summary>
      <p className="mt-2">Red Notes API for the bridge</p>
      <Snippet value={host} />
      <p>
        From the Red Notes repository root with Node 24+, install dependencies with <code>yarn install</code> and run{' '}
        <code>yarn build:mcp</code>. Use a separate private data directory per key. Keep secrets in your client’s secret
        store and out of chat messages.
      </p>
      {field('Built bridge file', path, setPath)}
      {field('Private data directory', dir, setDir)}
      {token ? (
        <label>
          <input type="checkbox" checked={include} onChange={(event) => setInclude(event.target.checked)} /> Include the
          full key in local configuration and clipboard copies
        </label>
      ) : (
        <p>Replace the placeholder with your saved key. If lost, revoke it and create another.</p>
      )}
      <details open className="mt-3">
        <summary className="cursor-pointer font-semibold">Desktop or local agent · stdio</summary>
        Merge this entry into your client’s MCP configuration and restart the client.
        <Snippet value={config.desktop} />
        <details>
          <summary className="cursor-pointer">Open Claw</summary>
          Set STANDARD_RED_NOTES_MCP_TOKEN in the parent environment and merge this section into the configuration.
          <Snippet value={config.openClaw} />
        </details>
        <details>
          <summary className="cursor-pointer">Clients with a servers section</summary>
          <Snippet value={config.servers} />
        </details>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer font-semibold">Chat or remote harness · Streamable HTTP</summary>
        <p>
          Run a dedicated bridge. Set these environment variables on its host and start the built file with Node. Use a
          separate random bearer key shared only with trusted clients.
        </p>
        <button
          type="button"
          className="text-info my-2 underline"
          onClick={() =>
            setSecret(
              Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) => x.toString(16).padStart(2, '0')).join(''),
            )
          }
        >
          Generate a new HTTP bearer key
        </button>
        <Snippet value={config.service} />
        <p>
          Loopback works on the bridge machine. For a hosted client, configure an authenticated HTTPS reverse proxy to
          this listener and enter its reachable /mcp URL below. The client must support Streamable HTTP and bearer
          headers. OAuth-only clients need a separate gateway.
        </p>
        {field('Client MCP endpoint', endpoint, setEndpoint)}
        {validBridgeEndpoint(endpoint) ? (
          <>
            <p>Request header</p>
            <Snippet value={'Authorization: Bearer ' + (secret || '<separate MCP_HTTP_TOKEN>')} />
            <p>Client JSON</p>
            <Snippet value={config.remote} />
          </>
        ) : (
          <p role="alert">
            Use an HTTPS address ending in /mcp without credentials, query or fragment. HTTP is allowed on loopback.
          </p>
        )}
      </details>
      <p className="mt-2">
        Test with <code>standard_red_notes_status</code>, then call an allowed tool. Check sign-in and write mode.
      </p>
    </details>
  )
}
