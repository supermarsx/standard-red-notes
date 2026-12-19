# Client updates

## Browser builds

A stamped web build checks the deployment at startup, hourly while visible and on reconnect or focus. A different revision triggers a refresh notice. Seven days after first detection, a fresh check of the public deployment marker must still show a mismatch before the app requires a refresh. Refresh uses the existing service worker handoff and unsaved change checks. Going offline releases the prompt. A matching deployment clears the deadline. The browser keeps the first observation per running revision in local storage when available.

This applies to web builds that contain the watcher. A server deployment cannot retroactively install it in an already running tab.

## Scheduled sync minimums

Publish and verify the replacement release before scheduling a cutoff. Both Compose configurations accept the following environment settings. The example uses illustrative versions and a UTC deadline.

```dotenv
SRN_MIN_MOBILE_VERSION=3.10.1
SRN_MIN_DESKTOP_VERSION=3.20.1
SRN_MIN_WEB_VERSION=3.30.1
SRN_CLIENT_UPDATE_AFTER=2027-01-15T12:00:00Z
```

Set only the platforms that need a cutoff. Recreate the gateway or single container to apply changes. To withdraw a cutoff, clear that platform's minimum and recreate the service. Missing or invalid settings leave enforcement disabled.

At and after the deadline the gateway returns HTTP 426 with code `CLIENT_UPDATE_REQUIRED` for older clients on item sync and new sync socket tickets. Existing sockets continue until reconnect. Local notes remain available. Once the app is upgraded it can sync its pending edits.

The check uses the self-reported `X-Application-Version` header. Clients without a recognized version, including older socket ticket requests that omit it, are unaffected. This is a compatibility check and cannot establish client identity.
