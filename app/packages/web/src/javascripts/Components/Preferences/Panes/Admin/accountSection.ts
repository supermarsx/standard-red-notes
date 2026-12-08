import type { SyncFallbackReason } from '@/Services/SyncTransport/syncTransportProtocol'
import { buildChecksBlock, witnessFrom, type CheckReading, type WitnessBoard, type WitnessId } from './diagnosticChecks'
import englishDiagnosticsUi from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import { localizedRemedyCopy, remedyForClientGap, type Remedy, type RemedyEffort } from './diagnosticRemedies'
import type { DiagnosticUiKey, DiagnosticUiMessage } from './diagnosticsUiCopy'
import {
  buildSectionModel,
  diagnosticFinding,
  diagnosticRow,
  EVIDENCE_ABSENT,
  EVIDENCE_DIRECT,
  evidenceNotAvailableHere,
  evidenceNothingToReport,
  evidenceProxy,
  reportLine,
  safeConstant,
  safeCount,
  safeDuration,
  safeEnum,
  safeNotAvailableHere,
  safeNothingToReport,
  safePercentBucket,
  safePresence,
  safeState,
  safeYesNo,
  type DiagnosticBlock,
  type DiagnosticFinding,
  type DiagnosticFindingInput,
  type DiagnosticRow,
  type DiagnosticRowInput,
  type Evidence,
  type SafeValue,
  type SectionModel,
  type Verdict,
  type Witness,
} from './diagnosticsSections'

/** How a block reads a witness. Absent board: every witness is unobserved. */
type WitnessOf = (id: WitnessId) => Witness
import { CLIENT_RECOGNIZED_ONLY_OPERATIONS, CLIENT_SYNC_OPERATIONS } from './syncDiagnostics'

/**
 * Standard Red Notes: the Account, space & requirements section of the admin
 * diagnostics pane.
 *
 * Three questions, in this order: WHO is this session and what is it entitled to,
 * HOW MUCH room does this account have, and WHAT MUST BE TRUE for the app to work
 * for this user. The third is the reason the section exists. Every other section
 * in this pane describes the deployment; this one describes the person in front of
 * it, and "is anything missing for this user, on this machine, right now" is the
 * question a state dump answers worst.
 *
 * -------------------------------------------------------------------------------
 * 1. THE ONE SECTION ABOUT A PERSON. Identifiers are not diagnoses.
 * -------------------------------------------------------------------------------
 *
 * The copyable report is written to be pasted — into an issue, into a chat, into a
 * support thread. Every other section's secrecy budget is about a DEPLOYMENT. This
 * one is about an ACCOUNT, and the rule here is stricter than presence-only:
 *
 *   An e-mail address, a user id, a session id, a device id, an IP address and a
 *   subscription id NEVER appear — not in a row value, not in a report line, not
 *   on the screen through this module at all.
 *
 * That is held the same way `browserSection.ts` holds the user-agent string: by
 * SHAPE rather than by discipline. `AccountObservations` has no member that could
 * carry any of them. There is no `email`, no `userUuid`, no `sessionUuid`, no
 * `deviceId`, no `ipAddress`, no `subscriptionUuid`; a caller cannot hand one in,
 * so no row can print one and no future edit here can start. The handful of wide
 * `string` members that do exist — a role name, a subscription plan — are the
 * SERVER's enums and go through `safeEnum`, which admits a declared literal and
 * collapses everything else to a constant without echoing a byte of it. An
 * identifier arriving through one of those is counted, never printed.
 *
 * `Session.ipAddress` is stored in plaintext server-side and WHETHER TO SURFACE IT
 * AT ALL IS AN OPEN DECISION NOBODY HAS MADE. So it is not surfaced here, in any
 * form, not even as a presence boolean: "an IP address is recorded for this
 * session" is itself a statement about the account's location, and a row that
 * cannot be added later costs nothing while a row that cannot be unsent costs
 * everything. Nothing in this module reads it and nothing in this module asks for
 * it.
 *
 * Byte totals and quota percentages are a different category: they are about
 * CAPACITY, not identity, and they are reported — reduced to buckets and whole
 * megabytes, because the precision adds nothing to the diagnosis and does
 * disclose the size of one person's vault.
 *
 * -------------------------------------------------------------------------------
 * 2. A 403 AND A 401 ARE NOT THE SAME ANSWER. The section is built around it.
 * -------------------------------------------------------------------------------
 *
 * This pane's own endpoint is admin-gated. `AdminController.getSyncDiagnostics`
 * answers **403** with "Admin role required." when the requestor is not an admin;
 * a **401** comes from the cross-service-token middleware declared on the same
 * route, which runs BEFORE the role check ever happens.
 *
 * So the two statuses carry opposite information, and each is conclusive about a
 * DIFFERENT requirement:
 *
 *   - **403** — the session WAS authenticated and was then refused on
 *     authorization. Conclusive that the role is missing. Conclusive that the
 *     session is otherwise fine.
 *   - **401** — the request was never authenticated. Conclusive that the session
 *     is not accepted. Establishes NOTHING about the role, because the role check
 *     did not run. Sending that operator to audit their roles is a guaranteed
 *     dead end.
 *
 * `ROLE_READING` and `SESSION_READING` are two exhaustive `Record`s over the same
 * closed reading of that one request, and they disagree on purpose: on a 403 the
 * role row reads `broken` and the session row reads `healthy`. A single
 * "diagnostics could not be read" state cannot express that, which is why the
 * reading is closed and mapped twice rather than branched on with an `if`.
 *
 * -------------------------------------------------------------------------------
 * 3. What this section does NOT own.
 * -------------------------------------------------------------------------------
 *
 * One defect stated three ways loses the operator, so each of these is named here
 * once and left to its owner:
 *
 *   - The socket lane, the negotiated-capability census and the SYNC_ITEMS
 *     verdict are the **WebSocket** section's. This section reads the transport
 *     for exactly one account-scoped fact — a `live-sync-disabled` refusal — and
 *     carries the one-line cross-reference that a session renewed since the
 *     socket connected can be refused on the socket lane while plain HTTP still
 *     succeeds.
 *   - Origin storage, eviction and the browser's own quota are
 *     **`browserSection.ts`**'s. The storage angle HERE is the account's
 *     server-side TOTAL — the item payload plus the uploaded files — which is a
 *     different number with a different failure. One local figure does appear in
 *     the Space block, the origin's own usage in whole megabytes, and it is here
 *     rather than there for one reason: it is the only thing the user's advisory
 *     soft cap is about, and that cap is this section's. The origin's QUOTA and
 *     the eviction risk that comes with it stay with the Browser section and are
 *     not restated.
 *   - Deployment configuration and identity are **Environment & setup**'s.
 *   - The database and internal transport are **Database & internal comms**'.
 *
 * -------------------------------------------------------------------------------
 * 4. Two fields this build said no server sends, and one of them was never true.
 * -------------------------------------------------------------------------------
 *
 * *** THE ENDPOINT EXISTED ALL ALONG. *** The per-account feature flags —
 * `LIVE_SYNC_ENABLED` and `COLLABORATION_ENABLED` — are written by the admin
 * Users tab, and this module recorded that "there is NO endpoint through which a
 * client can read its OWN effective flags", so both rows printed the structural
 * constant reserved for a field with no producer at all. There is one:
 * `GET /v1/admin/users/:userUuid/feature-flags` answers both, and the admin Users
 * tab has always read it. The gap was CLIENT WIRING, and a row that says "nothing
 * publishes this" about a surface that does publish it is worse than an empty row:
 * it closes the question.
 *
 * Three things follow from how that endpoint behaves, and each is a state here
 * rather than a branch:
 *
 *   - It is ADMIN-GATED, and answers 403 to everyone else. A non-admin session
 *     cannot read its own flags, and that is not a fault in the deployment, the
 *     account or the pane — so it has its own reading and its own wording, and
 *     claims no verdict.
 *   - An UNSET flag is reported as `null` and the server reads that as ENABLED
 *     (`CreateCrossServiceToken.readGatingFlag`: absent is `true`, only the
 *     literal string `'false'` disables). So the caller resolves the effective
 *     boolean and this module never sees a null; "absent" here means the READ did
 *     not happen or did not land, never "the flag is unset".
 *   - The `live-sync-disabled` refusal on the transport is still read, and is
 *     still the only evidence available to a non-admin session. It is conclusive
 *     when it happens and silent when it does not, so it is a fallback beneath the
 *     flag rather than a substitute for it.
 *
 * NO IDENTIFIER ENTERS THIS MODULE TO MAKE THAT WORK. The endpoint is addressed by
 * user uuid, exactly like the subscription-setting reads the Space block uses, and
 * exactly like those the uuid lives in the CALLER's request path. What crosses this
 * boundary is two booleans and one closed reading.
 */

/* -------------------------------------------------------------------------- */
/* Closed vocabularies                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The role taxonomy this build knows, mirroring `CANONICAL_ROLE_LABELS` in
 * `adminRolesUi.ts` and the server's `CanonicalRoles`.
 *
 * Declared as a tuple so a role name can be ADMITTED rather than printed. A role
 * name is a closed enum only while it is one of these; anything else could be any
 * string at all — including, on a misbehaving or newer server, something that is
 * not a role name — so it is counted and never echoed.
 */
export const ACCOUNT_ROLES = ['ADMIN_USER', 'PRO_USER', 'CORE_USER', 'VAULTS_USER'] as const

export type AccountRole = (typeof ACCOUNT_ROLES)[number]

/**
 * A value this section words itself. The English constant is what the copyable
 * report carries; the key is what the screen renders in the reader's language.
 * Server enums, counts and the shared readings stay `plain` and are rendered by
 * the pane's own value vocabulary.
 */
type AccountValue = { readonly value: SafeValue; readonly ui?: DiagnosticUiMessage }

function plain(value: SafeValue): AccountValue {
  return { value }
}

function worded(key: DiagnosticUiKey): AccountValue {
  return { value: safeConstant(englishDiagnosticsUi[key]), ui: { key } }
}

/** `safeState` with both arms worded by this section; absent still reads "not reported". */
function wordedState(value: boolean | undefined, whenTrue: DiagnosticUiKey, whenFalse: DiagnosticUiKey): AccountValue {
  return value === true ? worded(whenTrue) : value === false ? worded(whenFalse) : plain(safePresence(undefined))
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** The row each role reports through: its
 * label and what the role grants, in one clause.
 */
const ROLE_ROW: Record<AccountRole, 'RoleAdmin' | 'RolePro' | 'RoleCore' | 'RoleVaults'> = {
  ADMIN_USER: 'RoleAdmin',
  PRO_USER: 'RolePro',
  CORE_USER: 'RoleCore',
  VAULTS_USER: 'RoleVaults',
}

/**
 * The subscription plans the first-party server issues. Admitted against this
 * tuple so a plan name — the one subscription string that reaches this section —
 * cannot put arbitrary bytes on the screen, and so a subscription IDENTIFIER
 * arriving in the wrong field collapses to a constant instead of being printed.
 */
export const SUBSCRIPTION_PLANS = ['CORE_PLAN', 'PLUS_PLAN', 'PRO_PLAN'] as const

/**
 * A subscription as a STATE, never an identifier and never a date.
 *
 * `none` is first-class and is NOT a fault: this fork is single-tier and entitles
 * every feature, so no subscription at all is the ordinary state of a self-hosted
 * account. A section that painted it amber would send every self-hoster after a
 * purchase they do not need.
 */
export const SUBSCRIPTION_STATES = [
  'active',
  'included',
  'cancelled-until-end',
  'expired',
  'offline-only',
  'none',
] as const

export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number]

/** *** EXHAUSTIVE `Record` ON PURPOSE. *** What each subscription state prints. */
const SUBSCRIPTION_VALUE: Record<SubscriptionState, AccountValue> = {
  active: worded('adminDiagAccountValueSubscriptionActive'),
  included: worded('adminDiagAccountValueSubscriptionIncluded'),
  'cancelled-until-end': worded('adminDiagAccountValueSubscriptionCancelled'),
  expired: worded('adminDiagAccountValueSubscriptionEnded'),
  'offline-only': worded('adminDiagAccountValueSubscriptionOffline'),
  none: plain(safeConstant('none')),
}

/**
 * The account's server-side file allowance, as a closed state.
 *
 * `-1` is the ONLY value the files server treats as unlimited, and `0` is not a
 * missing limit — it is an allowance of nothing, which refuses every upload. Those
 * two are opposite answers and a single "no usable limit" state would merge them.
 */
export const FILE_QUOTA_STATES = ['unlimited', 'room-available', 'nearly-full', 'exhausted', 'no-allowance'] as const

export type FileQuotaState = (typeof FILE_QUOTA_STATES)[number]

/** *** EXHAUSTIVE `Record` ON PURPOSE. *** What the headroom row prints. */
const FILE_QUOTA_VALUE: Record<FileQuotaState, AccountValue> = {
  unlimited: worded('adminDiagAccountValueQuotaUnlimited'),
  'room-available': worded('adminDiagAccountValueQuotaRoom'),
  'nearly-full': worded('adminDiagAccountValueQuotaNearlyFull'),
  exhausted: worded('adminDiagAccountValueQuotaExhausted'),
  'no-allowance': worded('adminDiagAccountValueQuotaNoAllowance'),
}

/**
 * WHERE the reported file allowance came from, as a closed set.
 *
 * *** AN ALLOWANCE AND A DECISION ARE NOT THE SAME THING. ***
 *
 * `FILE_UPLOAD_BYTES_LIMIT` legitimately has no row on most accounts, and the
 * absence never meant "no allowance": `CreateValetToken` falls back to the plan
 * default when it mints an upload token, and to unlimited (`-1`) when there is no
 * live subscription at all. The server now answers that EFFECTIVE figure rather
 * than nothing, which is the only reason the headroom row can resolve — and the
 * figure alone would then be unreadable, because "100 GB because somebody chose
 * 100 GB" and "100 GB because that is what the plan happens to default to" are
 * the same number and different facts. One is a decision an operator can audit;
 * the other is a default nobody has looked at.
 *
 * So the value and its provenance are reported as two rows. The provenance is the
 * SERVER's enum and is admitted against this tuple rather than printed, exactly
 * like the role and plan names: an unrecognised origin — or an identifier arriving
 * in the wrong field — collapses to a constant without echoing a byte.
 */
export const FILE_ALLOWANCE_ORIGINS = [
  'account-setting',
  'plan-default',
  'no-active-subscription',
  'no-subscription-record',
] as const

export type FileAllowanceOrigin = (typeof FILE_ALLOWANCE_ORIGINS)[number]

/**
 * Whether this account's plan is INCLUDED by the deployment rather than stored.
 *
 * *** THE THREE ROWS THIS RECONCILES. *** On the default `included` entitlement
 * the server creates no subscription row and still hands every account a
 * synthesised, active PRO_PLAN whose end date is "now, plus a century". The pane
 * printed all of that as it arrived: "Subscription: active", "Time until the
 * subscription ends: 36499d 23h", and — from the endpoint that looks at ROWS —
 * "Where the file allowance comes from: no-active-subscription". Two statements
 * about one account that contradict each other, and a duration that was never a
 * duration.
 *
 * The fact underneath is one fact: the server holds no live subscription record
 * for an account whose plan it reports as active. That is what `included` means,
 * and nothing else produces the pair — an EXPIRED row is reported by the same
 * server with an end date in the past, which is `expired` and never reaches here.
 *
 * `no-subscription-record` is the server saying so in its own word. The older
 * `no-active-subscription` is admitted too, because a server one build back used
 * that single word for both cases and this pane must not go back to contradicting
 * itself against it.
 */
export function planIsIncluded(observed: AccountObservations): boolean {
  if (observed.subscriptionPresent !== true || observed.subscriptionCancelled === true) {
    return false
  }
  const endsIn = observed.subscriptionEndsInSeconds
  if (typeof endsIn === 'number' && Number.isFinite(endsIn) && endsIn <= 0) {
    return false
  }

  return (
    observed.fileAllowanceOrigin === 'no-subscription-record' ||
    observed.fileAllowanceOrigin === 'no-active-subscription'
  )
}

/**
 * The origin as this pane PRINTS it: the server's code, except that the older
 * server's one word for two cases is resolved to the case this account is in.
 */
export function describeAllowanceOrigin(observed: AccountObservations): FileAllowanceOrigin | undefined {
  const origin = FILE_ALLOWANCE_ORIGINS.find((candidate) => candidate === observed.fileAllowanceOrigin)

  return origin === 'no-active-subscription' && planIsIncluded(observed) ? 'no-subscription-record' : origin
}

/** The share of a file allowance at which this build reports it as nearly full. */
export const FILE_QUOTA_NEAR_FRACTION = 0.9

/** Binary megabyte, matching the units the admin Users tab reads and writes. */
const BYTES_PER_MB = 1_048_576

/* -------------------------------------------------------------------------- */
/* The one admin-endpoint reading, mapped twice                               */
/* -------------------------------------------------------------------------- */

/**
 * What happened to the admin-gated diagnostics read, as a closed set.
 *
 * `not-attempted` is distinct from `never-completed`: the first is a pane that has
 * not asked yet, the second is a request that went out and came back with nothing.
 * Both are "no verdict", and they are different facts.
 */
export const ADMIN_READINGS = [
  'payload-read',
  'refused-403',
  'unauthenticated-401',
  'endpoint-missing-404',
  'answered-other',
  'never-completed',
  'not-attempted',
] as const

export type AdminReading = (typeof ADMIN_READINGS)[number]

/**
 * What the pane observed of its own admin request.
 *
 * Supplied by the caller, which already holds both halves: the payload it read,
 * and the `DiagnosticsReadFailure` status when it could not. Absent means no
 * request has been attempted, which is a legitimate first-render state.
 */
export type AdminAccessReading = {
  /** True when the admin-gated endpoint answered with a payload. */
  payloadRead?: boolean
  /** The status a failed read answered with. Absent when the request never completed. */
  status?: number
}

/**
 * Reduce the request to one closed reading.
 *
 * `payloadRead` wins over a status on purpose: a caller holding both is holding a
 * stale failure beside a fresh success, and the success is the later fact.
 */
export function describeAdminReading(access: AdminAccessReading | undefined): AdminReading {
  if (access === undefined) {
    return 'not-attempted'
  }
  if (access.payloadRead === true) {
    return 'payload-read'
  }
  if (access.status === 403) {
    return 'refused-403'
  }
  if (access.status === 401) {
    return 'unauthenticated-401'
  }
  if (access.status === 404) {
    return 'endpoint-missing-404'
  }
  if (access.status !== undefined) {
    return 'answered-other'
  }
  return 'never-completed'
}

/** One reading of one request, as it bears on one requirement. */
type ReadingVerdict = {
  value: AccountValue
  verdict: Verdict
  /** True when this status is conclusive about THIS requirement. */
  direct: boolean
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What the reading says about the ADMIN
 * ROLE.
 *
 * A 403 is the server answering the role question directly. A 401 answers a
 * different question entirely and is therefore ABSENT evidence here — the one
 * mapping in this file that an `if`-chain has historically got wrong, because
 * "the request failed" feels like it should count against the role.
 */
const ROLE_READING: Record<AdminReading, ReadingVerdict> = {
  'payload-read': { value: worded('adminDiagAccountValueConfirmed'), verdict: 'healthy', direct: true },
  'refused-403': { value: worded('adminDiagAccountValueRefused403'), verdict: 'broken', direct: true },
  'unauthenticated-401': {
    value: worded('adminDiagAccountValueRoleUnauthenticated401'),
    verdict: 'undetermined',
    direct: false,
  },
  'endpoint-missing-404': {
    value: worded('adminDiagAccountValueRoleNoEndpoint404'),
    verdict: 'undetermined',
    direct: false,
  },
  'answered-other': { value: worded('adminDiagAccountValueReadFailed'), verdict: 'undetermined', direct: false },
  'never-completed': {
    value: worded('adminDiagAccountValueNeverCompleted'),
    verdict: 'undetermined',
    direct: false,
  },
  'not-attempted': { value: plain(safePresence(undefined)), verdict: 'undetermined', direct: false },
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What the same reading says about whether
 * the SERVER ACCEPTS THIS SESSION — which is not what `isSignedIn()` answers.
 *
 * This is the row that makes the 401/403 split pay twice. A 403 proves the session
 * authenticated FINE and was refused on authorization, so it is `healthy` here and
 * `broken` above. A 401 is the opposite pair. No single state could carry both.
 */
const SESSION_READING: Record<AdminReading, ReadingVerdict> = {
  'payload-read': { value: worded('adminDiagAccountValueAccepted'), verdict: 'healthy', direct: true },
  'refused-403': {
    value: worded('adminDiagAccountValueAcceptedRoleRefused'),
    verdict: 'healthy',
    direct: true,
  },
  'unauthenticated-401': { value: worded('adminDiagAccountValueRejected401'), verdict: 'broken', direct: true },
  'endpoint-missing-404': {
    value: worded('adminDiagAccountValueNoRoute'),
    verdict: 'undetermined',
    direct: false,
  },
  'answered-other': { value: worded('adminDiagAccountValueReadFailed'), verdict: 'undetermined', direct: false },
  'never-completed': {
    value: worded('adminDiagAccountValueNeverCompleted'),
    verdict: 'undetermined',
    direct: false,
  },
  'not-attempted': { value: plain(safePresence(undefined)), verdict: 'undetermined', direct: false },
}

/* -------------------------------------------------------------------------- */
/* What a collection run may say about an account                             */
/* -------------------------------------------------------------------------- */

/**
 * Booleans, closed unions, bounded counts and byte totals — and nothing else fits
 * in this shape, which is the point of writing it out rather than passing the
 * application in.
 *
 * There is no member here that could carry an e-mail address, a user id, a session
 * id, a device id, an IP address or a subscription id. The report path cannot be
 * handed one from this module because the caller has nowhere to put one.
 *
 * The two wide `string` members are destined for `safeEnum` against the tuples
 * above, which admits a declared literal and never echoes anything else.
 */
/**
 * Why the server-side space figures are absent, as a closed set.
 *
 * `not-attempted` — nothing in this build reads them. The emptiness is a gap in the
 * PANEL and says nothing about the deployment.
 * `read-threw` — the request did not complete, or completed as an error this
 * client re-threw. The emptiness is then a SYMPTOM, and the thing it is a symptom
 * of is the subject.
 * `read-carried-no-figure` — the request COMPLETED and the server carried no
 * figure. That is an ordinary answer on this fork and is not, on its own, a fault.
 *
 * *** WHY THE THIRD VALUE EXISTS, AND WHAT IT COST NOT TO HAVE IT. ***
 *
 * This set had two members and the previous comment here said a third was "already
 * foreseeable — a read that succeeded and returned nothing". It was not foreseeable;
 * it was already the commonest reading in the fleet, and folding it into
 * `read-and-failed` made `ACCOUNT_SPACE_READ_FAILED` fire `broken` over it. Three
 * things in this repo produce it, none of them a fault:
 *
 *   - `FILE_UPLOAD_BYTES_USED` is written by the auth worker only on a SUCCESSFUL
 *     upload. An account that has never uploaded a file has no such row, the
 *     subscription-setting read answers 400, and `SettingsGateway` maps 400 to
 *     `undefined` rather than throwing. A brand-new account therefore read `broken`.
 *   - With no subscription row at all, auth's `getSubscriptionSetting` answers
 *     `200 {success: true, setting: undefined}` on purpose — its own comment says
 *     "In the single-tier, fully-free model there is no real subscription row … so
 *     clients treat it as 'no usage data' rather than surfacing a request error".
 *     This pane then rated that deliberate design as a broken deployment.
 *   - An absent LIMIT is not an absent allowance either: `CreateValetToken` falls
 *     back to the plan default when the setting is missing, so nothing is refused.
 *     That one is no longer a reason for an empty row — the server derives the
 *     EFFECTIVE allowance and the rows report it with its provenance — but it is
 *     recorded here because it is why the row must never have been read as "no
 *     allowance", and because a server that predates the derivation still answers
 *     nothing and gets its own finding rather than an alarm.
 *
 * A thrown read is still a real failure and still reads `broken`. What separates
 * them is whether an answer arrived, which is a fact the caller has and this module
 * cannot re-derive — exactly like `not-attempted` and for the same reason.
 */
export const SPACE_FIGURE_SOURCES = ['not-attempted', 'read-threw', 'read-carried-no-figure'] as const

/**
 * What happened to the read of this account's own STORED ITEM BYTES, as a closed
 * set.
 *
 * *** THE ROW THIS FIELD EXISTS FOR IS THE OPERATOR'S ACTUAL COMPLAINT. *** The
 * Space block reported uploaded-FILE bytes and nothing else, so an account whose
 * storage is ten thousand notes and no attachments read "0 MB" — or, more often,
 * nothing at all. Notes are the storage. The server now answers them from
 * `GET /v1/items/storage-usage`, and this set is why an empty row still says
 * something.
 *
 * `not-attempted` — nothing in this build asked. A gap in the CALLER.
 * `endpoint-absent` — the request completed as a 404. That is a SERVER too old to
 * carry the endpoint, which is a real and common state while a fleet is being
 * upgraded and is not a fault in the deployment that is running.
 * `read-threw` — no answer arrived, or one arrived as an error. A symptom.
 * `reported` — the figure is in hand. The rows carry it.
 *
 * `endpoint-absent` is kept apart from `read-threw` for the same reason
 * `read-carried-no-figure` is kept apart from it above: "this build does not have
 * it yet" and "this deployment is failing" send an operator to two completely
 * different places, and merging them sends half of them to the wrong one.
 */
export const ITEM_USAGE_READINGS = ['not-attempted', 'endpoint-absent', 'read-threw', 'reported'] as const

export type ItemUsageReading = (typeof ITEM_USAGE_READINGS)[number]

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What the item-bytes row prints when no
 * figure arrived, and whether that is a claim about anything.
 *
 * Every member reads as an absence, never as a zero: not one of these states
 * establishes that the account stores nothing, and a `0` here would be the single
 * most misleading value this block could print — it is the answer the operator
 * was already given by a pane that was not measuring notes at all.
 */
const ITEM_USAGE_ABSENCE: Record<ItemUsageReading, AccountValue> = {
  'not-attempted': worded('adminDiagAccountValueNotReadByCaller'),
  'endpoint-absent': worded('adminDiagAccountValueNotAnsweredByBuild'),
  'read-threw': worded('adminDiagAccountValueReadDidNotArrive'),
  reported: plain(safeConstant('not reported')),
}

/**
 * WHICH HALVES of this account's storage the published total actually contains,
 * as a closed set.
 *
 * A total is only worth printing beside a statement of what it covers, because
 * the two halves come from two different services and either can be missing while
 * the other is perfect.
 *
 * `items-and-files` — both measured from a server figure. The complete answer.
 * `items-and-no-files` — the item total is measured and this account holds NO
 *   file, so the file half contributes nothing. It is derived from the census and
 *   from a server that ANSWERED carrying no usage figure, never from a file read
 *   that merely failed: the first establishes that there is nothing to count, the
 *   second establishes nothing at all.
 * `items-only` — the item total is measured and the file total is NOT established.
 *   The figure is a FLOOR and the row says so; it is still published because an
 *   account's note payload is the larger half for most people and withholding it
 *   over a missing attachment figure reports nothing twice.
 *
 * There is deliberately no `files-only`: a total that omits the item half is not
 * a total of anything, and the item rows above already say why it is absent.
 */
export const STORAGE_TOTAL_COVERAGE = ['items-and-files', 'items-and-no-files', 'items-only'] as const

export type StorageTotalCoverage = (typeof STORAGE_TOTAL_COVERAGE)[number]

export type SpaceFigureSource = (typeof SPACE_FIGURE_SOURCES)[number]

/**
 * What happened to the per-account feature-flag read, as a closed set.
 *
 * *** THE SECOND MEMBER IS THE ONE THAT MATTERS. *** The endpoint is admin-gated,
 * so a perfectly healthy non-admin session simply cannot read its own flags. That
 * emptiness is a property of the SURFACE, not of the account or the deployment,
 * and rendering it the same way as a failed read would send an ordinary user
 * looking for a fault that does not exist.
 *
 * `read-carried-no-flags` is kept apart from `read-threw` for the same reason the
 * Space block keeps them apart: an answer that arrived carrying nothing is a
 * server that does not publish the field, and a request that never completed is a
 * symptom. Only the second is a failure.
 */
export const ACCOUNT_FLAG_READINGS = ['not-attempted', 'admin-required', 'read-threw', 'read-carried-no-flags'] as const

export type AccountFlagReading = (typeof ACCOUNT_FLAG_READINGS)[number]

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What a flag row prints when no flag
 * arrived, and whether that is a claim about anything.
 *
 * Every member reads `undetermined` with absent evidence: not one of these states
 * establishes whether the flag is on, and the difference between them is WHY the
 * row is empty — which is what the operator needs in order to know whether to do
 * anything about it.
 */
const ACCOUNT_FLAG_ABSENCE: Record<AccountFlagReading, AccountValue> = {
  'not-attempted': worded('adminDiagAccountValueNotReadByCaller'),
  'admin-required': worded('adminDiagAccountValueAdminOnly'),
  'read-threw': worded('adminDiagAccountValueReadDidNotArrive'),
  'read-carried-no-flags': plain(safeConstant('not reported')),
}

/**
 * Whether this ACCOUNT has any uploaded file, as a closed set — the signal that
 * turns "no usage figure" from an alarm into a statement of fact.
 *
 * `present` — at least one file item exists, so an upload has succeeded. A server
 * with no usage figure for such an account has lost the bookkeeping.
 * `none` — the local item collection finished loading and holds no file item. There
 * is nothing for the server to have a figure about.
 * `not-loaded` — the local database has not finished loading. An empty collection
 * establishes NOTHING here and must never be read as `none`.
 *
 * *** THE THIRD MEMBER IS THE WHOLE POINT. *** A collection answering `[]` for both
 * "none" and "not read yet" is a trap this repo has already been caught by, and
 * `[]` is what `items` answers for the entire window between launch and the cold
 * load completing. The caller reads `sync.isDatabaseLoaded()` — which flips only
 * after the cold load's own completeness check — and sends `not-loaded` until it
 * is true, so this module never has to guess which `[]` it was handed.
 *
 * A STATE, never a count: the number of files in one person's vault is a fact about
 * that person, the diagnosis needs only "any or none", and a set with three members
 * cannot be made to carry a quantity later by accident.
 */
export const ACCOUNT_FILE_CENSUS = ['present', 'none', 'not-loaded'] as const

export type AccountFileCensus = (typeof ACCOUNT_FILE_CENSUS)[number]

export type AccountObservations = {
  /** A local session object exists. A LOCAL fact: it says nothing about the server accepting it. */
  signedIn?: boolean
  /** Signed into a first-party server, which is what makes the quota rows readable at all. */
  firstPartyServer?: boolean
  /** `featuresController.isAdminUser()` — this client's own cached role claim. */
  clientBelievesAdmin?: boolean
  /** Role NAMES. Admitted against `ACCOUNT_ROLES`; anything else is counted, never printed. */
  roles?: readonly string[]
  /** `isEntitledToSharedVaults()` — the gate THIS CLIENT applies before offering collaboration. */
  entitledToSharedVaults?: boolean
  /** Whether an online subscription exists at all. */
  subscriptionPresent?: boolean
  /** The server's plan name. Admitted against `SUBSCRIPTION_PLANS`. */
  subscriptionPlan?: string
  subscriptionCancelled?: boolean
  /**
   * Seconds until the subscription ends; negative once it has. A DURATION, never
   * the instant: an expiry date pins an account to a purchase, and the diagnostic
   * question is only "how long is left".
   */
  subscriptionEndsInSeconds?: number
  /** A first-party OFFLINE subscription, which entitles features with no online record. */
  offlineSubscription?: boolean
  /** `FileUploadBytesUsed`, the subscription setting. A capacity fact. */
  fileUploadBytesUsed?: number
  /** `FileUploadBytesLimit`. `-1` is the only unlimited sentinel; `0` refuses every upload. */
  fileUploadBytesLimit?: number
  /**
   * The bytes of SYNCED ITEM payload this account holds on the server, from
   * `GET /v1/items/storage-usage`. A capacity fact and the larger half of most
   * accounts' storage.
   *
   * DERIVED SERVER-SIDE from `items.content_size` at read time — not a counter
   * kept beside the items, so there is nothing to drift. Absent means the read did
   * not produce one, and `itemUsageReading` says why; it NEVER means zero. A
   * measured zero arrives as `0` and is a figure.
   */
  itemBytesUsed?: number
  /**
   * Whether `itemBytesUsed` covers EVERY item this account holds.
   *
   * `items.content_size` is nullable — it was added by migration over a table that
   * already had rows — so an account can hold items whose size was never recorded.
   * The server counts those separately and the caller reduces the count to this
   * boolean, because the number of unmeasured items is a fact about the size of
   * one person's vault and the diagnosis needs only "is the figure whole".
   * `false` makes the total a FLOOR, which the block says out loud rather than
   * printing a number that is quietly too small.
   */
  itemBytesComplete?: boolean
  /**
   * WHY `itemBytesUsed` is absent, when it is, as one of `ITEM_USAGE_READINGS`.
   *
   * Typed wide so an unrecognised value collapses through `safeEnum` rather than
   * printing, exactly like the census, plan and allowance-origin fields. Absent
   * means not even this is known.
   */
  itemUsageReading?: string
  /**
   * WHERE `fileUploadBytesLimit` came from, as one of `FILE_ALLOWANCE_ORIGINS`.
   *
   * Typed wide so an unrecognised value collapses through `safeEnum` rather than
   * printing, exactly like the role, plan and census fields. Absent means the
   * server did not say — which every server before the effective-allowance answer
   * does, and which is reported as such rather than guessed at.
   */
  fileAllowanceOrigin?: string
  /**
   * Local origin bytes in use, from `navigator.storage.estimate().usage`.
   *
   * *** THIS FIELD HAD NO PRODUCER AND THE ROW IT FEEDS COULD NEVER FILL. *** It
   * was declared here and supplied by nothing, so "Local usage against the soft
   * cap" read "not reported" on every deployment forever while the row beside it
   * reported the cap perfectly — the exact shape of a gate that is present,
   * passing and incapable of firing. The caller now reads the estimate it was
   * already making for the Browser section's quota rows and hands the usage here.
   *
   * ORIGIN bytes, not account bytes: this is what the BROWSER is storing for this
   * origin on this machine, which is a different number from the server-side
   * total above and is compared only against the user's own advisory cap.
   */
  localUsageBytes?: number
  /** `PrefKey.StorageMaxUsageBytes`. `0` means the user set no cap. ADVISORY: never blocks a write. */
  localSoftCapBytes?: number
  /**
   * WHY the server space figures are absent, when they are — which is a different
   * fact from their being absent and must never render the same way.
   *
   * An all-"not reported" Space block was read here as cosmetic noise and then
   * measured as the only trace in a whole report of a completely broken files
   * subsystem: the operator's attachments were failing and their usage read zero,
   * and this block's silence was the symptom rather than a gap in the panel. Those
   * two are the same defect class as a collection answering `[]` for both "none"
   * and "not read yet", and this field is what keeps them apart.
   *
   * Absent means not even this is known.
   */
  spaceFigureSource?: SpaceFigureSource
  /**
   * Whether this account has any uploaded file, as one of `ACCOUNT_FILE_CENSUS`.
   * Typed wide so an unrecognised value collapses through `safeEnum` rather than
   * printing, exactly like the role and plan fields.
   *
   * Read from SYNCED ITEMS, not from an endpoint: the file list is already in this
   * client's own collection, so the question "has an upload ever succeeded" costs
   * no request and discloses nothing — and the answer is what decides whether a
   * missing usage figure is a defect or simply nothing to report.
   */
  fileCensus?: string
  /** `payload.protocol.version`, for context beside the consumability row. */
  protocolVersion?: number
  /** `payload.protocol.serverOperations`. Compared against this build's own two lists. */
  serverOperations?: readonly string[]
  /**
   * The transport's current fallback reason, typed as the protocol's own union.
   * Read for exactly ONE account-scoped fact — `live-sync-disabled` — and never
   * rendered: what the transport is doing belongs to the WebSocket section.
   */
  fallbackReason?: SyncFallbackReason
  /**
   * The EFFECTIVE per-account `LIVE_SYNC_ENABLED`, resolved by the caller from
   * `GET /v1/admin/users/:userUuid/feature-flags`.
   *
   * EFFECTIVE, not raw: the endpoint reports an unset flag as `null` and the
   * server reads that as enabled, so the caller applies the server's own rule
   * (`absent or anything but 'false'` is on) and hands over a boolean. Absent here
   * therefore means the READ did not happen or did not land — never that the flag
   * is unset — and `flagReading` says which.
   */
  liveSyncEnabledForAccount?: boolean
  /** The effective `COLLABORATION_ENABLED`, resolved the same way. */
  collaborationEnabledForAccount?: boolean
  /**
   * WHY the two flags are absent, when they are, as one of `ACCOUNT_FLAG_READINGS`.
   *
   * The admin-gated 403 is the member that earns this field: a non-admin session
   * cannot read its own flags, and that must not render as a failed read. Typed as
   * the closed union rather than a wide string because the CALLER produces it from
   * its own request — there is no server enum here to be lenient about.
   */
  flagReading?: AccountFlagReading
}

export type AccountSectionInput = {
  /** Absent until the caller has gathered anything; every row then reads "not reported". */
  observations?: AccountObservations
  /** This pane's own admin request, which is the only probe of the role it needs. */
  adminAccess?: AdminAccessReading
  /** Every registered check, run or not. This section renders its own as rows. */
  checks?: readonly CheckReading[]
  /** The direct observations a capped row here can point at. Absent: none was made. */
  witnesses?: WitnessBoard
}

/* -------------------------------------------------------------------------- */
/* Reductions, each exported so each is testable on its own                   */
/* -------------------------------------------------------------------------- */

function wholeBytes(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/** Whole binary megabytes, rounded DOWN, so `0` honestly means "under one". */
export function wholeMegabytes(bytes: number | undefined): number | undefined {
  const usable = wholeBytes(bytes)
  return usable === undefined ? undefined : Math.floor(usable / BYTES_PER_MB)
}

/**
 * Whole megabytes for the PARTS of a total, such that the parts add up to it.
 *
 * *** EACH FIGURE USED TO BE ROUNDED ALONE. *** 0.78 MB of notes and 1.34 MB of
 * files are 2.11 MB together, and three independent floors print that as
 * "items: 0", "files: 1", "total: 2" — three true statements whose sum is false,
 * in the one block whose job is to say how much an account is storing. A reader
 * cannot tell a rounding artefact from a third component nobody listed.
 *
 * So the TOTAL is rounded once, down, exactly as before, and the parts are
 * apportioned to it by largest remainder: each takes its own floor, and the
 * megabytes the floors lost go to the parts that were closest to the next one.
 * Every part is still within one megabyte of its true figure — it is its floor or
 * its floor plus one — and the parts now always sum to the total. A tie goes to
 * the earlier part, so the result does not depend on anything but the inputs.
 *
 * Negative, non-finite and non-numeric inputs are refused by the caller: this is
 * handed bytes that already passed `wholeBytes`.
 */
export function apportionWholeMegabytes(partsInBytes: readonly number[]): { parts: number[]; total: number } {
  const exact = partsInBytes.map((bytes) => bytes / BYTES_PER_MB)
  const parts = exact.map((megabytes) => Math.floor(megabytes))
  const total = Math.floor(partsInBytes.reduce((sum, bytes) => sum + bytes, 0) / BYTES_PER_MB)

  let owed = total - parts.reduce((sum, megabytes) => sum + megabytes, 0)
  const byRemainder = exact
    .map((megabytes, index) => ({ index, remainder: megabytes - Math.floor(megabytes) }))
    .sort((left, right) => right.remainder - left.remainder || left.index - right.index)
  for (const { index } of byRemainder) {
    if (owed <= 0) {
      break
    }
    parts[index] += 1
    owed -= 1
  }

  return { parts, total }
}

/**
 * How much of the account's file allowance is in use, as a fraction, or
 * `undefined` where the question does not apply (no limit, no allowance, nothing
 * measured). Never a division by zero and never a fabricated zero.
 */
export function fileQuotaFraction(used: number | undefined, limit: number | undefined): number | undefined {
  const usableLimit = wholeBytes(limit)
  const usableUsed = wholeBytes(used)
  if (usableLimit === undefined || usableLimit <= 0 || usableUsed === undefined) {
    return undefined
  }
  return usableUsed / usableLimit
}

/**
 * The allowance as one of five closed states.
 *
 * ABSENT IS NOT ZERO, in both directions. A limit nobody reported produces no
 * state at all, because a missing limit read as `0` would claim every upload is
 * refused, and read as unlimited would claim the opposite — and a USED figure
 * nobody reported cannot be turned into "room available" either, which is the
 * flattering direction and therefore the dangerous one.
 */
export function describeFileQuota(used: number | undefined, limit: number | undefined): FileQuotaState | undefined {
  if (limit === -1) {
    return 'unlimited'
  }
  if (limit === 0) {
    return 'no-allowance'
  }

  const fraction = fileQuotaFraction(used, limit)
  if (fraction === undefined) {
    return undefined
  }
  if (fraction >= 1) {
    return 'exhausted'
  }
  return fraction >= FILE_QUOTA_NEAR_FRACTION ? 'nearly-full' : 'room-available'
}

/**
 * How the origin's local usage stands against the user's OWN advisory cap, as a
 * closed three-state answer.
 *
 * *** THE THIRD STATE IS WHY THIS IS A FUNCTION. *** The row was a two-way
 * boolean, so `0` — which is this preference's documented default and means "no
 * cap" — produced neither answer and the row read "not reported" on every
 * deployment where nobody had set one. That is the commonest case by far, and
 * "not reported" invites the operator to go looking for a read that failed. There
 * is nothing to look for: a cap of zero IS an answer, and it is established by
 * the cap alone, so it is given whether or not the usage was measured.
 *
 * `undefined` stays reserved for the one honest absence: a cap IS set and the
 * browser's usage was not measured. A missing usage figure must never read
 * "within the cap", which is the flattering direction.
 */
export const SOFT_CAP_COMPARISONS = ['no-cap', 'over', 'within'] as const

export type SoftCapComparison = (typeof SOFT_CAP_COMPARISONS)[number]

const SOFT_CAP_VALUE: Record<SoftCapComparison, AccountValue> = {
  'no-cap': worded('adminDiagAccountValueNoCapToExceed'),
  over: worded('adminDiagAccountValueOverCap'),
  within: worded('adminDiagAccountValueWithinCap'),
}

export function describeSoftCapComparison(
  usageBytes: number | undefined,
  capBytes: number | undefined,
): SoftCapComparison | undefined {
  if (capBytes === undefined || !Number.isFinite(capBytes)) {
    return undefined
  }
  if (capBytes <= 0) {
    return 'no-cap'
  }

  const usage = wholeBytes(usageBytes)
  if (usage === undefined) {
    return undefined
  }
  return usage > capBytes ? 'over' : 'within'
}

/**
 * This account's TOTAL server storage, and which halves went into it.
 *
 * *** THE FIGURE THE WHOLE PANE WAS MISSING. *** Space reported uploaded-file
 * bytes and nothing else, so the answer to "how much is this account storing" was
 * at best the smaller half of it and at worst nothing at all.
 *
 * THE ITEM HALF IS LOAD-BEARING: with no item figure there is no total, and this
 * returns `undefined` rather than publishing the file half under a name that
 * claims to be everything. A total that is secretly one component is worse than
 * no total, because it reads as an answer.
 *
 * THE FILE HALF IS ZERO IN EXACTLY ONE CASE, and it is a measured one: the server
 * ANSWERED carrying no usage figure AND this account holds no file item. That is
 * the state `ACCOUNT_SPACE_NOTHING_TO_REPORT` already describes — the usage
 * setting comes into existence on the first successful upload and not before — so
 * "no figure" there is not an unknown, it is the server saying there is nothing to
 * have a figure about. Every other absence leaves the file half OUT and says so
 * through `items-only`. A read that merely threw never produces a zero here: that
 * is the flattering direction and therefore the dangerous one.
 *
 * Both inputs are BYTES; the caller reduces the result to whole megabytes.
 */
export function accountStorageTotal(input: {
  itemBytes: number | undefined
  fileBytes: number | undefined
  fileCensus: AccountFileCensus | undefined
  spaceFigureSource: SpaceFigureSource | undefined
}): { bytes: number; coverage: StorageTotalCoverage } | undefined {
  const items = wholeBytes(input.itemBytes)
  if (items === undefined) {
    return undefined
  }

  const files = wholeBytes(input.fileBytes)
  if (files !== undefined) {
    return { bytes: items + files, coverage: 'items-and-files' }
  }

  if (input.fileCensus === 'none' && input.spaceFigureSource === 'read-carried-no-figure') {
    return { bytes: items, coverage: 'items-and-no-files' }
  }

  return { bytes: items, coverage: 'items-only' }
}

/**
 * The subscription as one of six closed states.
 *
 * An offline subscription is reported where there is no online one rather than
 * being merged into `active`: they entitle the same features and are completely
 * different things to go looking for.
 */
export function describeSubscription(observed: AccountObservations): SubscriptionState | undefined {
  if (observed.subscriptionPresent === true) {
    const endsIn = observed.subscriptionEndsInSeconds
    if (typeof endsIn === 'number' && Number.isFinite(endsIn) && endsIn <= 0) {
      return 'expired'
    }
    if (observed.subscriptionCancelled === true) {
      return 'cancelled-until-end'
    }

    return planIsIncluded(observed) ? 'included' : 'active'
  }

  if (observed.offlineSubscription === true) {
    return 'offline-only'
  }

  return observed.subscriptionPresent === false ? 'none' : undefined
}

/** Everything this client build will accept in a handshake: consumed plus recognised. */
const CONSUMABLE_OPERATIONS: ReadonlySet<string> = new Set<string>([
  ...CLIENT_SYNC_OPERATIONS,
  ...CLIENT_RECOGNIZED_ONLY_OPERATIONS,
])

/**
 * How many advertised operations this client build has no handler for.
 *
 * COUNTED, NEVER NAMED. An operation this build does not recognise is by
 * definition outside every closed set it owns, so its name is a server-supplied
 * string of unknown content — exactly the case `safeEnum` refuses rather than
 * repairs. The count answers the diagnostic question; the name would only add
 * bytes this module is not allowed to vouch for.
 */
/**
 * How many reported roles this build has no name for.
 *
 * COUNTED, NEVER ECHOED, for the same reason as an unconsumable operation: a role
 * name is a closed enum only while it is one of the four this build declares, and
 * anything else is a server-supplied string of unknown content. This section is
 * the one place in the pane where such a string could be an identifier, so the
 * count is the whole of what is reported.
 */
export function unrecognisedRoleCount(roles: readonly string[] | undefined): number | undefined {
  return roles === undefined
    ? undefined
    : roles.filter(
        (candidate) => typeof candidate !== 'string' || !(ACCOUNT_ROLES as readonly string[]).includes(candidate),
      ).length
}

export function unconsumableOperationCount(operations: readonly string[] | undefined): number | undefined {
  if (operations === undefined) {
    return undefined
  }
  return operations.filter((operation) => typeof operation === 'string' && !CONSUMABLE_OPERATIONS.has(operation)).length
}

/* -------------------------------------------------------------------------- */
/* Row helpers                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Absent is not false, held structurally rather than remembered.
 *
 * Every directly-observed row in this file routes through here, so a row cannot
 * claim direct evidence for something nobody measured. The failure it prevents is
 * a row reading "not reported" with a confident tone behind it, which is the panel
 * asserting it looked when it did not.
 */
function absentOr(observed: unknown, verdict: Verdict): { verdict: Verdict; evidence: Evidence } {
  return observed === undefined || observed === null
    ? { verdict: 'undetermined', evidence: EVIDENCE_ABSENT }
    : { verdict, evidence: EVIDENCE_DIRECT }
}

type AccountRowName =
  | 'SignedIn'
  | 'FirstParty'
  | 'ClientAdmin'
  | 'ServerAdmin'
  | 'RolesHeld'
  | 'RoleAdmin'
  | 'RolePro'
  | 'RoleCore'
  | 'RoleVaults'
  | 'UnrecognisedRoles'
  | 'Subscription'
  | 'SubscriptionPlan'
  | 'SubscriptionEnds'
  | 'FileAllowanceUsed'
  | 'FileAllowance'
  | 'AllowanceOrigin'
  | 'FileBytes'
  | 'ItemBytes'
  | 'ItemUsageRead'
  | 'ItemCompleteness'
  | 'TotalStorage'
  | 'TotalCoverage'
  | 'LocalUsage'
  | 'SoftCap'
  | 'SoftCapComparison'
  | 'FileCensus'
  | 'SessionAccepted'
  | 'UploadRoom'
  | 'LiveSync'
  | 'Collaboration'
  | 'SharedVaults'
  | 'Unconsumable'
  | 'ProtocolVersion'

/** A row's label, note and value: English for the report, keys for the screen. */
function accountRow(
  name: AccountRowName,
  value: AccountValue,
): Pick<DiagnosticRowInput, 'label' | 'value' | 'note' | 'ui'> {
  const label = `adminDiagAccount${name}` as const
  const note = `adminDiagAccount${name}Note` as const
  return {
    label: safeConstant(englishDiagnosticsUi[label]),
    value: value.value,
    note: englishDiagnosticsUi[note],
    ui: { label, note, ...(value.ui === undefined ? {} : { value: value.ui }) },
  }
}

type AccountFindingName =
  | 'AdminRole'
  | 'SpaceReadFailed'
  | 'UsageUnrecorded'
  | 'NothingToReport'
  | 'FigureUnexplained'
  | 'AllowanceUnreported'
  | 'SpaceNotRead'
  | 'StorageEndpointAbsent'
  | 'StorageReadFailed'
  | 'StorageNotRead'
  | 'StoragePartial'
  | 'SignedOut'
  | 'QuotaExhausted'
  | 'QuotaNear'
  | 'LiveSyncDisabled'
  | 'ClientGap'

function accountFindingCopy(name: AccountFindingName): Pick<DiagnosticFindingInput, 'title' | 'detail' | 'ui'> {
  const title = `adminDiagAccountFinding${name}Title` as const
  const detail = `adminDiagAccountFinding${name}Detail` as const
  return { title: englishDiagnosticsUi[title], detail: englishDiagnosticsUi[detail], ui: { title, detail } }
}

function accountBlockCopy(
  heading: DiagnosticUiKey,
  description: DiagnosticUiKey,
): Pick<DiagnosticBlock, 'heading' | 'description' | 'ui'> {
  return {
    heading: safeConstant(englishDiagnosticsUi[heading]),
    description: englishDiagnosticsUi[description],
    ui: { heading, description },
  }
}

function observedRow(
  input: Pick<DiagnosticRowInput, 'label' | 'value' | 'note' | 'ui'> & { observed: unknown; verdict: Verdict },
): DiagnosticRow {
  return diagnosticRow({
    label: input.label,
    value: input.value,
    ...absentOr(input.observed, input.verdict),
    note: input.note,
    ui: input.ui,
  })
}

/** A row driven by one of the two readings of this pane's own admin request. */
function readingRow(name: AccountRowName, reading: ReadingVerdict): DiagnosticRow {
  return diagnosticRow({
    ...accountRow(name, reading.value),
    verdict: reading.verdict,
    evidence: reading.direct ? EVIDENCE_DIRECT : EVIDENCE_ABSENT,
  })
}

/* -------------------------------------------------------------------------- */
/* Remedies, owned by this module                                             */
/* -------------------------------------------------------------------------- */

/**
 * Two of this section's three remedies are an action by the person at the
 * keyboard — sign in, sign out and back in, delete some attachments — which is
 * what `device` means and what the "On this device" chip says before a word of the
 * steps has been read.
 *
 * TWO FINDINGS HERE DELIBERATELY CARRY NO REMEDY, and that is a judgement rather
 * than an omission. `ACCOUNT_LIVE_SYNC_DISABLED` is fixed by flipping a PER-ACCOUNT
 * switch in Admin → Users, and none of the seven efforts describes that: `restart`
 * would tell an operator to bounce a container for a setting that applies at once,
 * and `none` ("Not fixable here") would be flatly false for something fixable two
 * clicks away. The chip can only carry one fact and a wrong one is worse than
 * none, so the location goes in the finding's own prose instead. The same reasoning
 * covers the collaboration switch. An `account-setting` effort would fix both, and
 * `diagnosticRemedies.ts` is not this module's to edit.
 */
const ON_THIS_DEVICE: RemedyEffort = 'device'

function remedyForSignedOut(): Remedy {
  return {
    code: 'ACCOUNT_SIGNED_OUT',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedySignedOutSummary',
      ['adminDiagAccountRemedySignedOutStepSignIn', 'adminDiagAccountRemedySignedOutStepCookies'],
      ['adminDiagAccountRemedySignedOutBecause'],
    ),
    effort: ON_THIS_DEVICE,
    basis: 'verified',
  }
}

function remedyForRefusedAdminRole(): Remedy {
  return {
    code: 'ADMIN_ROLE_NOT_ON_SESSION',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyAdminRoleSummary',
      [
        'adminDiagAccountRemedyAdminRoleStepResignIn',
        'adminDiagAccountRemedyAdminRoleStepGrant',
        'adminDiagAccountRemedyAdminRoleStepNoConfig',
      ],
      ['adminDiagAccountRemedyAdminRoleBecause403', 'adminDiagAccountRemedyAdminRoleBecause401'],
    ),
    effort: ON_THIS_DEVICE,
    basis: 'verified',
  }
}

/**
 * *** THE TEN REMEDIES THIS SECTION'S FINDINGS SHIPPED WITHOUT. ***
 *
 * Ten of the 17 remedy-less findings in this directory were here, which is not a
 * coincidence: the Space block's whole design is to keep the KINDS of empty apart,
 * and an arm whose only job is to name a kind of empty reads as though there were
 * nothing to say. There is, and the ten sentences differ from each other far more
 * than the findings do — a server too old to answer, a read that never arrived, a
 * caller that never asked and an account that has never uploaded anything need a
 * newer server, a repaired service, a client release and nothing at all
 * respectively.
 *
 * Two of them are the reason `diagnosticRemedies.ts` gained members:
 * `upgrade-server`, because `client-update` sends the operator after a client
 * release that would change nothing, and `no-action`, because `none` renders
 * "Not fixable here" over an account that is working perfectly.
 */
function remedyForFailedSpaceRead(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_READ_FAILED',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedySpaceReadFailedSummary',
      [
        'adminDiagAccountRemedySpaceReadFailedStepBackend',
        'adminDiagAccountRemedySpaceReadFailedStepSession',
        'adminDiagAccountRemedySpaceReadFailedStepFiles',
        'adminDiagAccountRemedySpaceReadFailedStepReread',
      ],
      ['adminDiagAccountRemedySpaceReadFailedBecause'],
    ),
    effort: 'peer-service',
    basis: 'verified',
  }
}

function remedyForUnrecordedSpaceUsage(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_USAGE_UNRECORDED',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyUsageUnrecordedSummary',
      [
        'adminDiagAccountRemedyUsageUnrecordedStepQueue',
        'adminDiagAccountRemedyUsageUnrecordedStepWorker',
        'adminDiagAccountRemedyUsageUnrecordedStepRecalculate',
        'adminDiagAccountRemedyUsageUnrecordedStepUploads',
      ],
      ['adminDiagAccountRemedyUsageUnrecordedBecauseMeasured', 'adminDiagAccountRemedyUsageUnrecordedBecauseCause'],
    ),
    effort: 'peer-service',
    basis: 'verified',
  }
}

function remedyForNothingToReport(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_NOTHING_TO_REPORT',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyNothingToReportSummary',
      [],
      ['adminDiagAccountRemedyNothingToReportBecauseRead', 'adminDiagAccountRemedyNothingToReportBecauseNotFault'],
    ),
    effort: 'no-action',
    basis: 'verified',
  }
}

function remedyForUnexplainedSpaceFigure(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_FIGURE_UNEXPLAINED',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyFigureUnexplainedSummary',
      ['adminDiagAccountRemedyFigureUnexplainedStepWait', 'adminDiagAccountRemedyFigureUnexplainedStepNoChange'],
      ['adminDiagAccountRemedyFigureUnexplainedBecause'],
    ),
    effort: 'wait',
    basis: 'verified',
  }
}

function remedyForUnreportedAllowance(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_ALLOWANCE_UNREPORTED',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyAllowanceUnreportedSummary',
      [
        'adminDiagAccountRemedyAllowanceUnreportedStepUpgrade',
        'adminDiagAccountRemedyAllowanceUnreportedStepNoLimit',
        'adminDiagAccountRemedyAllowanceUnreportedStepHeadroom',
      ],
      ['adminDiagAccountRemedyAllowanceUnreportedBecause'],
    ),
    effort: 'upgrade-server',
    basis: 'verified',
  }
}

function remedyForUnaskedSpaceRead(): Remedy {
  return {
    code: 'ACCOUNT_SPACE_NOT_READ',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedySpaceNotReadSummary',
      ['adminDiagAccountRemedySpaceNotReadStepUnread', 'adminDiagAccountRemedySpaceNotReadStepClient'],
      ['adminDiagAccountRemedyCallerNotAttemptedBecause'],
    ),
    effort: 'client-update',
    basis: 'verified',
  }
}

function remedyForAbsentStorageEndpoint(): Remedy {
  return {
    code: 'ACCOUNT_STORAGE_ENDPOINT_ABSENT',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyStorageEndpointAbsentSummary',
      [
        'adminDiagAccountRemedyStorageEndpointAbsentStepUpgrade',
        'adminDiagAccountRemedyStorageEndpointAbsentStepNotEmpty',
        'adminDiagAccountRemedyStorageEndpointAbsentStepNoConfig',
      ],
      ['adminDiagAccountRemedyStorageEndpointAbsentBecause'],
    ),
    effort: 'upgrade-server',
    basis: 'verified',
  }
}

function remedyForFailedStorageRead(): Remedy {
  return {
    code: 'ACCOUNT_STORAGE_READ_FAILED',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyStorageReadFailedSummary',
      [
        'adminDiagAccountRemedyStorageReadFailedStepBackend',
        'adminDiagAccountRemedyStorageReadFailedStepSession',
        'adminDiagAccountRemedyStorageReadFailedStepNotes',
        'adminDiagAccountRemedyStorageReadFailedStepUnread',
      ],
      ['adminDiagAccountRemedyStorageReadFailedBecause'],
    ),
    effort: 'peer-service',
    basis: 'verified',
  }
}

function remedyForUnaskedStorageRead(): Remedy {
  return {
    code: 'ACCOUNT_STORAGE_NOT_READ',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyStorageNotReadSummary',
      ['adminDiagAccountRemedyStorageNotReadStepUnread', 'adminDiagAccountRemedyStorageNotReadStepClient'],
      ['adminDiagAccountRemedyCallerNotAttemptedBecause'],
    ),
    effort: 'client-update',
    basis: 'verified',
  }
}

function remedyForPartialStorageTotal(): Remedy {
  return {
    code: 'ACCOUNT_STORAGE_TOTAL_PARTIAL',
    ...localizedRemedyCopy(
      'adminDiagAccountRemedyStoragePartialSummary',
      [
        'adminDiagAccountRemedyStoragePartialStepRecalculate',
        'adminDiagAccountRemedyStoragePartialStepExpect',
        'adminDiagAccountRemedyStoragePartialStepSafe',
      ],
      ['adminDiagAccountRemedyStoragePartialBecauseReported', 'adminDiagAccountRemedyStoragePartialBecauseMigration'],
    ),
    effort: 'account-setting',
    basis: 'verified',
  }
}

function remedyForFileQuota(exhausted: boolean): Remedy {
  return {
    code: 'ACCOUNT_FILE_QUOTA_NEARLY_FULL',
    ...localizedRemedyCopy(
      exhausted ? 'adminDiagAccountRemedyQuotaExhaustedSummary' : 'adminDiagAccountRemedyQuotaNearSummary',
      [
        'adminDiagAccountRemedyQuotaStepDelete',
        'adminDiagAccountRemedyQuotaStepRaise',
        exhausted ? 'adminDiagAccountRemedyQuotaExhaustedStepExpect' : 'adminDiagAccountRemedyQuotaNearStepExpect',
      ],
      [
        exhausted
          ? 'adminDiagAccountRemedyQuotaExhaustedBecause'
          : {
              key: 'adminDiagAccountRemedyQuotaNearBecause',
              values: { percent: String(Math.round(FILE_QUOTA_NEAR_FRACTION * 100)) },
            },
        'adminDiagAccountRemedyQuotaBecauseBuckets',
      ],
    ),
    effort: ON_THIS_DEVICE,
    basis: 'verified',
  }
}

/* -------------------------------------------------------------------------- */
/* Block 1: who this session is, and what it may do                          */
/* -------------------------------------------------------------------------- */

/**
 * The role-list row's value when nothing produces the names. Not `NOT_PUBLISHED`:
 * the gap here is a CLIENT surface rather than a server endpoint, and sending an
 * operator to look for a missing server field would be the same wrong errand in a
 * new direction.
 *
 * It is a NOT-AVAILABLE-HERE value, and it used to be a plain constant. A plain
 * constant is read as an answer, so the copyable report marked this row "a value
 * arrived" and the row beside it in the census was counted among the facts —
 * while the screen, working from the same row's evidence, called it Unknown. The
 * value now carries the reading itself, so the two cannot disagree again.
 */
const ROLE_NAMES_UNPUBLISHED = safeNotAvailableHere('no client surface exposes the role names')

function buildAccessBlock(observed: AccountObservations, reading: AdminReading, witness: WitnessOf): DiagnosticBlock {
  const roles = observed.roles
  const held = (role: AccountRole): boolean | undefined => {
    return roles === undefined ? undefined : roles.some((candidate) => candidate === role)
  }
  const unrecognisedRoles = unrecognisedRoleCount(roles)

  const subscription = describeSubscription(observed)
  const endsIn = observed.subscriptionEndsInSeconds

  const rows: DiagnosticRow[] = [
    diagnosticRow({
      ...accountRow(
        'SignedIn',
        wordedState(observed.signedIn, 'adminDiagAccountValueSignedIn', 'adminDiagAccountValueSignedOut'),
      ),
      ...absentOr(observed.signedIn, observed.signedIn === true ? 'healthy' : 'broken'),
    }),
    observedRow({
      ...accountRow('FirstParty', plain(safeYesNo(observed.firstPartyServer))),
      observed: observed.firstPartyServer,
      verdict: 'informational',
    }),
    diagnosticRow({
      ...accountRow(
        'ClientAdmin',
        wordedState(
          observed.clientBelievesAdmin,
          'adminDiagAccountValueBelievedHeld',
          'adminDiagAccountValueNotBelievedHeld',
        ),
      ),
      verdict:
        observed.clientBelievesAdmin === true
          ? 'healthy'
          : observed.clientBelievesAdmin === false
            ? 'broken'
            : 'undetermined',
      evidence:
        observed.clientBelievesAdmin === undefined
          ? EVIDENCE_ABSENT
          : evidenceProxy({
              observed: { key: 'adminDiagAccountEvidenceCachedRoles' },
              cannotConfirm: { key: 'adminDiagAccountEvidenceServerRoles' },
              necessaryCondition: false,
              // The server's own answer to the admin-gated read this pane is built
              // from. It is the row below; here it is what lets a cached "held"
              // stop reading as unknown once the server has agreed with it.
              confirmedBy: witness('admin-read'),
            }),
    }),
    readingRow('ServerAdmin', ROLE_READING[reading]),
  ]

  /**
   * *** ONE SENTENCE RATHER THAN FIVE EMPTY ROWS, exactly as the admission block
   * in `websocketSection.ts` does it. ***
   *
   * `roles` has no producer: no client surface exposes the role NAMES, only
   * `hasRole()` for one name at a time, and a list assembled from four probes of
   * this build's own four names could not report an unrecognised one — which is
   * the only thing the count row is for. So on every deployment these five rows
   * each rendered "not reported", and five of them in a column reads as five
   * failures rather than as one absent input. The information content is
   * identical and the sentence is the half an operator reads.
   *
   * The rows return the moment anything supplies the list, name by name, and the
   * replacement resolves to `undetermined` — the same verdict each of the five it
   * replaces carried while absent, so collapsing them cannot move this section's
   * worst verdict in either direction. (It claims `informational` and the
   * contract caps that to `undetermined` on absent evidence, which is the right
   * answer arrived at by the right rule rather than by this call site.)
   */
  if (roles === undefined) {
    rows.push(
      diagnosticRow({
        ...accountRow('RolesHeld', plain(ROLE_NAMES_UNPUBLISHED)),
        verdict: 'not-applicable',
        evidence: evidenceNotAvailableHere(
          englishDiagnosticsUi.adminDiagAccountEvidenceRoleNames,
          'adminDiagAccountEvidenceRoleNames',
        ),
      }),
    )
  } else {
    for (const role of ACCOUNT_ROLES) {
      rows.push(
        observedRow({
          ...accountRow(
            ROLE_ROW[role],
            wordedState(held(role), 'adminDiagAccountValueHeld', 'adminDiagAccountValueNotHeld'),
          ),
          observed: held(role),
          verdict: 'informational',
        }),
      )
    }
  }

  if (roles !== undefined) {
    rows.push(
      diagnosticRow({
        ...accountRow('UnrecognisedRoles', plain(safeCount(unrecognisedRoles))),
        ...absentOr(unrecognisedRoles, 'informational'),
      }),
    )
  }

  rows.push(
    diagnosticRow({
      ...accountRow(
        'Subscription',
        subscription === undefined ? plain(safePresence(undefined)) : SUBSCRIPTION_VALUE[subscription],
      ),
      ...absentOr(subscription, subscription === 'expired' ? 'degraded' : 'informational'),
    }),
    observedRow({
      ...accountRow('SubscriptionPlan', plain(safeEnum(observed.subscriptionPlan, SUBSCRIPTION_PLANS))),
      observed: observed.subscriptionPlan,
      verdict: 'informational',
    }),
    diagnosticRow({
      // *** "36499d 23h" WAS NEVER A DURATION. *** An included plan's end date is
      // recomputed on every read as "now, plus a century", so this row counted
      // down from the same number for ever. It does not end; the row says that,
      // on the same evidence that makes the row above read "included".
      ...(subscription === 'included'
        ? {
            ...accountRow('SubscriptionEnds', plain(safeNothingToReport('an included plan does not expire'))),
            verdict: 'not-applicable' as const,
            evidence: evidenceNothingToReport(
              englishDiagnosticsUi.adminDiagAccountEvidenceIncludedPlan,
              'adminDiagAccountEvidenceIncludedPlan',
            ),
          }
        : {
            ...accountRow(
              'SubscriptionEnds',
              typeof endsIn === 'number' && Number.isFinite(endsIn) && endsIn <= 0
                ? worded('adminDiagAccountValueAlreadyEnded')
                : plain(safeDuration(endsIn)),
            ),
            ...absentOr(endsIn, 'informational'),
          }),
    }),
  )

  const findings: DiagnosticFinding[] = []

  if (reading === 'refused-403') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ADMIN_ROLE_NOT_ON_SESSION'),
        ...accountFindingCopy('AdminRole'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForRefusedAdminRole(),
      }),
    )
  }

  return {
    ...accountBlockCopy('adminDiagAccountHeadingAccess', 'adminDiagAccountAccessDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* Block 2: space, measured                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Measurements only, and no verdict anywhere in this block.
 *
 * The headroom VERDICT and its finding live in the requirements block, where the
 * consequence can be stated once. Splitting it this way is deliberate: a section
 * that reports the same quota twice — once as a measurement with a tone and once as
 * a requirement with a tone — reads as two problems, which is how a panel loses a
 * reader who is counting findings.
 */
function buildSpaceBlock(observed: AccountObservations): DiagnosticBlock {
  const fraction = fileQuotaFraction(observed.fileUploadBytesUsed, observed.fileUploadBytesLimit)
  const state = describeFileQuota(observed.fileUploadBytesUsed, observed.fileUploadBytesLimit)
  const usedMb = wholeMegabytes(observed.fileUploadBytesUsed)
  const limitMb = wholeMegabytes(observed.fileUploadBytesLimit)

  const census = ACCOUNT_FILE_CENSUS.find((candidate) => candidate === observed.fileCensus)
  const allowanceOrigin = describeAllowanceOrigin(observed)

  const cap = observed.localSoftCapBytes
  const capSet = cap === undefined ? undefined : cap > 0
  const capComparison = describeSoftCapComparison(observed.localUsageBytes, cap)
  const localUsedMb = wholeMegabytes(observed.localUsageBytes)

  const itemReading = ITEM_USAGE_READINGS.find((candidate) => candidate === observed.itemUsageReading)
  const total = accountStorageTotal({
    itemBytes: observed.itemBytesUsed,
    fileBytes: observed.fileUploadBytesUsed,
    fileCensus: census,
    spaceFigureSource: observed.spaceFigureSource,
  })
  // *** THE THREE FIGURES ARE ROUNDED TOGETHER WHEN THEY ARE ONE SUM. *** Where
  // the total really is the item bytes plus the file bytes, the two parts are
  // apportioned to it, so the rows cannot print "0", "1" and "2". Where the
  // total covers the items alone, each figure is its own floor, as before:
  // there is no sum to keep.
  const bothHalves =
    total?.coverage === 'items-and-files' &&
    wholeBytes(observed.itemBytesUsed) !== undefined &&
    wholeBytes(observed.fileUploadBytesUsed) !== undefined
      ? apportionWholeMegabytes([observed.itemBytesUsed as number, observed.fileUploadBytesUsed as number])
      : undefined
  const itemMb = bothHalves === undefined ? wholeMegabytes(observed.itemBytesUsed) : bothHalves.parts[0]
  const fileUsedMb = bothHalves === undefined ? usedMb : bothHalves.parts[1]
  const totalMb =
    total === undefined ? undefined : bothHalves === undefined ? wholeMegabytes(total.bytes) : bothHalves.total

  const rows: DiagnosticRow[] = [
    diagnosticRow({
      ...accountRow(
        'FileAllowanceUsed',
        state === 'unlimited'
          ? FILE_QUOTA_VALUE.unlimited
          : state === 'no-allowance'
            ? FILE_QUOTA_VALUE['no-allowance']
            : plain(safePercentBucket(fraction)),
      ),
      ...absentOr(state, 'informational'),
    }),
    diagnosticRow({
      ...accountRow(
        'FileAllowance',
        observed.fileUploadBytesLimit === -1 ? FILE_QUOTA_VALUE.unlimited : plain(safeCount(limitMb)),
      ),
      ...absentOr(observed.fileUploadBytesLimit, 'informational'),
    }),
    diagnosticRow({
      // The origin as RESOLVED, when it is one this build knows; the raw value
      // goes through the same closed tuple otherwise, so an unrecognised origin
      // still collapses to a constant instead of being printed.
      ...accountRow(
        'AllowanceOrigin',
        plain(safeEnum(allowanceOrigin ?? observed.fileAllowanceOrigin, FILE_ALLOWANCE_ORIGINS)),
      ),
      ...absentOr(allowanceOrigin, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('FileBytes', plain(safeCount(fileUsedMb))),
      ...absentOr(observed.fileUploadBytesUsed, 'informational'),
    }),
    diagnosticRow({
      ...accountRow(
        'ItemBytes',
        observed.itemBytesUsed === undefined
          ? itemReading === undefined
            ? plain(safeCount(undefined))
            : ITEM_USAGE_ABSENCE[itemReading]
          : plain(safeCount(itemMb)),
      ),
      ...absentOr(observed.itemBytesUsed, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('ItemUsageRead', plain(safeEnum(observed.itemUsageReading, ITEM_USAGE_READINGS))),
      ...absentOr(itemReading, 'informational'),
    }),
    diagnosticRow({
      ...accountRow(
        'ItemCompleteness',
        wordedState(
          observed.itemBytesComplete,
          'adminDiagAccountValueEveryItemMeasured',
          'adminDiagAccountValueSomeItemsUnmeasured',
        ),
      ),
      ...absentOr(observed.itemBytesComplete, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('TotalStorage', plain(safeCount(totalMb))),
      ...absentOr(total, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('TotalCoverage', plain(safeEnum(total?.coverage, STORAGE_TOTAL_COVERAGE))),
      ...absentOr(total?.coverage, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('LocalUsage', plain(safeCount(localUsedMb))),
      ...absentOr(observed.localUsageBytes, 'informational'),
    }),
    diagnosticRow({
      ...accountRow(
        'SoftCap',
        capSet === false ? worded('adminDiagAccountValueNoCap') : plain(safeState(capSet, 'set', 'no cap')),
      ),
      ...absentOr(capSet, 'informational'),
    }),
    diagnosticRow({
      ...accountRow(
        'SoftCapComparison',
        capComparison === undefined
          ? plain(safeState(undefined, 'over the cap', 'within the cap'))
          : SOFT_CAP_VALUE[capComparison],
      ),
      ...absentOr(capComparison, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('FileCensus', plain(safeEnum(observed.fileCensus, ACCOUNT_FILE_CENSUS))),
      ...absentOr(census, 'informational'),
    }),
  ]

  /**
   * *** AN EMPTY SPACE BLOCK IS A FACT, AND THERE ARE FOUR OF THEM. ***
   *
   * Every row here read "not reported" on every deployment, and the cause was a
   * WIRING GAP: the tab supplied no space fields at all. That is now fixed, so the
   * emptiness has become informative rather than constant — which is the only
   * condition under which distinguishing its kinds is worth anything.
   *
   * *** AND THE FIRST SPLIT WAS TOO COARSE, WHICH COST A FALSE `broken`. ***
   *
   * It had two kinds — nobody asked, and the read failed — and "the read answered
   * and carried no figure" was deliberately filed under the second. That one
   * decision rated the ORDINARY state of this fork as a broken deployment:
   * `FILE_UPLOAD_BYTES_USED` exists only once an upload has succeeded, so an
   * account that has never uploaded a file has no row, auth answers 400, the client
   * maps 400 to `undefined` without throwing, and the whole section went `broken`.
   * The decisive test is that a brand-new account that had merely never uploaded
   * anything read `broken` — a false alarm of exactly the kind this pane was
   * cleaned up to remove, and one that would fire for every such account forever.
   *
   * So the question an absent figure raises is now answered rather than assumed,
   * and it is answered with a fact this client already holds: does the account have
   * any FILE at all? With files present, a server with no usage figure has lost the
   * bookkeeping, which is a real degradation. With none, there is nothing to report
   * and saying so is the honest answer. With the collection still loading, neither
   * is established and the block says that instead of picking the quiet one.
   *
   * A CORRECTION IS RECORDED HERE RATHER THAN QUIETLY DROPPED, because it is the
   * kind of attribution that gets re-derived from memory by the next reader. This
   * emptiness was briefly believed to be the visible trace of a broken files
   * subsystem — an operator whose listing aborted, whose downloads hung and whose
   * usage read 0 B. It was not. Their 0 B came from an unrelated defect in the
   * account's own quota pane, where an unread server reading fell through to a
   * `useState(0)` initial value; this block was empty on every deployment, working
   * or not, and so could not have been evidence about any of them. The DISTINCTION
   * below still earns its place — a read that failed and a read nobody attempted
   * must not render alike, for the same reason a collection must not answer `[]` to
   * both "none" and "not read yet" — but it is not a files-lane signal and must not
   * be read as one.
   *
   * *** AND THE SECOND SPLIT WAS KEYED ON THE WRONG FIGURE, WHICH WOULD HAVE MADE
   * THE DEGRADED ARM UNREACHABLE. ***
   *
   * These arms were gated on `fileUploadBytesUsed === undefined && fileUploadBytesLimit
   * === undefined` — BOTH figures missing. That held only while the server answered
   * nothing for either, and it no longer does: an absent limit ROW is not an absent
   * allowance, so the server now answers the EFFECTIVE allowance (plan default, or
   * unlimited with no live subscription) whenever no row exists. Under the old
   * condition that one new figure would have silenced every arm below, including
   * `ACCOUNT_SPACE_USAGE_UNRECORDED` — the arm whose entire subject is a USAGE
   * total nobody is keeping. Publishing one derivable number would have deleted the
   * finding about the other one, permanently and silently, which is the worst shape
   * a gate can take: present, passing, and incapable of firing.
   *
   * So each arm is keyed on the figure it is actually about. The usage arms ask
   * only whether the USAGE total is missing; the thrown-read arm asks whether ANY
   * figure is missing, because a throw anywhere is a failed read. The allowance has
   * an arm of its own for the one case the new answer cannot cover — a server too
   * old to send it.
   *
   * NOTHING IS SYNTHESISED ON THE USAGE SIDE, server or client, and that is what
   * keeps the degraded arm real: the server derives an allowance (a fact about
   * policy) and refuses to derive a total (a fact about bytes). A zero is a figure;
   * unknown is not, and this block must be able to tell an operator which one it
   * was handed.
   */
  const usageFigureAbsent = observed.fileUploadBytesUsed === undefined
  const allowanceFigureAbsent = observed.fileUploadBytesLimit === undefined
  const anyFigureAbsent = usageFigureAbsent || allowanceFigureAbsent

  const findings: DiagnosticFinding[] = []

  // A READ THAT THREW. Still `broken`, and narrowed rather than weakened: this arm
  // now fires only where an answer never arrived, which is what the finding always
  // claimed in its own text and never actually tested.
  if (anyFigureAbsent && observed.spaceFigureSource === 'read-threw') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_SPACE_READ_FAILED'),
        ...accountFindingCopy('SpaceReadFailed'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForFailedSpaceRead(),
      }),
    )
  }

  // AN ANSWER ARRIVED CARRYING NO FIGURE. Three outcomes, decided by whether the
  // account has a file — never merged, because the whole defect being fixed here
  // was one state standing in for three.
  if (usageFigureAbsent && observed.spaceFigureSource === 'read-carried-no-figure') {
    if (census === 'present') {
      findings.push(
        diagnosticFinding({
          code: safeConstant('ACCOUNT_SPACE_USAGE_UNRECORDED'),
          ...accountFindingCopy('UsageUnrecorded'),
          verdict: 'degraded',
          // DIRECT, and the two facts it is direct about are both measured here:
          // this account holds a file item, and the server's answer carried no
          // usage figure. What is merely inferred — WHY the figure is missing — is
          // capped in the detail rather than by the evidence, because a `degraded`
          // claim on proxy evidence caps to `undetermined` and this finding would
          // then report a measured bookkeeping gap as "could not tell".
          evidence: EVIDENCE_DIRECT,
          remedy: remedyForUnrecordedSpaceUsage(),
        }),
      )
    } else if (census === 'none') {
      findings.push(
        diagnosticFinding({
          code: safeConstant('ACCOUNT_SPACE_NOTHING_TO_REPORT'),
          ...accountFindingCopy('NothingToReport'),
          verdict: 'informational',
          evidence: EVIDENCE_DIRECT,
          remedy: remedyForNothingToReport(),
        }),
      )
    } else {
      findings.push(
        diagnosticFinding({
          code: safeConstant('ACCOUNT_SPACE_FIGURE_UNEXPLAINED'),
          ...accountFindingCopy('FigureUnexplained'),
          verdict: 'undetermined',
          evidence: EVIDENCE_ABSENT,
          remedy: remedyForUnexplainedSpaceFigure(),
        }),
      )
    }
  }

  /**
   * AN ALLOWANCE THE SERVER DID NOT ANSWER, with a usage total that it did.
   *
   * Mutually exclusive with the usage arms above by construction — it requires the
   * usage figure to be PRESENT — so this block still emits at most one finding and
   * an operator still counts one problem per problem.
   *
   * The state it describes is a SERVER too old to derive the effective allowance,
   * not a fault: the account's uploads are not refused by it, and the figure the
   * token minter applies is the plan default or unlimited exactly as it always
   * was. What is lost is the headroom verdict in the requirements block, which
   * cannot be computed from a usage total with no ceiling to measure it against,
   * and which would otherwise read "not reported" with nothing on the screen
   * explaining why.
   */
  if (!usageFigureAbsent && allowanceFigureAbsent && observed.spaceFigureSource === 'read-carried-no-figure') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_SPACE_ALLOWANCE_UNREPORTED'),
        ...accountFindingCopy('AllowanceUnreported'),
        verdict: 'undetermined',
        evidence: EVIDENCE_ABSENT,
        remedy: remedyForUnreportedAllowance(),
      }),
    )
  }

  // `not-attempted` EXPLICITLY, never an absent field. Absent means the caller did
  // not say which kind of empty this is, and inventing "nobody asked" from silence
  // would be this block making the same absent-is-false mistake it exists to flag —
  // on a model where nothing at all was observed, which is the one case that must
  // claim nothing.
  if (anyFigureAbsent && observed.spaceFigureSource === 'not-attempted') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_SPACE_NOT_READ'),
        ...accountFindingCopy('SpaceNotRead'),
        verdict: 'undetermined',
        evidence: EVIDENCE_ABSENT,
        remedy: remedyForUnaskedSpaceRead(),
      }),
    )
  }

  /**
   * *** THE ITEM TOTAL'S OWN ARMS, AND WHY THIS BLOCK NOW EMITS UP TO TWO. ***
   *
   * The arms above are about the FILE figures and emit at most one between them.
   * These four are about the ITEM figure, they emit at most one between them, and
   * they are deliberately not merged with the file arms: the two halves come from
   * two different services and either can be perfect while the other is missing.
   * Folding them would mean a file-side finding silencing an item-side one, which
   * is the exact defect recorded above — an arm that is present, passing and
   * incapable of firing, because some other figure arrived.
   *
   * So the invariant this block holds is one finding PER SUBJECT rather than one
   * finding outright, and the subjects are disjoint by construction: these four
   * key on `itemBytesUsed` and `itemUsageReading`, which no file arm reads, and
   * the first three require the item figure to be ABSENT while the fourth
   * requires it to be present.
   *
   * NOTHING IS SYNTHESISED HERE EITHER. There is no arm that turns a failed read
   * into a zero, and the completeness arm exists precisely because a sum that
   * skipped unmeasured rows is a floor rather than a figure.
   */
  const itemFigureAbsent = observed.itemBytesUsed === undefined

  if (itemFigureAbsent && itemReading === 'endpoint-absent') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_STORAGE_ENDPOINT_ABSENT'),
        ...accountFindingCopy('StorageEndpointAbsent'),
        verdict: 'undetermined',
        evidence: EVIDENCE_ABSENT,
        remedy: remedyForAbsentStorageEndpoint(),
      }),
    )
  } else if (itemFigureAbsent && itemReading === 'read-threw') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_STORAGE_READ_FAILED'),
        ...accountFindingCopy('StorageReadFailed'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForFailedStorageRead(),
      }),
    )
  } else if (itemFigureAbsent && itemReading === 'not-attempted') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_STORAGE_NOT_READ'),
        ...accountFindingCopy('StorageNotRead'),
        verdict: 'undetermined',
        evidence: EVIDENCE_ABSENT,
        remedy: remedyForUnaskedStorageRead(),
      }),
    )
  } else if (!itemFigureAbsent && observed.itemBytesComplete === false) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_STORAGE_TOTAL_PARTIAL'),
        ...accountFindingCopy('StoragePartial'),
        verdict: 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForPartialStorageTotal(),
      }),
    )
  }

  return {
    ...accountBlockCopy('adminDiagAccountHeadingSpace', 'adminDiagAccountSpaceDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* Block 3: what must be true for this user, right now                       */
/* -------------------------------------------------------------------------- */

function buildRequirementsBlock(observed: AccountObservations, reading: AdminReading): DiagnosticBlock {
  const state = describeFileQuota(observed.fileUploadBytesUsed, observed.fileUploadBytesLimit)
  const exhausted = state === 'exhausted' || state === 'no-allowance'
  const quotaPressure = exhausted || state === 'nearly-full'

  const liveSyncFlag = observed.liveSyncEnabledForAccount
  const liveSyncRefused = observed.fallbackReason === 'live-sync-disabled'
  // `not-attempted` EXPLICITLY for an absent field, exactly as the Space block
  // does: inventing "nobody asked" from silence would be a claim, and this is the
  // one place that must claim nothing.
  const flagReading: AccountFlagReading = observed.flagReading ?? 'not-attempted'
  const unconsumable = unconsumableOperationCount(observed.serverOperations)

  const rows: DiagnosticRow[] = [
    readingRow('SessionAccepted', SESSION_READING[reading]),
    diagnosticRow({
      ...accountRow('UploadRoom', state === undefined ? plain(safePresence(undefined)) : FILE_QUOTA_VALUE[state]),
      ...absentOr(state, exhausted ? 'broken' : state === 'nearly-full' ? 'degraded' : 'healthy'),
    }),
    diagnosticRow({
      ...accountRow(
        'LiveSync',
        liveSyncFlag !== undefined
          ? plain(safeState(liveSyncFlag, 'enabled', 'disabled'))
          : liveSyncRefused
            ? worded('adminDiagAccountValueLiveSyncRefused')
            : ACCOUNT_FLAG_ABSENCE[flagReading],
      ),
      verdict:
        liveSyncFlag === true ? 'healthy' : liveSyncFlag === false || liveSyncRefused ? 'broken' : 'undetermined',
      evidence: liveSyncFlag !== undefined || liveSyncRefused ? EVIDENCE_DIRECT : EVIDENCE_ABSENT,
    }),
    diagnosticRow({
      ...accountRow(
        'Collaboration',
        observed.collaborationEnabledForAccount === undefined
          ? ACCOUNT_FLAG_ABSENCE[flagReading]
          : plain(safeState(observed.collaborationEnabledForAccount, 'enabled', 'disabled')),
      ),
      ...absentOr(
        observed.collaborationEnabledForAccount,
        observed.collaborationEnabledForAccount === true ? 'healthy' : 'broken',
      ),
    }),
    diagnosticRow({
      ...accountRow(
        'SharedVaults',
        wordedState(
          observed.entitledToSharedVaults,
          'adminDiagAccountValueEntitled',
          'adminDiagAccountValueNotEntitled',
        ),
      ),
      ...absentOr(observed.entitledToSharedVaults, 'informational'),
    }),
    diagnosticRow({
      ...accountRow('Unconsumable', plain(safeCount(unconsumable))),
      ...absentOr(unconsumable, unconsumable !== undefined && unconsumable > 0 ? 'degraded' : 'healthy'),
    }),
    diagnosticRow({
      ...accountRow('ProtocolVersion', plain(safeCount(observed.protocolVersion))),
      ...absentOr(observed.protocolVersion, 'informational'),
    }),
  ]

  const findings: DiagnosticFinding[] = []

  if (observed.signedIn === false) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_SIGNED_OUT'),
        ...accountFindingCopy('SignedOut'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForSignedOut(),
      }),
    )
  }

  if (quotaPressure) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_FILE_QUOTA_NEARLY_FULL'),
        ...accountFindingCopy(exhausted ? 'QuotaExhausted' : 'QuotaNear'),
        verdict: exhausted ? 'broken' : 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForFileQuota(exhausted),
      }),
    )
  }

  if (liveSyncFlag === false || liveSyncRefused) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('ACCOUNT_LIVE_SYNC_DISABLED'),
        ...accountFindingCopy('LiveSyncDisabled'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
      }),
    )
  }

  if (unconsumable !== undefined && unconsumable > 0) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('CLIENT_GAP'),
        ...accountFindingCopy('ClientGap'),
        verdict: 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForClientGap(['the operations counted in the row above']),
      }),
    )
  }

  return {
    ...accountBlockCopy('adminDiagAccountHeadingRequirements', 'adminDiagAccountRequirementsDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* The section                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The withholdings, stated in the report itself.
 *
 * A reader of a pasted report cannot otherwise tell "not collected" from "not
 * disclosed", and the difference matters here more than anywhere else in the pane:
 * someone deciding whether this report is safe to paste needs to know that the
 * identifiers were never gathered rather than merely omitted from a line.
 */
const REPORT_NO_IDENTIFIERS = reportLine(
  safeConstant('Account identifiers'),
  safeConstant(
    'never collected by this section: e-mail address, account id, session id, device id, client IP address and subscription id',
  ),
)

const REPORT_BYTES_REDUCED = reportLine(
  safeConstant('Byte figures'),
  safeConstant('reduced to closed buckets and whole megabytes before they are reported'),
)

/**
 * *** THIS LINE WAS STALE, AND IT WAS STALE IN THE DIRECTION THAT MATTERS. ***
 *
 * It read "not reported by any server build; only a refusal observed on the sync
 * lane evidences them" — written when nothing fetched the flags. Something does:
 * the diagnostics tab reads `GET /v1/admin/users/:userUuid/feature-flags` for the
 * REQUESTING session, which is the route the admin Users tab has always used, and
 * the two flag rows above carry the EFFECTIVE values from it. A pasteable report
 * asserting that no server reports a fact the rows beside it just reported is the
 * one kind of error this pane cannot afford, because its only asset is that it can
 * be believed.
 *
 * What survives of the old sentence is the part that is still true and is the
 * reason the rows can read empty: the endpoint is admin-gated, so a non-admin
 * session is refused on authorization and the rows say so rather than claiming the
 * flags are off.
 */
const REPORT_ACCOUNT_FLAGS = reportLine(
  safeConstant('Per-account feature flags'),
  safeConstant(
    'read for the requesting session from the admin feature-flags endpoint, as EFFECTIVE booleans; the endpoint is admin-gated, so a non-admin session reads them as unavailable rather than as off',
  ),
)

/**
 * The file census is a STATE and the report says so, because the obvious next
 * edit is to make it a number. How many files one person keeps is a fact about
 * that person, the diagnosis needs only "any or none", and a withholding that is
 * written down is one a later reader has to argue with rather than overlook.
 */
const REPORT_FILE_CENSUS = reportLine(
  safeConstant('Uploaded files'),
  safeConstant('reported as present, none or not loaded; never counted and never named'),
)

/**
 * The item total is BYTES and never a population.
 *
 * The obvious next edit to a storage figure is to print how many things make it
 * up, and "this account holds 4,812 notes" is a fact about a person that no
 * diagnosis needs. The server does report the counts — it has to, in order to say
 * whether the sum covers every item — and the caller reduces them to one boolean
 * before they reach this module. Written down so that a later reader has to argue
 * with it rather than overlook it, exactly like the file census above.
 */
const REPORT_ITEM_COUNTS = reportLine(
  safeConstant('Stored items'),
  safeConstant('reported as whole megabytes and a completeness boolean; never counted and never named'),
)

/**
 * Build the Account, space & requirements section.
 *
 * Pure and synchronous. Every input is optional and an absent one produces rows
 * reading "not reported" on absent evidence rather than a negative verdict, which
 * is the contract's third rule holding by construction rather than by remembering
 * to write it. No request is made to fill a row: the two readings this section
 * needs — the admin endpoint's own answer and the transport's refusal code — are
 * things the pane already has.
 */
export function buildAccountSection(input: AccountSectionInput = {}): SectionModel {
  const observed = input.observations ?? {}
  const reading = describeAdminReading(input.adminAccess)
  const witness = witnessFrom(input.witnesses)
  const checks = buildChecksBlock('account', input.checks)

  const blocks: DiagnosticBlock[] = [
    ...(checks === undefined ? [] : [checks]),
    buildAccessBlock(observed, reading, witness),
    buildSpaceBlock(observed),
    buildRequirementsBlock(observed, reading),
  ]

  return buildSectionModel({
    id: 'account',
    blocks,
    extraReportLines: [
      REPORT_NO_IDENTIFIERS,
      REPORT_BYTES_REDUCED,
      REPORT_FILE_CENSUS,
      REPORT_ITEM_COUNTS,
      REPORT_ACCOUNT_FLAGS,
    ],
  })
}
