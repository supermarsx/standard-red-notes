# Encrypted note cold load

From `app/packages/snjs` with the app workspace installed and the
`sncrypto-web/dist/sncrypto-web.js` bundle built, run

```sh
yarn jest --runInBand --roots ./benchmarks --runTestsByPath benchmarks/ColdLoad.spec.ts --openHandlesTimeout=5000
yarn exec tsc --project benchmarks/tsconfig.json
```

Set `NOTES` (default 1000), `BODY_BYTES` (4096, minimum 1024) and `RUNS`
(3 per comparison phase) in the environment. The benchmark lives outside the
normal Jest roots so routine tests do not pay for synthetic vault creation.

Each sample launches a fresh SNApplication against the same in-memory device.
Seeding uses real SNJS storage encryption and is excluded from timings. The
device implements web-style keyed reads and copies rows. No real vault or server
is accessed. This measures a cold application in a warm Node process. It excludes
browser rendering, worker pools, IndexedDB latency and process startup.

The default fixture has no active protection session. For comparison,
`BENCH_ACTIVE_SESSION=1` seeds a two-minute protection session in the synthetic
database. All application events and timers remain enabled. The benchmark
expects complete coverage, so workloads exceeding the warmup budget may fail
after printing their timing and hit data.

- **baseline** hides the optional device cache method for full V004 decryption.
- **populate** enables it and clears previews before each launch.
- **reuse** launches with the saved previews and requires every note to hit.
- **fallback** corrupts one preview and requires exactly one full note decryption.

JSON output includes successful preview reads (`hits`), full notes returned by
`decryptSplit` (`decrypted`), elapsed `loadDatabasePayloads` time (`loadMs`),
time inside `decryptSplit` during that load (`decryptMs`), and preparation through
`launch(true)` (`launchMs`). The additional wall time from launch completion to
preview warmup idle is `warmupMs`. Work overlapping launch is already included
in `launchMs`. The total through idle is `readyMs`. Preview cryptography is
excluded from `decryptMs`. The summary compares median load times. Every launch
checks all note titles and lite markers and reopens sampled bodies after timing.
