# Measuring one Standard Red Notes instance

Run `instance.js` with k6 against a disposable deployment. Point `ORIGIN` at one gateway to measure an instance or at the public entry point to include the CDN, TLS and load balancer. Record which path you tested, server and database resources, transport, build, account count and item corpus alongside the output.

The [measured instance results](results-2026-11-29.md) include the origin, authenticated sync, account isolation and recovery drills.

## Frontend origin

Select a content-hashed JavaScript chunk from the **same build** as the deployment. Setup verifies both the identity and decoded gzip representations against your local digest. Each timed request fetches the full gzip representation and checks the response status, JavaScript content type and immutable cache policy.

```powershell
$chunk = Get-Item 'app/packages/web/dist/<id>.<contenthash>.app.js'
$digest = (Get-FileHash $chunk.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
k6 run -e ORIGIN=http://localhost:3001 -e ASSET="/$($chunk.Name)" -e ASSET_SHA256=$digest -e RPS=10000 -e SECONDS_AT_RATE=60 -e VUS=512 e2e/capacity/instance.js
```

Report chunk size with RPS. Browser service-worker and HTTP-cache hits do not reach this endpoint. Entry bundles, conditional shell requests, cold clients and lazy chunks have different costs.

For a paced origin test that validates the digest of every compressed response and includes generator scheduling delay in p99, use the [Vegeta benchmark](vegeta/README.md).

## Authenticated incremental sync

Create test accounts through the application and let each finish sync. In a local file outside the repository, supply the request credentials and the last successful `data.sync_token` from each account. Include the access cookie when using a cookie-backed session. The origin must match exactly. This file grants access to the test accounts.

```json
{
  "origin": "http://localhost:3001",
  "accounts": [
    { "uuid": "<account-uuid>", "accessToken": "<session-access-token>", "cookie": "<access-cookie-name>=<value>", "syncToken": "<sync-token>" }
  ]
}
```

```powershell
k6 run -e PROFILE=sync -e ORIGIN=http://localhost:3001 -e SESSIONS_FILE=C:/Temp/srn-test-sessions.json -e RPS=25 -e SECONDS_AT_RATE=60 -e VUS=32 e2e/capacity/instance.js
```

The test distributes requests evenly across the fixture accounts. Each request posts an empty item list to `/v1/items` and checks the authenticated user UUID, returned sync token and empty result arrays. Keep the test accounts quiescent. To measure interference, run two clients concurrently with disjoint account files, drive one account to saturation and check the other client's success count and p99 independently.

The gateway bounds concurrent HTTP sync work per process (`HTTP_SYNC_MAX_IN_FLIGHT`, default 128) and per verified account (`HTTP_SYNC_MAX_IN_FLIGHT_PER_USER`, default 8). It applies the same bounds to incoming requests by presented credential before parsing the body or calling auth. The limits apply independently on each gateway. Overload returns 429 for a saturated account or credential, or 503 for a saturated gateway, with a one-second Retry-After header. Tune against downstream pool wait times, response sizes and memory usage. WebSocket sync has its own socket, frame, queue and lease limits.

## Interpreting a run

The default p99 budget is 250 ms (`P99_MS`). The gate requires the scheduled number of valid responses and zero missed arrivals or invalid responses. To measure a warm instance, run a separate warm-up before the fixed-rate test. A load generator that runs out of virtual users fails the gate. Inspect its CPU, network and available VUs before attributing that loss to the server.

Use one account for an account-specific result. Multiple accounts on one origin measure aggregate instance capacity. Run the browser operations drill for encrypted writes, concurrent pulls, Redis activity and database persistence (`npm --prefix e2e run test:ops-load`). Measure durable WebSocket command traffic separately.
