import snjs from "@standardnotes/snjs";
import { SNWebCrypto } from "@standardnotes/sncrypto-web";
import { NodeDevice } from "./NodeDevice.js";
import { NotificationEvents } from "./notificationEvents.js";
import { checkedSync } from "./checkedSync.js";
import { signInWithMcpToken, type McpTokenSignInResult } from "./tokenAuth.js";

const { SNApplication, SNLog, Platform, ApiVersion, CreateChallengeValue } =
  snjs as unknown as Record<string, any>;

// snjs requires these sinks to be set before an Application is constructed.
if (SNLog) {
  SNLog.onLog = (..._args: unknown[]) => {};
  SNLog.onError = (...args: unknown[]) => {
    // eslint-disable-next-line no-console
    console.error("[snjs]", ...args);
  };
}

/** No-op alerts: a headless bridge has no UI to confirm against. */
class NodeAlertService {
  async confirm(): Promise<boolean> {
    return true;
  }
  async confirmV2(): Promise<boolean> {
    return true;
  }
  async alert(): Promise<void> {}
  async alertV2(): Promise<void> {}
  async showErrorAlert(): Promise<void> {}
  blockingDialog(): () => void {
    return () => {};
  }
}

export interface BootstrapOptions {
  serverUrl: string;
  dataDir: string;
  identifier?: string;
  /** TOTP/MFA code, supplied to challenges if the server requests it. */
  mfaCode?: string;
  /** Account password, supplied to protection/re-auth challenges. */
  password?: string;
  /**
   * Continuous background sync interval (ms). When > 0 the bridge keeps syncing
   * on a timer so it picks up collaborators' changes (e.g. in a shared vault)
   * without waiting for a tool call. 0 disables the loop. Default 10000.
   */
  syncIntervalMs?: number;
  /**
   * Invoked once after an upstream 401/expired-session failure has caused the
   * bridge to wipe local account state and deinitialize.
   */
  onUnauthorized?: () => void;
  /**
   * Serializes background sync with MCP tool operations sharing this app.
   */
  runExclusive?: <T>(operation: () => Promise<T>) => Promise<T>;
}

export function isUnauthorizedError(error: unknown): boolean {
  const seen = new Set<unknown>();
  const queue: unknown[] = [error];
  while (queue.length > 0) {
    const value = queue.shift();
    if (value == null || seen.has(value)) {
      continue;
    }
    seen.add(value);
    if (typeof value === "number" && (value === 401 || value === 498)) {
      return true;
    }
    if (typeof value === "string") {
      if (
        /\b(?:401|498)\b/.test(value) ||
        /unauthori[sz]ed|invalid session|expired access token/i.test(value)
      ) {
        return true;
      }
      continue;
    }
    if (typeof value === "object") {
      if (value instanceof Error) {
        queue.push(value.message, value.cause);
      }
      for (const [key, nested] of Object.entries(
        value as Record<string, unknown>,
      )) {
        if (
          (key === "status" || key === "statusCode" || key === "code") &&
          (nested === 401 || nested === 498)
        ) {
          return true;
        }
        if (
          key === "message" ||
          key === "error" ||
          key === "cause" ||
          key === "response" ||
          key === "data"
        ) {
          queue.push(nested);
        }
      }
    }
  }
  return false;
}

export interface HeadlessApp {
  readonly notificationEvents: NotificationEvents;
  readonly app: any;
  register(email: string, password: string): Promise<void>;
  signIn(email: string, password: string, mfaCode?: string): Promise<void>;
  /**
   * Standard Red Notes: sign in with an MCP scoped token (no email/password/MFA).
   * Establishes a session and injects the account's items keys so notes decrypt.
   */
  signInWithToken(
    fullToken: string,
    allowWrites?: boolean,
  ): Promise<McpTokenSignInResult>;
  isSignedIn(): boolean;
  sync(): Promise<void>;
  /** Begin continuous background sync (idempotent). Call after sign-in. */
  startSyncLoop(): void;
  /** How many MFA/2FA challenges snjs has raised (e.g. during sign-in). */
  getMfaChallengeCount(): number;
  /** Background-sync health, to detect a silently-failing ("zombie") bridge. */
  getSyncHealth(): {
    consecutiveFailures: number;
    lastError?: string;
    lastSuccessfulSyncAt?: string;
    authorizationLost: boolean;
  };
  /** Delete all local account state and deinitialize. Idempotent. */
  wipe(): Promise<void>;
  deinit(): Promise<void>;
}

export async function bootstrapHeadlessApp(
  options: BootstrapOptions,
): Promise<HeadlessApp> {
  const device = new NodeDevice(options.dataDir);
  const crypto = new SNWebCrypto();
  const identifier = options.identifier ?? "standard-red-notes-mcp";

  const app = new SNApplication({
    environment: device.environment,
    platform: Platform.LinuxWeb,
    deviceInterface: device,
    crypto,
    alertService: new NodeAlertService(),
    identifier,
    defaultHost: options.serverUrl,
    appVersion: "1.0.0-mcp",
    apiVersion: ApiVersion.v1,
  });

  let password = options.password;
  const mfaCode = options.mfaCode;
  let mfaChallengeCount = 0;
  // For self-hosted magic-link 2FA the one-time code is fetched on demand (the
  // server returns it on-screen when SMTP isn't configured) and supplied to the
  // sign-in MFA challenge.
  let dynamicMfaCode: string | undefined;

  async function fetchMagicLinkCode(
    email: string,
  ): Promise<string | undefined> {
    try {
      const res = await fetch(
        `${options.serverUrl.replace(/\/$/, "")}/v1/mfa/magic-link/request`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as {
        code?: string;
        data?: { code?: string };
      };
      return body.code ?? body.data?.code;
    } catch {
      return undefined;
    }
  }

  // Respond to any challenge snjs raises during launch / protected operations.
  // For a headless bridge the credentials we can supply are the account password,
  // an optional static TOTP code, and — for self-hosted magic-link 2FA — the
  // one-time code the server surfaces in the challenge heading ("...verification
  // code is: 123456"), which a headless agent reads on-screen.
  await app.prepareForLaunch({
    receiveChallenge: (challenge: any) => {
      if (process.env.MCP_DEBUG_CHALLENGES) {
        // eslint-disable-next-line no-console
        console.error(
          "[snjs challenge]",
          challenge.reason,
          challenge.heading,
          JSON.stringify((challenge.prompts ?? []).map((p: any) => p.title)),
        );
      }
      // Extract the on-screen magic-link code from the challenge heading. Prefer
      // the digits right after a "code" label; otherwise take the LAST 4-8 digit
      // run — never the first, since a localized heading may begin with a year or
      // count that would otherwise be mistaken for the code.
      const heading = String(challenge.heading ?? "");
      const codeRuns = heading.match(/\b\d{4,8}\b/g);
      const onScreenCode =
        heading.match(/code[^0-9]*?(\d{4,8})/i)?.[1] ??
        (codeRuns ? codeRuns[codeRuns.length - 1] : undefined);
      const code = mfaCode ?? dynamicMfaCode ?? onScreenCode ?? "";
      const values = (challenge.prompts ?? []).map((prompt: any) => {
        const title = String(prompt.title ?? "").toLowerCase();
        const text = `${title} ${String(prompt.placeholder ?? "").toLowerCase()}`;
        if (/authentication|code|2fa|mfa|two-factor|verification/.test(title)) {
          mfaChallengeCount += 1;
          return CreateChallengeValue(prompt, code);
        }
        if (/password|account/.test(text)) {
          return CreateChallengeValue(prompt, password ?? "");
        }
        // Unrecognized prompt (local passcode, PIN, biometric, a future type):
        // NEVER auto-submit the account password into a field we don't
        // recognize. Submit empty so the challenge fails safely instead of
        // leaking the password into an unexpected validator.
        if (process.env.MCP_DEBUG_CHALLENGES) {
          // eslint-disable-next-line no-console
          console.error(
            "[snjs challenge] unrecognized prompt; submitting empty:",
            prompt.title,
          );
        }
        return CreateChallengeValue(prompt, "");
      });
      void app.submitValuesForChallenge(challenge, values);
    },
  });

  await app.launch(true);

  const syncIntervalMs = options.syncIntervalMs ?? 10_000;
  let tokenAuthenticated = false;
  let tokenExpiresAt: number | undefined;
  let syncTimer: NodeJS.Timeout | undefined;
  let syncing = false;
  // Track sync health so the status tool can surface a "zombie" bridge (session
  // expired -> the loop keeps failing silently while isSignedIn() stays true).
  let consecutiveSyncFailures = 0;
  let lastSyncError: string | undefined;
  let lastSuccessfulSyncAt: string | undefined;
  let authorizationLost = false;
  let wiping: Promise<void> | undefined;
  let deinitialized = false;

  async function handleAuthorizationLoss(): Promise<void> {
    if (authorizationLost) {
      return;
    }
    authorizationLost = true;
    // Invalidate the globally reachable client before any network logout or
    // disk erasure: a queued tool must never observe the revoked local session.
    try {
      options.onUnauthorized?.();
    } catch {
      // A notification hook must never prevent mandatory local erasure.
    }
    await result.wipe().catch(() => {
      // wipe() is best-effort but authorization remains lost either way.
    });
  }

  const notificationEvents = new NotificationEvents();
  const result: HeadlessApp = {
    notificationEvents,
    app,

    startSyncLoop(): void {
      if (syncTimer || syncIntervalMs <= 0) {
        return;
      }
      syncTimer = setInterval(() => {
        if (tokenExpiresAt !== undefined && Date.now() >= tokenExpiresAt) {
          clearInterval(syncTimer);
          syncTimer = undefined;
          return;
        }
        // Skip if a sync is already in flight or we aren't signed in yet.
        if (syncing || !result.isSignedIn()) {
          return;
        }
        syncing = true;
        const syncOperation = async () => {
          if (tokenExpiresAt !== undefined && Date.now() >= tokenExpiresAt) {
            clearInterval(syncTimer);
            syncTimer = undefined;
            return;
          }
          try {
            await checkedSync(app.sync, "mcp-bridge-loop");
          } catch (error) {
            if (isUnauthorizedError(error)) {
              await handleAuthorizationLoss();
            }
            throw error;
          }
        };
        void (
          options.runExclusive
            ? options.runExclusive(syncOperation)
            : syncOperation()
        )
          .then(() => {
            consecutiveSyncFailures = 0;
            lastSyncError = undefined;
            lastSuccessfulSyncAt = new Date().toISOString();
          })
          .catch((e: unknown) => {
            consecutiveSyncFailures += 1;
            lastSyncError = e instanceof Error ? e.message : String(e);
          })
          .finally(() => {
            syncing = false;
          });
      }, syncIntervalMs);
      // Don't keep the process alive solely for the heartbeat.
      syncTimer.unref?.();
    },

    getSyncHealth(): {
      consecutiveFailures: number;
      lastError?: string;
      lastSuccessfulSyncAt?: string;
      authorizationLost: boolean;
    } {
      return {
        consecutiveFailures: consecutiveSyncFailures,
        lastError: lastSyncError,
        lastSuccessfulSyncAt,
        authorizationLost,
      };
    },

    async register(email: string, pw: string): Promise<void> {
      notificationEvents.clear();
      password = pw;
      const response = await app.register(email, pw, "", false, true);
      if (response?.error) {
        throw new Error(
          `register failed: ${response.error.message ?? JSON.stringify(response.error)}`,
        );
      }
    },

    async signIn(email: string, pw: string, code?: string): Promise<void> {
      notificationEvents.clear();
      password = pw;
      // If no static TOTP code was given, pre-fetch a magic-link one-time code so
      // the bridge can satisfy a magic-link 2FA challenge headlessly. Harmless if
      // the account has no MFA (the code simply goes unused).
      dynamicMfaCode =
        (code ?? mfaCode) ? undefined : await fetchMagicLinkCode(email);
      const response = await app.signIn(
        email,
        pw,
        false,
        false,
        true,
        true,
        code,
      );
      const error = response?.data?.error ?? response?.error;
      if (error) {
        const message = error.message ?? JSON.stringify(error);
        if (/mfa|two.?factor|totp/i.test(message)) {
          throw new Error(
            `sign-in requires an MFA code; set STANDARD_RED_NOTES_MFA_CODE. (${message})`,
          );
        }
        throw new Error(`sign-in failed: ${message}`);
      }
    },

    async signInWithToken(
      fullToken: string,
      allowWrites?: boolean,
    ): Promise<McpTokenSignInResult> {
      tokenAuthenticated = false;
      const res = await signInWithMcpToken(
        app,
        options.serverUrl,
        fullToken,
        allowWrites,
        notificationEvents,
      );
      tokenExpiresAt = res.scope.expiresAt;
      tokenAuthenticated = true;
      consecutiveSyncFailures = 0;
      lastSyncError = undefined;
      lastSuccessfulSyncAt = new Date().toISOString();
      return res;
    },

    isSignedIn(): boolean {
      if (authorizationLost || wiping || deinitialized) {
        return false;
      }
      // Only a completed token login may rely on the session without a root
      // key. A cached user alone does not establish authentication.
      if (tokenAuthenticated) {
        return (
          (tokenExpiresAt === undefined || Date.now() < tokenExpiresAt) &&
          app.sessions.isSignedIn()
        );
      }
      return Boolean(app.hasAccount?.() ?? app.sessions?.isSignedIn?.());
    },

    getMfaChallengeCount(): number {
      return mfaChallengeCount;
    },

    async sync(): Promise<void> {
      try {
        await checkedSync(app.sync, "mcp-bridge");
        consecutiveSyncFailures = 0;
        lastSyncError = undefined;
        lastSuccessfulSyncAt = new Date().toISOString();
      } catch (e) {
        consecutiveSyncFailures += 1;
        lastSyncError = e instanceof Error ? e.message : String(e);
        if (isUnauthorizedError(e)) {
          await handleAuthorizationLoss();
        }
        throw e;
      }
    },

    async wipe(): Promise<void> {
      notificationEvents.clear();
      if (wiping) {
        return wiping;
      }
      wiping = (async () => {
        if (syncTimer) {
          clearInterval(syncTimer);
          syncTimer = undefined;
        }
        try {
          await Promise.race([
            Promise.resolve(app.user?.signOut?.(true)),
            new Promise<void>((resolve) => {
              const timeout = setTimeout(resolve, 5_000);
              timeout.unref?.();
            }),
          ]);
        } catch {
          // An upstream 401 can make the remote logout call fail. Local wipe is
          // mandatory regardless, so continue to the device-level erasure.
        }
        await device.clearAllDataFromDevice([identifier]);
        await device.flushWrites();
        if (!deinitialized) {
          deinitialized = true;
          try {
            await app.prepareForDeinit?.();
          } finally {
            app.deinit?.(1);
          }
        }
      })();
      return wiping;
    },

    async deinit(): Promise<void> {
      notificationEvents.clear();
      if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = undefined;
      }
      if (!deinitialized) {
        deinitialized = true;
        try {
          await app.prepareForDeinit?.();
        } finally {
          app.deinit?.(1);
        }
      }
      // Ensure any storage/keychain writes queued during teardown actually land
      // before the process exits.
      await device.flushWrites().catch(() => {});
    },
  };

  return result;
}
