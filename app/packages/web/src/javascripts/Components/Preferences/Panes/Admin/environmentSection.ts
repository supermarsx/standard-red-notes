import {
  buildEnvironmentPresence,
  type EnvironmentGroup,
  type EnvironmentPresence,
  type EnvironmentRelevance,
  type EnvironmentRow,
  type KnownEnvKey,
} from './diagnosticEnvironment'
import englishDiagnosticsUi, { englishDiagnosticText } from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import type { DiagnosticUiKey, DiagnosticUiMessage } from './diagnosticsUiCopy'
import {
  localizedRemedyCopy,
  remedyForLiveReason,
  remedyForUnstampedDeployment,
  type DeploymentTopology,
  type Remedy,
  type RemedyEffort,
} from './diagnosticRemedies'
import { buildChecksBlock, witnessFrom, type CheckReading, type WitnessBoard, type WitnessId } from './diagnosticChecks'
import {
  buildSectionModel,
  diagnosticFinding,
  diagnosticRow,
  EVIDENCE_ABSENT,
  EVIDENCE_DIRECT,
  evidenceNothingToReport,
  evidenceProxy,
  reportLine,
  safeConstant,
  safeCount,
  safeDuration,
  safeEnum,
  safeEnvName,
  safeNothingToReport,
  safePresence,
  safeState,
  safeToken,
  safeTokens,
  safeYesNo,
  type DiagnosticBlock,
  type DiagnosticFinding,
  type DiagnosticRow,
  type Evidence,
  type SafeValue,
  type SectionModel,
  type Verdict,
  type Witness,
} from './diagnosticsSections'
import { DEPLOY_REVISION } from './reportAllowlist'
import { describeDeployment, type DeploymentIdentityView, type TransportFallbackView } from './syncDiagnostics'

/**
 * Standard Red Notes: the Environment & setup section of the admin diagnostics
 * pane — the rename-and-extend of what used to be the *Configuration* tab, now
 * also holding the deployment-identity block that sat on Overview.
 *
 * This is the section that answers "what kind of deployment is this, and which
 * of the knobs I turned does it actually read". Every other section describes a
 * symptom; this one describes the thing an operator can change.
 *
 * -------------------------------------------------------------------------------
 * What this module REUSES, and the one thing it deliberately supersedes.
 * -------------------------------------------------------------------------------
 *
 * `diagnosticEnvironment.ts` predates the section contract and contains the
 * expensive half of this subject: `classify()`, the per-variable judgement about
 * whether a key is read in the OBSERVED topology, which is the logic behind
 * "SYNCING_SERVER_GRPC_URL is set AND ignored". That is reused WHOLE —
 * `buildEnvironmentPresence` is called, its groups become blocks, its keys become
 * labels, its relevance becomes part of each value and its notes are printed
 * verbatim. Nothing in it is reimplemented here, and this module makes no
 * per-variable relevance judgement of its own.
 *
 * Its `unrecognised` count becomes a row of its own, for the same reason the
 * Capabilities count exists: a key in the presence map is chosen by the SERVER,
 * so it is server-controlled text, and this section used to label a row with one
 * — admitted by SHAPE, which let an upper-snake-case key off the wire through
 * while refusing the rest. Only a `KnownEnvKey` reaches a label now, and the
 * ones this build has no name for are counted. Nothing is dropped silently.
 *
 * `describeTopology` from the same file is NOT reused, and the reason is
 * structural rather than stylistic. It returns `{ label, value, note }` as plain
 * strings, with `topology.mode ?? 'unknown'` already flattened into the value —
 * so it has (a) no way to cross the `SafeValue` boundary except by an `as`-cast
 * onto that brand, which `diagnosticsSections.spec.ts` greps every section
 * module for (as a plain substring, which is why that spelling does not appear
 * anywhere in this file), and (b) no way to distinguish "not reported" from a
 * reported value, which is rule 3 of the contract. Reusing it would mean
 * importing exactly the defect the contract exists to prevent, one cast at a
 * time. So the topology rows below read the same typed fields off
 * `DeploymentTopology` through `safeEnum`, and `describeTopology` stays
 * untouched for `diagnosticsReport.ts`, which still consumes it.
 *
 * `describeDeployment` IS reused, for the marker's sentinel handling, and
 * `remedyForUnstampedDeployment` and `remedyForLiveReason` are reused as-is. No
 * remedy that already exists is rewritten here.
 *
 * -------------------------------------------------------------------------------
 * Presence is not correctness, and this section is where that bites hardest.
 * -------------------------------------------------------------------------------
 *
 * Every configuration row in this section rests on a BOOLEAN that says a
 * variable is set to something non-empty. That is a necessary condition of the
 * variable being right and establishes nothing else: the live defect behind this
 * whole task was a short internal gRPC secret, present on both sides, over a
 * socket that withheld note syncing while the pane painted a green chip.
 *
 * So the positive arm of every presence row is
 * `evidenceProxy(…, necessaryCondition: true)`, which caps a `healthy` claim to
 * `undetermined` and prints why, while the negative arm of the same proxy
 * survives as `broken` because a necessary condition FAILING is conclusive.
 * On its own a presence row therefore reads `Unknown`, which is the honest
 * reading of a presence map: "this is set, which is not the same as this
 * working". What CAN establish that a value is accepted is the thing the value is
 * for actually working, so each required variable names the direct observation
 * that would confirm it (`PRESENCE_WITNESS`) and resolves on that — OK when it
 * was made and held, "not tested" when a check makes it and has not run, and
 * `Unknown` still wherever nothing can.
 *
 * -------------------------------------------------------------------------------
 * No value, ever — and no length either.
 * -------------------------------------------------------------------------------
 *
 * Variable NAMES are public: they are in the compose files, the `.env.sample`s
 * and the documentation, and every one printed here is a literal of this build —
 * `KnownEnvKey` — with `safeEnvName` left under it as a shape floor. Nothing else
 * from the configuration reaches a row. In particular the internal gRPC auth
 * secret is reported as one of four closed states and never as a length: a
 * length is a fact about a secret, and the report this feeds is written to be
 * pasted in public. The threshold wording ("at least 32 bytes", "shorter than 32
 * bytes") is a constant of this build, derived from two closed enums. The same
 * secret's ORIGIN is a second row and the same discipline: a closed state token
 * saying whether it was supplied, persisted, minted or never prepared — never a
 * value, never a length, and never the path it was persisted to.
 *
 * The deployment REVISION is the one server-supplied value this section prints,
 * and it is printed through `safeToken` against `DEPLOY_REVISION` — the same
 * anchored shape `app/Dockerfile` validates and the same one `admitToken` already
 * admitted it with in both copyable reports. It used to be absent from this
 * section entirely, which was a limit of the contract rather than a secrecy
 * decision: a 40-character git revision is none of the other permitted
 * categories, so printing it would have taken the banned cast, and the row
 * reported the identity's STATE while its note sent the reader to the report for
 * the revision itself. One rule now serves both. A revision that does not match
 * the shape is WITHHELD and never echoed, so a marker served by whatever fronts
 * the web bundle cannot put arbitrary bytes on this screen. The VERSION stays
 * report-only: `VERSION_TOKEN` admits a far broader shape, and it answers no
 * question this section carries a verdict about.
 */

/* -------------------------------------------------------------------------- */
/* The decision the deployment made about its own transport                   */
/* -------------------------------------------------------------------------- */

/**
 * `SRN_SERVICE_PROXY_TYPE_DECISION`, as computed by
 * `server/docker/internal-grpc-lane-env.sh`.
 *
 * The supervisor wrapper now defaults `SERVICE_PROXY_TYPE` to `grpc` by itself,
 * and only when every one of five conditions holds: both halves co-located, both
 * dial targets set, an internal secret of at least 32 bytes, and both gRPC ports
 * actually answering. Otherwise it leaves HTTP selected and records WHICH
 * condition declined.
 *
 * That changes what "http" means in this pane. It used to be the absence of a
 * setting — nothing to report beyond "unset". It is now a DECISION with a named
 * reason, and the reason is the most useful single field in this section: it is
 * the difference between "this deployment has no co-located syncing server, so
 * HTTP is correct" and "a dial target was configured and the port did not
 * answer".
 */
export const PROXY_DECISIONS = [
  /** An explicit `SERVICE_PROXY_TYPE` was supplied and left untouched. */
  'operator',
  /** Defaulted to gRPC: every condition held. */
  'grpc-default',
  /** No co-located syncing server to speak gRPC to. */
  'not-colocated',
  /** A gRPC dial target is missing. */
  'no-grpc-urls',
  /** No usable durable-command secret, so gRPC would only remove the fallback. */
  'no-secret',
  /** The auth gRPC listener did not answer; HTTP was kept. */
  'auth-grpc-unreachable',
  /** The syncing gRPC listener did not answer; HTTP was kept. */
  'syncing-grpc-unreachable',
] as const

export type ProxyDecision = (typeof PROXY_DECISIONS)[number]

/**
 * The vocabulary the DECISION ROW renders through, which is the seven outcomes
 * above plus the server's two sentinels.
 *
 * `PROXY_DECISIONS` is the set of decisions the resolver can REACH, and that is
 * what the secret-threshold derivation and the unreachable-listener finding read.
 * The server's `ServiceProxyDecision` union is wider by exactly two members, and
 * both have to be renderable or they would collapse to "other (unrecognised)" —
 * the defect `SERVICE_PROXY_SETTINGS` already had once, where `auto` (the value
 * the setup script WRITES by default) was reported to its operator as a typo.
 *
 * `unset` means NO LAUNCHER RECORDED A DECISION: an image older than the export
 * that made the variable visible to a child process, or a gateway started outside
 * `supervisor-server.sh` — a bare `yarn start`, the standalone harness. That is
 * not the same fact as "the reason could not be determined", and the row must not
 * render it as one.
 *
 * `other` is the SERVER's own collapse of a token it did not recognise either. It
 * is rendered as itself rather than as this build's collapse constant, because
 * the two say different things: one is a client that is behind, the other is a
 * launcher that recorded something its own gateway could not name.
 */
export const SERVICE_PROXY_DECISIONS = [
  'operator',
  'grpc-default',
  'not-colocated',
  'no-grpc-urls',
  'no-secret',
  'auth-grpc-unreachable',
  'syncing-grpc-unreachable',
  'unset',
  'other',
] as const

/**
 * How the durable-command secret the socket SYNC_ITEMS lane needs CAME TO BE, as
 * the server's `InternalGrpcSecretState` — a state token, never the secret and
 * never its length.
 *
 * This is a different question from the 32-byte threshold below and answers
 * something the threshold cannot. `minted-ephemeral` and `mint-failed` are
 * silently fatal to the lane and look exactly like a working deployment from
 * outside; `persisted` versus `supplied` is the difference between a value living
 * on a volume and one the operator can rotate in their own `.env`.
 *
 * Both sentinels mean what they mean above: `unset` is no launcher, `other` is a
 * token the launcher recorded and the gateway could not name.
 */
export const INTERNAL_GRPC_SECRET_STATES = [
  'supplied',
  'persisted',
  'minted-persisted',
  'minted-ephemeral',
  'not-colocated',
  'mint-failed',
  'unset',
  'other',
] as const

export type InternalGrpcSecretOrigin = (typeof INTERNAL_GRPC_SECRET_STATES)[number]

/**
 * Every resolver outcome is renderable by the row's own vocabulary.
 *
 * `Uncovered` is `never` when `SERVICE_PROXY_DECISIONS` still covers
 * `PROXY_DECISIONS`, so a decision added to the logic half and forgotten in the
 * rendering half is a type error here rather than a row that reads
 * "unrecognised" on a deployment whose launcher is working perfectly.
 */
export type EveryProxyDecisionIsNamed = AssertNever<Exclude<ProxyDecision, (typeof SERVICE_PROXY_DECISIONS)[number]>>

/**
 * What the gateway's read of the AUTH process's runtime route established.
 *
 * The four auth-sourced facts below — the two effective cookie attributes, the
 * legacy-session switch and auth's own uptime — are read by the gateway over the
 * same probe URL the readiness check uses, so this outcome is what says whether
 * they could be read at all. Without it their absence has no explanation and an
 * operator is left asking why four rows are blank.
 *
 * *** `unreachable` IS THE CORRECT ANSWER ON THE SINGLE CONTAINER. *** Auth runs
 * in-process there and has no HTTP listener, so no row in this section treats any
 * member of this union as a fault. Whether the auth SERVICE is reachable at all
 * is the Database & internal comms section's probe to report, with its own
 * findings, and a second verdict here would double-count one outage.
 *
 * The server's union has no `other` member — it is the gateway's own outcome
 * rather than a token off a wire — so an unrecognised value is this build being
 * behind and collapses through `safeEnum`.
 */
export const AUTH_RUNTIME_PROBES = ['answered', 'unreachable', 'not-configured', 'unreadable'] as const

export type AuthRuntimeProbe = (typeof AUTH_RUNTIME_PROBES)[number]

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What each probe outcome means, and in
 * particular which of them are ordinary.
 */
const AUTH_PROBE_NOTE = {
  answered: 'adminDiagEnvAuthProbeAnswered',
  unreachable: 'adminDiagEnvAuthProbeUnreachable',
  'not-configured': 'adminDiagEnvAuthProbeNotConfigured',
  unreadable: 'adminDiagEnvAuthProbeUnreadable',
} as const satisfies Record<AuthRuntimeProbe, DiagnosticUiKey>

/**
 * Standard Red Notes: the English copy below is the support report's, read from
 * the same catalog entry the screen localises, so the two can never drift. A row
 * carries its catalog keys in `ui`; the report keeps the English strings.
 */
const en = englishDiagnosticText

function joinedNote(note: DiagnosticUiKey, suffix?: DiagnosticUiKey): string {
  return suffix === undefined ? en(note) : `${en(note)} ${en(suffix)}`
}

/** A row's label and note, as report English plus the screen's catalog keys. */
function rowCopy(
  label: DiagnosticUiKey | undefined,
  note: DiagnosticUiKey,
  extra: { noteSuffix?: DiagnosticUiKey; value?: DiagnosticUiMessage; valueParts?: DiagnosticRowValueParts } = {},
): { note: string; ui: NonNullable<DiagnosticRow['ui']> } {
  return {
    note: joinedNote(note, extra.noteSuffix),
    ui: {
      ...(label === undefined ? {} : { label }),
      note,
      ...(extra.noteSuffix === undefined ? {} : { noteSuffix: extra.noteSuffix }),
      ...(extra.value === undefined ? {} : { value: extra.value }),
      ...(extra.valueParts === undefined ? {} : { valueParts: extra.valueParts }),
    },
  }
}

type DiagnosticRowValueParts = NonNullable<NonNullable<DiagnosticRow['ui']>['valueParts']>

/** A finding's title and detail, as report English plus the screen's catalog keys. */
function findingCopy(
  title: DiagnosticUiKey,
  detail: DiagnosticUiKey,
): { title: string; detail: string; ui: NonNullable<DiagnosticFinding['ui']> } {
  return { title: en(title), detail: en(detail), ui: { title, detail } }
}

/** A block's heading and description, as report English plus the screen's catalog keys. */
function blockCopy<Heading extends DiagnosticUiKey>(
  heading: Heading,
  description: DiagnosticUiKey,
): { heading: SafeValue; description: string; ui: { heading: Heading; description: DiagnosticUiKey } } {
  return {
    heading: safeConstant(englishDiagnosticsUi[heading as DiagnosticUiKey]),
    description: en(description),
    ui: { heading, description },
  }
}

/** The lanes the per-call gRPC fallback is counted on. Closed, server-side. */
export const GRPC_FALLBACK_LANES = ['session-validation', 'items-sync'] as const

export type GrpcFallbackLane = (typeof GRPC_FALLBACK_LANES)[number]

/** How a gRPC attempt failed, in the terms the fallback decision is made in. */
export const GRPC_FAILURE_CLASSES = [
  'channel-unavailable',
  'deadline-exceeded',
  'method-unimplemented',
  'transport-internal',
  'message-limit',
  'cancelled',
  'server-fault',
  'never-dispatched',
  'application',
] as const

/**
 * The runtime fallback ledger, re-exported from the module that owns the wire
 * shape.
 *
 * It was declared HERE while `SyncDiagnosticsPayload` had no field for it: the
 * server has been sending `transportFallback` since the per-lane counters landed,
 * this build's payload type did not say so, and every row below therefore read
 * "not reported" on a deployment that was reporting. The declaration now lives
 * beside the rest of the payload in `syncDiagnostics.ts`, mirrored from the
 * server's `GrpcTransportFallbackReport`, so the type this section reads and the
 * type the fetch is cast to are the same type and cannot drift apart. The names
 * stay exported from here because this section is their only consumer.
 */
export type { TransportFallbackLaneView, TransportFallbackView } from './syncDiagnostics'

/**
 * The facts this section needs that the topology block cannot carry — now
 * `payload.runtime`, which a server publishes.
 *
 * All optional, all closed-category, and all absent on a server older than the
 * block. The four auth-owned ones are additionally absent whenever
 * `authRuntimeProbe` is anything but `answered`, which is why that outcome is a
 * row of its own: four blanks with no stated reason is the reading an operator
 * takes for four failed checks.
 *
 * *** THE LANE DECISION USED TO LIVE HERE, AND IT HAS A PRODUCER NOW. ***
 * `serviceProxyDecision` was declared on this view while nothing emitted it. It
 * is emitted today, on the DEPLOYMENT block — `SRN_SERVICE_PROXY_TYPE_DECISION`
 * was being recorded by the launcher and never exported, so no child process
 * including the gateway could see it; both halves are fixed and
 * `DeploymentDiagnostics` reads it into a closed union. So it is read off
 * `DeploymentTopology` with the rest of the topology rather than from here. Two
 * places to read one fact from is how a row comes to disagree with itself, and
 * the honest spelling of "this arrives with the topology" is to read it there.
 *
 * The two cookie flags are EFFECTIVE VALUES rather than presence, and that is a
 * deliberate departure from the rest of this section: both default to `true`
 * when unset (`auth/Bootstrap/Container.ts`), so "not set" and "off" are
 * opposite answers and a presence boolean would invert the diagnosis. A boolean
 * switch's value is a permitted category; a secret's is not, which is why only
 * the switches are read this way. They are also read by the AUTH process rather
 * than the gateway, so they are supplied separately instead of being expected in
 * the gateway's `presence` map.
 */
export type EnvironmentRuntimeView = {
  /**
   * Whether the gateway could read the auth process's runtime route. The SERVER's
   * enum, typed wide so an unrecognised outcome degrades rather than being
   * rendered as one this build knows.
   */
  authRuntimeProbe?: string
  /** Effective `COOKIE_SECURE`. Defaults to true when the variable is unset. */
  cookieSecure?: boolean
  /** Effective `COOKIE_PARTITIONED`. Defaults to true when the variable is unset. */
  cookiePartitioned?: boolean
  /** `E2E_TESTING === 'true'`, which forces legacy header sessions. */
  e2eTesting?: boolean
  /** How long this process has been up. A duration, never a start instant. */
  processUptimeSeconds?: number
  /**
   * How long the AUTH process has been up. A second duration rather than a
   * second reading of the first: the two differ exactly when one half of the
   * deployment restarted alone, which is the state in which a setting applied to
   * one container and not the other.
   */
  authProcessUptimeSeconds?: number
}

export type EnvironmentSectionInput = {
  /** `payload.deployment`. Absent, or `recorded !== true`, means no topology claim. */
  topology?: DeploymentTopology
  /** Raw `/.well-known/srn-deployment.json` body. Untrusted; handled by `describeDeployment`. */
  deploymentMarker?: unknown
  /** `payload.transportFallback`. Absent on a server older than the per-call fallback. */
  fallback?: TransportFallbackView
  runtime?: EnvironmentRuntimeView
  /**
   * Whether THIS PAGE was served over HTTPS, as the browser reports it. The one
   * client-side fact the cookie rows need: a Secure flag that is off is the
   * correct setting on plain HTTP and a fault on HTTPS. Absent: not established.
   */
  servedOverHttps?: boolean
  /** Every registered check, run or not. This section renders its own as rows. */
  checks?: readonly CheckReading[]
  /** The direct observations a capped row here can point at. Absent: none was made. */
  witnesses?: WitnessBoard
}

/** How a block reads a witness. Absent board: every witness is unobserved. */
type WitnessOf = (id: WitnessId) => Witness

/* -------------------------------------------------------------------------- */
/* Closed vocabularies for the topology fields                                */
/* -------------------------------------------------------------------------- */

/**
 * The five topology vocabularies, as tuples `safeEnum` can admit — and, below,
 * as a compile-time claim that each tuple still COVERS the field it is read on.
 *
 * A list here is not a judgement about which settings are *correct*; it is the
 * set of readings this build can name. A value the server can emit and the
 * tuple omits renders as "other (unrecognised)", and on an informational row
 * that is the panel telling an operator their deliberate setting is a typo.
 * `SERVICE_PROXY_TYPE` did exactly that: it admitted only `grpc`, so `http` (an
 * explicit pin to the HTTP proxies) and `auto` (the value `scripts/setup.sh`
 * and `.env.example` WRITE by default, so the most common reading in the fleet)
 * both read as unrecognised — the same defect this section exists to end, one
 * layer up, with no verdict wrong and only the label.
 *
 * Merely widening a list is a fix that lasts until the next token, so each list
 * is tied to where its tokens are defined instead, in two places:
 *
 *   - at COMPILE time, by the `…IsNamed` assertions below, against the unions
 *     on `DeploymentTopology`. A token added there and not here is a type error
 *     in this file rather than a row that quietly reads "unrecognised".
 *   - at TEST time, by `environmentSection.spec.ts`, which parses the unions
 *     back out of the server's own
 *     `api-gateway/src/Service/Diagnostics/DeploymentDiagnostics.ts` and
 *     compares them with these tuples. That second check exists because
 *     `DeploymentTopology` is a hand-written MIRROR of that file — this package
 *     does not depend on the server one — and nothing else in either tree
 *     notices when the mirror falls behind.
 *
 * They are exported for that second check, and for nothing else.
 */
export const DEPLOYMENT_MODES = ['home-server', 'self-hosted', 'unset', 'other'] as const

type DeploymentModeToken = (typeof DEPLOYMENT_MODES)[number]

/**
 * Three documented tokens plus the two sentinels. Only the exact string `grpc`
 * selects the gRPC branch — an exact `===` with no trim and no case folding —
 * which is a statement about the BRANCH, not about which settings are
 * deliberate. `http` and `auto` are both deliberate and both reported here as
 * themselves; `GRPC`, `grpc ` and anything genuinely outside the set still
 * collapse to `other`, and no value is ever echoed either way.
 */
export const SERVICE_PROXY_SETTINGS = ['grpc', 'http', 'auto', 'unset', 'other'] as const

export const BOUND_SERVICE_PROXIES = ['direct-call', 'grpc', 'http'] as const

export const CACHE_SETTINGS = ['memory', 'redis', 'unset', 'other'] as const

export const SYNC_SWITCH_SETTINGS = ['true', 'false', 'unset', 'other'] as const

/**
 * Each tuple above, asserted to cover every member of the `DeploymentTopology`
 * field it is used on.
 *
 * `Uncovered` is `never` when the tuple is complete and `AssertNever` then
 * compiles; a token the mirror gains and a tuple does not makes this file a
 * type error. Note the direction: this catches a tuple that is too NARROW,
 * which is the one that mislabels a real setting. A tuple carrying a token the
 * server cannot emit is harmless to the operator but still wrong, and the
 * spec's set-equality check against the server source is what catches that.
 */
type Uncovered<Field extends keyof DeploymentTopology, Tokens extends readonly string[]> = Exclude<
  NonNullable<DeploymentTopology[Field]>,
  Tokens[number]
>

export type EveryModeIsNamed = AssertNever<Uncovered<'mode', typeof DEPLOYMENT_MODES>>
export type EveryProxySettingIsNamed = AssertNever<Uncovered<'serviceProxySetting', typeof SERVICE_PROXY_SETTINGS>>
export type EveryBoundProxyIsNamed = AssertNever<Uncovered<'boundServiceProxy', typeof BOUND_SERVICE_PROXIES>>
export type EveryCacheSettingIsNamed = AssertNever<Uncovered<'cacheSetting', typeof CACHE_SETTINGS>>
export type EverySyncSwitchIsNamed = AssertNever<Uncovered<'syncSwitchSetting', typeof SYNC_SWITCH_SETTINGS>>

/**
 * The relevance vocabulary, as a tuple so `safeEnum` can admit it, with a
 * compile-time assertion that it still covers every member of
 * `EnvironmentRelevance`. A fifth relevance added over there would otherwise
 * arrive here as `other (unrecognised)` on every row at once — silent, and wrong
 * in a way a reader cannot see.
 */
export const ENVIRONMENT_RELEVANCES = ['required', 'optional', 'inert', 'unknown'] as const

type UnclassifiedRelevance = Exclude<EnvironmentRelevance, (typeof ENVIRONMENT_RELEVANCES)[number]>
type AssertNever<T extends never> = T
export type EveryRelevanceIsClassified = AssertNever<UnclassifiedRelevance>

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What each relevance adds to a presence
 * value, so a report line reads `- REDIS_URL: set (never read here)` rather than
 * leaving the operator to pair a row with a legend.
 */
const RELEVANCE_SUFFIX_KEY = {
  required: 'adminDiagEnvRelevanceRequired',
  optional: 'adminDiagEnvRelevanceOptional',
  inert: 'adminDiagEnvRelevanceInert',
  unknown: 'adminDiagEnvRelevanceUnknown',
} as const satisfies Record<EnvironmentRelevance, DiagnosticUiKey>

const RELEVANCE_SUFFIX: Record<EnvironmentRelevance, SafeValue> = {
  required: safeConstant(englishDiagnosticsUi[RELEVANCE_SUFFIX_KEY.required]),
  optional: safeConstant(englishDiagnosticsUi[RELEVANCE_SUFFIX_KEY.optional]),
  inert: safeConstant(englishDiagnosticsUi[RELEVANCE_SUFFIX_KEY.inert]),
  unknown: safeConstant(englishDiagnosticsUi[RELEVANCE_SUFFIX_KEY.unknown]),
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** The deployment SHAPE each `MODE`
 * implies, in the words an operator uses for their own deployment.
 *
 * `self-hosted` is the bundled MULTI-container `server` image — its entrypoint
 * exports it, so it is what the shipped compose stack reports. It is emphatically
 * not the single container, which reports `home-server`. This panel has already
 * called that branch "the bundled single-container image" once and sent compose
 * operators looking for a container they do not run.
 */
const MODE_SHAPE_KEY = {
  'home-server': 'adminDiagEnvShapeHomeServer',
  'self-hosted': 'adminDiagEnvShapeSelfHosted',
  unset: 'adminDiagEnvShapeUnset',
  other: 'adminDiagEnvShapeOther',
} as const satisfies Record<DeploymentModeToken, DiagnosticUiKey>

const MODE_SHAPE: Record<DeploymentModeToken, SafeValue> = {
  'home-server': safeConstant(englishDiagnosticsUi[MODE_SHAPE_KEY['home-server']]),
  'self-hosted': safeConstant(englishDiagnosticsUi[MODE_SHAPE_KEY['self-hosted']]),
  unset: safeConstant(englishDiagnosticsUi[MODE_SHAPE_KEY.unset]),
  other: safeConstant(englishDiagnosticsUi[MODE_SHAPE_KEY.other]),
}

const MODE_NOTE = {
  'home-server': 'adminDiagEnvModeNoteHomeServer',
  'self-hosted': 'adminDiagEnvModeNoteSelfHosted',
  unset: 'adminDiagEnvModeNoteUnset',
  other: 'adminDiagEnvModeNoteOther',
} as const satisfies Record<DeploymentModeToken, DiagnosticUiKey>

/* -------------------------------------------------------------------------- */
/* Row helpers                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Absent is not false, held structurally rather than remembered.
 *
 * Every directly-observed row in this file routes through here, so a row cannot
 * claim direct evidence for a field the server never sent. The failure this
 * prevents is a row reading "not reported" with a confident tone behind it,
 * which is the panel asserting it looked when it did not.
 */
/**
 * One variable's presence, THREE-VALUED.
 *
 * `presence[key] === true` is the wrong read and was the first defect this
 * module's own spec caught: a key MISSING from the map is a server that said
 * nothing about that variable, and collapsing it to `false` turns silence into
 * "not set" — a confident negative verdict and a finding with a remedy, over a
 * variable nobody reported. `buildEnvironmentPresence` already gets this right by
 * filtering on `key in presence`; this is the same rule for the four keys this
 * module reads directly.
 *
 * `undefined` therefore means one of two honest things — the topology was not
 * recorded, or this key was not among the ones reported — and both produce "not
 * reported" on absent evidence.
 */
function presenceOf(topology: DeploymentTopology | undefined, key: string): boolean | undefined {
  if (topology?.recorded !== true) {
    return undefined
  }

  const presence = topology.presence
  if (presence === undefined || !(key in presence)) {
    return undefined
  }

  return presence[key] === true
}

function absentOr(observed: unknown, verdict: Verdict): { verdict: Verdict; evidence: Evidence } {
  return observed === undefined || observed === null
    ? { verdict: 'undetermined', evidence: EVIDENCE_ABSENT }
    : { verdict, evidence: EVIDENCE_DIRECT }
}

function observedRow(input: {
  label: SafeValue
  observed: unknown
  value: SafeValue
  verdict: Verdict
  note: string
  ui?: DiagnosticRow['ui']
}): DiagnosticRow {
  return diagnosticRow({
    label: input.label,
    value: input.value,
    ...absentOr(input.observed, input.verdict),
    note: input.note,
    ...(input.ui === undefined ? {} : { ui: input.ui }),
  })
}

/**
 * Configuration presence, as the proxy it is.
 *
 * The asymmetry is the whole point, and it is the same one `browserSection.ts`
 * uses for a feature detect: a variable being set is a NECESSARY condition of
 * the requirement being satisfied, so a positive arm's `healthy` claim caps to
 * `undetermined` with the caveat printed, while a negative arm's `broken` claim
 * survives, because a necessary condition failing is conclusive.
 *
 * Written this way rather than as a boolean with a tone precisely so that "set"
 * can never render as "working" — the state that produced a green chip over a
 * socket withholding note syncing.
 */
function presenceProxy(key: string, confirmedBy?: Witness): Evidence {
  return evidenceProxy({
    observed: { key: 'adminDiagEnvPresenceObserved', values: { key } },
    cannotConfirm: { key: 'adminDiagEnvPresenceClaim' },
    necessaryCondition: true,
    ...(confirmedBy === undefined ? {} : { confirmedBy }),
  })
}

/**
 * The direct observation that establishes a REQUIRED variable's value is one the
 * deployment accepts — which is the thing the variable is for, working.
 *
 * *** PARTIAL ON PURPOSE, AND EACH ENTRY IS AN ARGUMENT. *** A variable is listed
 * only where the observation could not have been made with a wrong value:
 *
 *   - the connection-token secret signs the socket ticket and verifies it, so a
 *     live socket in this tab is a ticket that verified;
 *   - the two keys behind the durable backend are what the handshake's own
 *     readiness predicate tests before it will offer SYNC_ITEMS, so a socket that
 *     negotiated SYNC_ITEMS is that predicate having answered yes;
 *   - the auth gRPC address and the session signing key are both exercised by
 *     every authenticated request, so the admin read this pane is built from is
 *     one that went through them;
 *   - the Redis address is what the gateway's own cache client dialled, so that
 *     client answering a ping is the address being one that works.
 *
 * A variable with no entry keeps `Unknown`. That is correct for the ones left
 * out: nothing this pane observes without running a transfer establishes that the
 * files address or the valet secret is right.
 */
const PRESENCE_WITNESS: Partial<Record<KnownEnvKey, WitnessId>> = {
  WEB_SOCKET_CONNECTION_TOKEN_SECRET: 'negotiation',
  // *** NEGOTIATED IS NOT CROSSED. *** These two were resolved on the socket
  // having AGREED to carry sync, which the gateway decides alone. That the
  // syncing server answers at this address, and accepts this secret, is only
  // established by a sync that went there and came back.
  SYNCING_SERVER_GRPC_URL: 'durable-sync',
  SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET: 'durable-sync',
  AUTH_SERVER_GRPC_URL: 'admin-read',
  AUTH_JWT_SECRET: 'admin-read',
  REDIS_URL: 'gateway-cache',
  // Two services must hold the same value: auth mints with it and the files
  // service verifies with it. A stored-and-read-back file is both.
  VALET_TOKEN_SECRET: 'file-transfer',
  // The address the socket's file lane reaches the files service on, which
  // nothing but a read over that lane exercises.
  WEBSOCKET_SYNC_FILES_URL: 'file-socket-read',
}

/* -------------------------------------------------------------------------- */
/* Remedies owned by this module                                              */
/* -------------------------------------------------------------------------- */

/**
 * `restart` is the honest effort for almost everything in this section: these
 * are environment variables, and the container re-reads them on start.
 */
const CONFIG_AND_RESTART: RemedyEffort = 'restart'

/**
 * The two findings whose fix is on a different service in this deployment. See
 * `remedyForUnreachableGrpcListener` for what this member replaced and why.
 */
const REPAIR_ANOTHER_SERVICE: RemedyEffort = 'peer-service'

function remedyForShortInternalSecret(present: boolean): Remedy {
  return {
    code: 'GRPC_SECRET_TOO_SHORT',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyShortSummary',
      [
        'adminDiagEnvRemedyShortStepSet',
        'adminDiagEnvRemedyShortStepSame',
        'adminDiagEnvRemedyShortStepMinimum',
        'adminDiagEnvRemedyRestartBoth',
      ],
      [
        present ? 'adminDiagEnvRemedyShortBecausePresent' : 'adminDiagEnvRemedyShortBecauseAbsent',
        'adminDiagEnvRemedyShortBecauseNoLength',
      ],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

/**
 * The secret the launcher could not make DURABLE, which is a different fault from
 * the secret that is too short and has a different fix.
 *
 * `mint-failed` is conclusive: the launcher had no secret supplied, none persisted,
 * and could not mint one, so there is nothing for the durable adapter to
 * authenticate with and it never reports ready. `minted-ephemeral` is the one that
 * looks like a working deployment — a secret exists for the life of THIS process
 * and was never written down, so it is correct until one half of the deployment
 * restarts without the other, at which point the two hold different valid secrets
 * and fail exactly like one short secret: the connection succeeds and readiness
 * never arrives. Nothing logs the divergence.
 */
function remedyForUndurableInternalSecret(ephemeral: boolean): Remedy {
  return {
    code: 'GRPC_SECRET_NOT_DURABLE',
    ...localizedRemedyCopy(
      ephemeral ? 'adminDiagEnvRemedyEphemeralSummary' : 'adminDiagEnvRemedyMintFailedSummary',
      [
        'adminDiagEnvRemedyDurableStepSet',
        'adminDiagEnvRemedyDurableStepSame',
        ephemeral ? 'adminDiagEnvRemedyDurableStepVolumeEphemeral' : 'adminDiagEnvRemedyDurableStepVolumeFailed',
        'adminDiagEnvRemedyRestartBoth',
      ],
      [
        ephemeral ? 'adminDiagEnvRemedyDurableBecauseEphemeral' : 'adminDiagEnvRemedyDurableBecauseFailed',
        'adminDiagEnvRemedyDurableBecauseHealthy',
      ],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

/**
 * The findings in this section whose fix is not on this container.
 *
 * These two took `wait` until `peer-service` existed. `wait` was not a lie — the
 * per-call fallback retries gRPC on every call, so the condition genuinely clears
 * with no change here the moment the listener answers — but its chip read
 * "Transient", which understates a permanently dead listener to the point of
 * advising the operator to do nothing. "Another service" says where the action is
 * in the one place an operator reads before the prose.
 */
function remedyForUnreachableGrpcListener(decision: ProxyDecision): Remedy {
  return {
    code: 'GRPC_LISTENER_UNREACHABLE',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyListenerSummary',
      [
        decision === 'auth-grpc-unreachable'
          ? 'adminDiagEnvRemedyListenerStepAuth'
          : 'adminDiagEnvRemedyListenerStepSyncing',
        'adminDiagEnvRemedyListenerStepNoForce',
        'adminDiagEnvRemedyListenerStepReread',
      ],
      [
        { key: 'adminDiagEnvRemedyListenerBecauseDecision', values: { decision } },
        'adminDiagEnvRemedyListenerBecauseHttp',
      ],
    ),
    effort: REPAIR_ANOTHER_SERVICE,
    basis: 'verified',
  }
}

function remedyForGrpcServingHttp(): Remedy {
  return {
    code: 'GRPC_BOUND_SERVING_HTTP',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyServingSummary',
      [
        'adminDiagEnvRemedyServingStepListener',
        'adminDiagEnvRemedyServingStepRefused',
        'adminDiagEnvRemedyServingStepRestart',
      ],
      ['adminDiagEnvRemedyServingBecauseTopology', 'adminDiagEnvRemedyServingBecauseInvisible'],
    ),
    effort: REPAIR_ANOTHER_SERVICE,
    basis: 'verified',
  }
}

function remedyForGrpcCallsRefused(): Remedy {
  return {
    code: 'GRPC_CALLS_REFUSED',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyRefusedSummary',
      [
        'adminDiagEnvRemedyRefusedStepLogs',
        'adminDiagEnvRemedyRefusedStepSeparate',
        'adminDiagEnvRemedyRefusedStepReread',
      ],
      ['adminDiagEnvRemedyRefusedBecause'],
    ),
    effort: REPAIR_ANOTHER_SERVICE,
    basis: 'verified',
  }
}

function remedyForPartitionedWithoutSecure(): Remedy {
  return {
    code: 'COOKIE_PARTITIONED_WITHOUT_SECURE',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyPartitionedSummary',
      [
        'adminDiagEnvRemedyPartitionedStepSecure',
        'adminDiagEnvRemedyPartitionedStepHttp',
        'adminDiagEnvRemedyPartitionedStepBoth',
        'adminDiagEnvRemedyRestartAuth',
      ],
      ['adminDiagEnvRemedyPartitionedBecauseFlags', 'adminDiagEnvRemedyPartitionedBecauseQuickstart'],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

function remedyForE2eTestMode(): Remedy {
  return {
    code: 'E2E_TEST_MODE_ENABLED',
    ...localizedRemedyCopy(
      'adminDiagEnvRemedyE2eSummary',
      ['adminDiagEnvRemedyE2eStepUnset', 'adminDiagEnvRemedyE2eStepRestart', 'adminDiagEnvRemedyE2eStepRead'],
      ['adminDiagEnvRemedyE2eBecauseFlag', 'adminDiagEnvRemedyE2eBecauseHarness'],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

/**
 * Both remedies below take `readonly KnownEnvKey[]`, not `readonly string[]`.
 *
 * They JOIN the names they are handed into a summary that reaches the screen and
 * both copyable reports, so being unable to be given a server string is worth
 * more than remembering to scrub one — the discipline `remedyForClientGap`
 * arrived at. Nothing reachable passes them a wire key today (only `required`
 * and `inert` rows get here, and a row's key is already a literal of this build),
 * and that is precisely the kind of fact that stops being true quietly.
 */
function remedyForAbsentRequiredConfig(keys: readonly KnownEnvKey[]): Remedy {
  return {
    code: 'REQUIRED_CONFIG_ABSENT',
    ...localizedRemedyCopy(
      keyListMessage(keys, 'adminDiagEnvRemedyAbsentSummaryOne', 'adminDiagEnvRemedyAbsentSummaryMany'),
      ['adminDiagEnvRemedyAbsentStepSet', 'adminDiagEnvRemedyAbsentStepWhere', 'adminDiagEnvRemedyAbsentStepRestart'],
      ['adminDiagEnvRemedyAbsentBecauseTopology', 'adminDiagEnvRemedyAbsentBecausePresence'],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

/** The one/many summary for a list of variable names; the names stay verbatim. */
function keyListMessage(
  keys: readonly KnownEnvKey[],
  one: DiagnosticUiKey,
  many: DiagnosticUiKey,
): DiagnosticUiMessage {
  return { key: keys.length === 1 ? one : many, values: { count: String(keys.length), keys: keys.join(', ') } }
}

function remedyForInertConfig(keys: readonly KnownEnvKey[]): Remedy {
  return {
    code: 'CONFIG_SET_BUT_NEVER_READ',
    ...localizedRemedyCopy(
      keyListMessage(keys, 'adminDiagEnvRemedyInertSummaryOne', 'adminDiagEnvRemedyInertSummaryMany'),
      ['adminDiagEnvRemedyInertStepRead', 'adminDiagEnvRemedyInertStepDont', 'adminDiagEnvRemedyInertStepRemove'],
      ['adminDiagEnvRemedyInertBecauseExpensive', 'adminDiagEnvRemedyInertBecauseTopology'],
    ),
    effort: CONFIG_AND_RESTART,
    basis: 'verified',
  }
}

/* -------------------------------------------------------------------------- */
/* Block 1: what shape of deployment is this                                  */
/* -------------------------------------------------------------------------- */

/**
 * What the auth-probe row says, in four reported states plus two absences that
 * are not the same absence.
 *
 * NO ARM IS A FAULT. The row exists to EXPLAIN the four auth-owned rows, and the
 * commonest reason they are absent is a deployment where auth has no HTTP
 * listener at all. A verdict here would alarm every single-container operator
 * and would also double-count a real auth outage, which the Database & internal
 * comms section reports with its own probe and its own findings.
 */
function authProbeNoteSuffix(reported: string | undefined): DiagnosticUiKey {
  const outcome = AUTH_RUNTIME_PROBES.find((candidate) => candidate === reported)

  if (reported === undefined) {
    return 'adminDiagEnvAuthProbeUnreported'
  }
  if (outcome === undefined) {
    return 'adminDiagEnvAuthProbeUnrecognised'
  }

  return AUTH_PROBE_NOTE[outcome]
}

function buildShapeBlock(topology: DeploymentTopology | undefined, runtime: EnvironmentRuntimeView): DiagnosticBlock {
  const recorded = topology?.recorded === true
  const mode: DeploymentModeToken | undefined = recorded ? (topology?.mode ?? 'unset') : undefined
  const bindable = recorded ? topology?.grpcProxyBindableInThisMode : undefined
  const switchSetting = recorded ? topology?.syncSwitchSetting : undefined

  const rows: DiagnosticRow[] = [
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvShapeHeading),
      value: mode === undefined ? safeConstant('not reported') : MODE_SHAPE[mode],
      ...absentOr(mode, 'informational'),
      ...rowCopy(
        'adminDiagEnvShapeHeading',
        mode === undefined ? 'adminDiagEnvShapeUnreportedNote' : MODE_NOTE[mode],
        mode === undefined ? {} : { value: { key: MODE_SHAPE_KEY[mode] } },
      ),
    }),
    observedRow({
      label: safeConstant('MODE'),
      observed: mode,
      value: safeEnum(mode, DEPLOYMENT_MODES),
      verdict: 'informational',
      ...rowCopy(undefined, 'adminDiagEnvModeRawNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvGrpcAppliesLabel),
      value: safeYesNo(bindable),
      ...absentOr(bindable, 'informational'),
      ...rowCopy('adminDiagEnvGrpcAppliesLabel', 'adminDiagEnvGrpcAppliesNote'),
    }),
    observedRow({
      label: safeConstant('SERVICE_PROXY_TYPE'),
      observed: recorded ? topology?.serviceProxySetting : undefined,
      value: safeEnum(recorded ? topology?.serviceProxySetting : undefined, SERVICE_PROXY_SETTINGS),
      verdict: 'informational',
      ...rowCopy(undefined, 'adminDiagEnvProxySettingNote'),
    }),
    observedRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvProxyBoundLabel),
      observed: recorded ? topology?.boundServiceProxy : undefined,
      value: safeEnum(recorded ? topology?.boundServiceProxy : undefined, BOUND_SERVICE_PROXIES),
      verdict: 'informational',
      ...rowCopy('adminDiagEnvProxyBoundLabel', 'adminDiagEnvProxyBoundNote'),
    }),
    observedRow({
      label: safeConstant('CACHE_TYPE'),
      observed: recorded ? topology?.cacheSetting : undefined,
      value: safeEnum(recorded ? topology?.cacheSetting : undefined, CACHE_SETTINGS),
      verdict: 'informational',
      ...rowCopy(undefined, 'adminDiagEnvCacheNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvRedisBoundLabel),
      value: safeYesNo(recorded ? topology?.redisBound : undefined),
      ...absentOr(recorded ? topology?.redisBound : undefined, 'informational'),
      ...rowCopy('adminDiagEnvRedisBoundLabel', 'adminDiagEnvRedisBoundNote'),
    }),
    observedRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvSyncSwitchLabel),
      observed: switchSetting,
      value: safeEnum(switchSetting, SYNC_SWITCH_SETTINGS),
      verdict: switchSetting === 'false' ? 'degraded' : 'informational',
      ...rowCopy('adminDiagEnvSyncSwitchLabel', 'adminDiagEnvSyncSwitchNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvUptimeLabel),
      value: safeDuration(runtime.processUptimeSeconds),
      ...absentOr(runtime.processUptimeSeconds, 'informational'),
      ...rowCopy('adminDiagEnvUptimeLabel', 'adminDiagEnvUptimeNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvAuthUptimeLabel),
      value: safeDuration(runtime.authProcessUptimeSeconds),
      ...absentOr(runtime.authProcessUptimeSeconds, 'informational'),
      ...rowCopy('adminDiagEnvAuthUptimeLabel', 'adminDiagEnvAuthUptimeNote'),
    }),
    observedRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvAuthProbeLabel),
      observed: runtime.authRuntimeProbe,
      value: safeEnum(runtime.authRuntimeProbe, AUTH_RUNTIME_PROBES),
      verdict: 'informational',
      ...rowCopy('adminDiagEnvAuthProbeLabel', 'adminDiagEnvAuthProbeNote', {
        noteSuffix: authProbeNoteSuffix(runtime.authRuntimeProbe),
      }),
    }),
  ]

  return {
    ...blockCopy('adminDiagEnvShapeHeading', 'adminDiagEnvShapeDescription'),
    rows,
    findings: [],
  }
}

/* -------------------------------------------------------------------------- */
/* Block 2: the durable backend transport, and what it is really doing        */
/* -------------------------------------------------------------------------- */

/**
 * The three states the internal gRPC auth secret is reported as, plus TWO kinds of
 * honesty that are not the same kind.
 *
 * `unmeasured` — a lane decision WAS reported, and it is one the resolver reaches
 * before its length test, so the threshold was genuinely not measured on this
 * deployment.
 *
 * `unreported` — no lane decision this row can read was reported, so the threshold
 * check did not run here. Split out because collapsing it onto `unmeasured` made
 * the row print "the boot-time lane resolver returned before it reached the length
 * test on this deployment" over a deployment whose resolver was never read — a
 * confident statement about an observation that was never made, which is the one
 * thing this pane's contract forbids outright.
 *
 * It was the state EVERY deployment was in while the decision had no producer, and
 * it is now the state of two narrower ones: a server older than the field, and a
 * server reporting the `unset` sentinel — a gateway started outside the shipped
 * supervisor, which never runs the resolver at all. Both of those genuinely did
 * not measure the secret, and neither of them returned early from a check.
 */
export const GRPC_SECRET_STATES = ['sufficient', 'too-short', 'absent', 'unmeasured', 'unreported'] as const

export type GrpcSecretState = (typeof GRPC_SECRET_STATES)[number]

/**
 * The decisions the lane resolver can only have reached AFTER its length test
 * passed. It probes a listener last, so either `*-grpc-unreachable` code — and
 * `grpc-default` itself — establishes a secret at or above the minimum.
 */
const DECISIONS_PAST_SECRET_CHECK: readonly ProxyDecision[] = [
  'grpc-default',
  'auth-grpc-unreachable',
  'syncing-grpc-unreachable',
]

/**
 * The secret as three states plus an honest fourth — from two closed enums, and
 * never a length.
 *
 * The boot-time lane resolver measures the secret against the 32-byte minimum
 * and records `no-secret` when it falls short. Read together with the presence
 * boolean, that separates two causes which used to share one symptom:
 *
 *   decision `no-secret` + present      -> set, and SHORTER than 32 bytes
 *   decision `no-secret` + not present  -> not set at all
 *   any decision past the length test   -> at least 32 bytes
 *
 * `operator`, `not-colocated` and `no-grpc-urls` all return BEFORE the length
 * test, so on those the length was never measured and `unmeasured` is the only
 * honest answer: presence is then all there is, and it is reported as the proxy
 * it is.
 *
 * NO DECISION AT ALL IS A DIFFERENT ANSWER AND IS NOW REPORTED AS ONE. It used to
 * collapse onto `unmeasured`, whose copy asserts that the resolver ran and
 * returned early — so a deployment that never reported a decision was told why its
 * resolver stopped. Two states that produce the same verdict and different
 * sentences, which is the point: one says the check ran and could not measure, the
 * other says the check did not run.
 */
export function describeInternalGrpcSecret(
  decision: ProxyDecision | undefined,
  present: boolean | undefined,
): GrpcSecretState | undefined {
  if (decision === 'no-secret') {
    return present === true ? 'too-short' : 'absent'
  }
  if (decision !== undefined && DECISIONS_PAST_SECRET_CHECK.includes(decision)) {
    return 'sufficient'
  }
  if (present === undefined) {
    return undefined
  }
  return decision === undefined ? 'unreported' : 'unmeasured'
}

const SECRET_LABEL = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretLabel)

const SECRET_SUFFICIENT = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretSufficient)

const SECRET_TOO_SHORT = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretTooShort)

const SECRET_ABSENT = safeConstant('not set')

const SECRET_UNMEASURED = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretUnmeasured)

const SECRET_THRESHOLD_UNREPORTED = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretThresholdUnreported)

/** The secret row's label and note keys, with an optional value and note suffix. */
function secretCopy(extra: Parameters<typeof rowCopy>[2] = {}) {
  return rowCopy('adminDiagEnvSecretLabel', 'adminDiagEnvSecretNote', extra)
}

function secretRow(
  state: GrpcSecretState | undefined,
  present: boolean | undefined,
  witness: WitnessOf,
  durableBackendInProcess: boolean,
): DiagnosticRow {
  // What NO reading of the secret on one side can say — that both sides hold the
  // same one — is exactly what a sync committed over the durable lane shows.
  const sameOnBothSides = witness('durable-sync')

  /**
   * *** A SECRET FOR A LANE THIS DEPLOYMENT DOES NOT HAVE. *** The internal gRPC
   * secret authenticates the gateway to a SEPARATE syncing server. A single
   * container has none: the server reports its service proxy as `direct-call`,
   * the durable backend is called in-process, and no gRPC adapter is ever
   * constructed. This row read "not set" there and scored it NOT WORKING — the
   * one red row of the section on a stock single container — while the
   * configuration block beneath it correctly called the same variable "never read
   * here".
   *
   * ONLY on the server's own report of `direct-call`. Every topology that has a
   * separate syncing server keeps this row exactly as it was: a deployment that
   * asked for gRPC and did not get it is the case the row exists to explain.
   */
  if (durableBackendInProcess) {
    return diagnosticRow({
      label: SECRET_LABEL,
      value: safeNothingToReport('the durable backend runs in this process'),
      verdict: 'not-applicable',
      evidence: evidenceNothingToReport(
        en('adminDiagEnvSecretInProcessEvidence'),
        'adminDiagEnvSecretInProcessEvidence',
      ),
      ...secretCopy(),
    })
  }

  if (state === undefined) {
    return diagnosticRow({
      label: SECRET_LABEL,
      value: safePresence(undefined),
      verdict: 'undetermined',
      evidence: EVIDENCE_ABSENT,
      ...secretCopy(),
    })
  }

  if (state === 'sufficient') {
    return diagnosticRow({
      label: SECRET_LABEL,
      value: SECRET_SUFFICIENT,
      verdict: 'healthy',
      evidence: evidenceProxy({
        observed: { key: 'adminDiagEnvSecretObserved' },
        cannotConfirm: { key: 'adminDiagEnvSecretClaim' },
        necessaryCondition: true,
        confirmedBy: sameOnBothSides,
      }),
      ...secretCopy({ value: { key: 'adminDiagEnvSecretSufficient' } }),
    })
  }

  if (state === 'unreported') {
    return diagnosticRow({
      label: SECRET_LABEL,
      value: safeTokens(safePresence(present), SECRET_THRESHOLD_UNREPORTED),
      verdict: present === true ? 'healthy' : 'broken',
      evidence: presenceProxy('SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET', sameOnBothSides),
      ...secretCopy({
        noteSuffix: 'adminDiagEnvSecretUnreportedNote',
        valueParts: [safePresence(present), { key: 'adminDiagEnvSecretThresholdUnreported' }],
      }),
    })
  }

  if (state === 'unmeasured') {
    return diagnosticRow({
      label: SECRET_LABEL,
      value: safeTokens(safePresence(present), SECRET_UNMEASURED),
      verdict: present === true ? 'healthy' : 'broken',
      evidence: presenceProxy('SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET', sameOnBothSides),
      ...secretCopy({
        noteSuffix: 'adminDiagEnvSecretUnmeasuredNote',
        valueParts: [safePresence(present), { key: 'adminDiagEnvSecretUnmeasured' }],
      }),
    })
  }

  return diagnosticRow({
    label: SECRET_LABEL,
    value: state === 'too-short' ? SECRET_TOO_SHORT : SECRET_ABSENT,
    verdict: 'broken',
    evidence: EVIDENCE_DIRECT,
    ...secretCopy(state === 'too-short' ? { value: { key: 'adminDiagEnvSecretTooShort' } } : {}),
  })
}

/* -------------------------------------------------------------------------- */
/* The same secret, asked a different question: how did it come to be          */
/* -------------------------------------------------------------------------- */

const SECRET_ORIGIN_LABEL = safeConstant(englishDiagnosticsUi.adminDiagEnvSecretOriginLabel)

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What each origin state means, and what
 * it costs. A state nobody wrote a sentence for fails compilation rather than
 * inheriting another state's.
 *
 * The two that matter are the two that look like success. A secret minted and not
 * persisted, and a mint that failed, are both invisible from outside the
 * container: the socket stays up, carries collaboration, API RPC, invites and
 * files, and withholds note syncing only.
 */
const SECRET_ORIGIN_NOTE = {
  supplied: 'adminDiagEnvSecretOriginSupplied',
  persisted: 'adminDiagEnvSecretOriginPersisted',
  'minted-persisted': 'adminDiagEnvSecretOriginMintedPersisted',
  'minted-ephemeral': 'adminDiagEnvSecretOriginMintedEphemeral',
  'not-colocated': 'adminDiagEnvSecretOriginNotColocated',
  'mint-failed': 'adminDiagEnvSecretOriginMintFailed',
  unset: 'adminDiagEnvSecretOriginUnset',
  other: 'adminDiagEnvSecretOriginOther',
} as const satisfies Record<InternalGrpcSecretOrigin, DiagnosticUiKey>

/**
 * The note for a token outside the set entirely — this build being behind the
 * server, which is a different fact from the server's own `other` sentinel above
 * and must not borrow its sentence. One says the launcher said something its
 * gateway could not name; this one says the gateway named it and this client
 * cannot.
 */
const SECRET_ORIGIN_UNRECOGNISED_NOTE = 'adminDiagEnvSecretOriginUnrecognised' satisfies DiagnosticUiKey

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** The verdict each origin carries.
 *
 * The three durable origins are `informational` and deliberately NOT `healthy`: a
 * stable secret is still only one half of the condition — both sides must hold the
 * same one — and that claim is made, and capped, on the row above. Claiming health
 * twice for one secret is how a green chip came to sit over a withheld operation.
 */
const SECRET_ORIGIN_VERDICT: Record<InternalGrpcSecretOrigin, Verdict> = {
  supplied: 'informational',
  persisted: 'informational',
  'minted-persisted': 'informational',
  'minted-ephemeral': 'degraded',
  'not-colocated': 'informational',
  'mint-failed': 'broken',
  unset: 'informational',
  other: 'informational',
}

/**
 * The origin row. A STATE and never the secret, never a length, and never a path:
 * the words "persisted" and "ephemeral" are constants of this build, and the token
 * itself is admitted only if it is one this build compiled in.
 */
function secretOriginRow(reported: string | undefined): DiagnosticRow {
  const state = INTERNAL_GRPC_SECRET_STATES.find((candidate) => candidate === reported)

  return diagnosticRow({
    label: SECRET_ORIGIN_LABEL,
    value: safeEnum(reported, INTERNAL_GRPC_SECRET_STATES),
    ...absentOr(reported, state === undefined ? 'informational' : SECRET_ORIGIN_VERDICT[state]),
    ...rowCopy(
      'adminDiagEnvSecretOriginLabel',
      state === undefined
        ? reported === undefined
          ? 'adminDiagEnvSecretOriginUnreported'
          : SECRET_ORIGIN_UNRECOGNISED_NOTE
        : SECRET_ORIGIN_NOTE[state],
    ),
  })
}

/** The three states `boundServiceProxy` and the runtime ledger separate together. */
export const GRPC_HEALTH_STATES = [
  'http-by-configuration',
  'in-process-direct-call',
  'grpc-no-fallback-recorded',
  'grpc-serving-http',
] as const

export type GrpcHealthState = (typeof GRPC_HEALTH_STATES)[number]

const GRPC_HEALTH_VALUE_KEY = {
  'http-by-configuration': 'adminDiagEnvGrpcHealthHttpConfig',
  'in-process-direct-call': 'adminDiagEnvGrpcHealthInProcess',
  'grpc-no-fallback-recorded': 'adminDiagEnvGrpcHealthNoFallback',
  'grpc-serving-http': 'adminDiagEnvGrpcHealthServingHttp',
} as const satisfies Record<GrpcHealthState, DiagnosticUiKey>

const GRPC_HEALTH_VALUE: Record<GrpcHealthState, SafeValue> = {
  'http-by-configuration': safeConstant(englishDiagnosticsUi[GRPC_HEALTH_VALUE_KEY['http-by-configuration']]),
  'in-process-direct-call': safeConstant(englishDiagnosticsUi[GRPC_HEALTH_VALUE_KEY['in-process-direct-call']]),
  'grpc-no-fallback-recorded': safeConstant(englishDiagnosticsUi[GRPC_HEALTH_VALUE_KEY['grpc-no-fallback-recorded']]),
  'grpc-serving-http': safeConstant(englishDiagnosticsUi[GRPC_HEALTH_VALUE_KEY['grpc-serving-http']]),
}

type LaneTotals = {
  degraded: number | undefined
  refused: number | undefined
  lastClass: string | undefined
  lastLane: GrpcFallbackLane | undefined
  lastAgeSeconds: number | undefined
}

const NO_TOTALS: LaneTotals = {
  degraded: undefined,
  refused: undefined,
  lastClass: undefined,
  lastLane: undefined,
  lastAgeSeconds: undefined,
}

/**
 * Sum the lanes, and keep the most recent failure's lane and class.
 *
 * "Most recent" is the SMALLEST age: these are durations since the failure, not
 * instants, so the freshest one has the least elapsed time behind it. Getting
 * that comparison the wrong way round would attribute a live outage to whichever
 * lane last failed longest ago.
 *
 * A fallback block with no lane in it at all returns every field undefined
 * rather than zero, because a zero would claim direct evidence of no
 * degradations from a payload that reported nothing.
 */
function laneTotals(fallback: TransportFallbackView | undefined): LaneTotals {
  if (fallback === undefined) {
    return NO_TOTALS
  }

  let seen = false
  let degraded = 0
  let refused = 0
  let lastClass: string | undefined
  let lastLane: GrpcFallbackLane | undefined
  let lastAgeMs: number | undefined

  for (const lane of GRPC_FALLBACK_LANES) {
    const view = fallback.lanes?.[lane]
    if (view === undefined || view === null) {
      continue
    }
    seen = true
    degraded += typeof view.degradedCalls === 'number' && view.degradedCalls >= 0 ? view.degradedCalls : 0
    refused += typeof view.refusedCalls === 'number' && view.refusedCalls >= 0 ? view.refusedCalls : 0

    const age =
      typeof view.lastFailureAgeMs === 'number' && Number.isFinite(view.lastFailureAgeMs) && view.lastFailureAgeMs >= 0
        ? view.lastFailureAgeMs
        : undefined
    if (age !== undefined && (lastAgeMs === undefined || age < lastAgeMs)) {
      lastAgeMs = age
      lastLane = lane
      lastClass = typeof view.lastFailureClass === 'string' ? view.lastFailureClass : undefined
    }
  }

  if (!seen) {
    return NO_TOTALS
  }

  return {
    degraded,
    refused,
    lastClass,
    lastLane,
    lastAgeSeconds: lastAgeMs === undefined ? undefined : lastAgeMs / 1000,
  }
}

/**
 * What the decision row says, in five branches that are five different facts.
 *
 * The blank this row used to carry was traced to the launcher assigning
 * `SRN_SERVICE_PROXY_TYPE_DECISION` in eight branches and never EXPORTING it: the
 * echo on the next line was always right, because it ran in the same shell, and
 * the line after it `exec`s the gateway, where a child inherits only exported
 * variables. Both halves are fixed — the export, and a closed union on the
 * deployment report — so the row reads a reported decision now.
 *
 * The four non-reasons are kept apart because the sentences are not
 * interchangeable. `unset` is a launcher that recorded nothing, ABSENT is a server
 * too old to carry the field, `other` is the launcher recording a token its own
 * gateway could not name, and a token outside the set is this client being behind.
 * Collapsing any pair of those produces a confident statement about an observation
 * that was not made, which is the one thing this pane's contract forbids outright.
 */
function decisionNoteSuffix(
  reported: string | undefined,
  decision: ProxyDecision | undefined,
): DiagnosticUiKey | undefined {
  if (reported === undefined) {
    return 'adminDiagEnvDecisionUnreported'
  }
  if (reported === 'unset') {
    return 'adminDiagEnvDecisionUnset'
  }
  if (reported === 'other') {
    return 'adminDiagEnvDecisionOther'
  }
  if (decision === undefined) {
    return 'adminDiagEnvDecisionUnrecognised'
  }

  return undefined
}

function buildTransportBlock(
  topology: DeploymentTopology | undefined,
  fallback: TransportFallbackView | undefined,
  witness: WitnessOf,
): DiagnosticBlock {
  const recorded = topology?.recorded === true
  // Read off the TOPOLOGY, where the server puts it. Gated on `recorded` for the
  // same reason every other topology field is: an unrecorded block is silence,
  // not a set of defaults.
  const reportedDecision = recorded ? topology?.serviceProxyDecision : undefined
  const decision = PROXY_DECISIONS.find((candidate) => candidate === reportedDecision)
  const secretOrigin = recorded ? topology?.internalGrpcSecretState : undefined
  const bound = recorded ? topology?.boundServiceProxy : undefined
  const secretPresent = presenceOf(topology, 'SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET')
  const secret = describeInternalGrpcSecret(decision, secretPresent)
  const totals = laneTotals(fallback)
  const unreachable = decision === 'auth-grpc-unreachable' || decision === 'syncing-grpc-unreachable'
  /**
   * Whether the three "most recent failure" rows have nothing to describe.
   *
   * ESTABLISHED, NOT ASSUMED: the gateway reported its per-lane counters, both
   * totals read zero, and it named no last failure. Only then is the absence of
   * a failure class a fact rather than a gap. Counters that are absent, or
   * non-zero with no failure named beside them, leave the rows on `not reported`
   * — a failure nobody described is not a failure that did not happen.
   */
  const noFailureRecorded =
    totals.degraded === 0 &&
    totals.refused === 0 &&
    totals.lastClass === undefined &&
    totals.lastLane === undefined &&
    totals.lastAgeSeconds === undefined
  const noFailure = {
    value: safeNothingToReport('no gRPC failure recorded'),
    verdict: 'not-applicable' as const,
    evidence: evidenceNothingToReport(en('adminDiagEnvNoFailureEvidence'), 'adminDiagEnvNoFailureEvidence'),
  }

  const health: GrpcHealthState | undefined =
    bound === 'http'
      ? 'http-by-configuration'
      : bound === 'direct-call'
        ? 'in-process-direct-call'
        : bound === 'grpc' && fallback !== undefined
          ? fallback.everDegraded === true
            ? 'grpc-serving-http'
            : 'grpc-no-fallback-recorded'
          : undefined

  const rows: DiagnosticRow[] = [
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvDecisionLabel),
      value: safeEnum(reportedDecision, SERVICE_PROXY_DECISIONS),
      ...absentOr(reportedDecision, decision === 'no-secret' || unreachable ? 'degraded' : 'informational'),
      ...rowCopy('adminDiagEnvDecisionLabel', 'adminDiagEnvDecisionNote', {
        noteSuffix: decisionNoteSuffix(reportedDecision, decision),
      }),
    }),
    secretRow(secret, secretPresent, witness, recorded && bound === 'direct-call'),
    secretOriginRow(secretOrigin),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvGrpcHealthLabel),
      value: health === undefined ? safePresence(undefined) : GRPC_HEALTH_VALUE[health],
      verdict:
        health === 'grpc-serving-http'
          ? 'degraded'
          : health === 'grpc-no-fallback-recorded'
            ? 'healthy'
            : 'informational',
      evidence:
        health === undefined
          ? EVIDENCE_ABSENT
          : health === 'grpc-no-fallback-recorded'
            ? evidenceProxy({
                observed: { key: 'adminDiagEnvGrpcHealthObserved' },
                cannotConfirm: { key: 'adminDiagEnvGrpcHealthClaim' },
                necessaryCondition: true,
                // The session behind every authenticated request is validated over
                // this lane when gRPC is the bound proxy, so the admin read this
                // pane is built from IS a call the lane carried.
                confirmedBy: witness('admin-read'),
              })
            : EVIDENCE_DIRECT,
      ...rowCopy(
        'adminDiagEnvGrpcHealthLabel',
        'adminDiagEnvGrpcHealthNote',
        health === undefined ? {} : { value: { key: GRPC_HEALTH_VALUE_KEY[health] } },
      ),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvDegradedCallsLabel),
      value: safeCount(totals.degraded),
      ...absentOr(totals.degraded, totals.degraded !== undefined && totals.degraded > 0 ? 'degraded' : 'informational'),
      ...rowCopy('adminDiagEnvDegradedCallsLabel', 'adminDiagEnvDegradedCallsNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvRefusedCallsLabel),
      value: safeCount(totals.refused),
      ...absentOr(totals.refused, totals.refused !== undefined && totals.refused > 0 ? 'degraded' : 'informational'),
      ...rowCopy('adminDiagEnvRefusedCallsLabel', 'adminDiagEnvRefusedCallsNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvLastFailureLabel),
      ...(noFailureRecorded
        ? noFailure
        : { value: safeEnum(totals.lastClass, GRPC_FAILURE_CLASSES), ...absentOr(totals.lastClass, 'informational') }),
      ...rowCopy('adminDiagEnvLastFailureLabel', 'adminDiagEnvLastFailureNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvLastLaneLabel),
      ...(noFailureRecorded
        ? noFailure
        : { value: safeEnum(totals.lastLane, GRPC_FALLBACK_LANES), ...absentOr(totals.lastLane, 'informational') }),
      ...rowCopy('adminDiagEnvLastLaneLabel', 'adminDiagEnvLastLaneNote'),
    }),
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvLastAgeLabel),
      ...(noFailureRecorded
        ? noFailure
        : { value: safeDuration(totals.lastAgeSeconds), ...absentOr(totals.lastAgeSeconds, 'informational') }),
      ...rowCopy('adminDiagEnvLastAgeLabel', 'adminDiagEnvLastAgeNote'),
    }),
  ]

  const findings: DiagnosticFinding[] = []

  if (secret === 'too-short' || secret === 'absent') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('GRPC_SECRET_TOO_SHORT'),
        ...findingCopy(
          secret === 'too-short' ? 'adminDiagEnvSecretTooShortTitle' : 'adminDiagEnvSecretAbsentTitle',
          'adminDiagEnvSecretShortDetail',
        ),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForShortInternalSecret(secret === 'too-short'),
      }),
    )
  }

  /**
   * *** AT MOST ONE FINDING ABOUT THIS SECRET. ***
   *
   * The two questions asked of it — is it long enough, and where did it come
   * from — have one answer in common, and it is reachable: a launcher that could
   * not mint leaves the resolver with no secret, so `mint-failed` and the
   * threshold's `absent` arrive together. Both findings then say "set the
   * variable" in different words with overlapping steps, and an operator reading
   * two remedy cards for one fix has to work out whether they are the same fix.
   *
   * So the DURABILITY finding yields to the more fundamental one: if the pane has
   * already said there is no usable secret, it does not also say the one that
   * does not exist was not written down. The ROW still reports `mint-failed`
   * either way, so nothing is hidden — only the second remedy card. Nothing
   * suppresses `minted-ephemeral`, because the threshold finding cannot fire with
   * it: an ephemeral secret is present and long enough, and is exactly the state
   * no other row can see.
   */
  const secretAlreadyFaulted = secret === 'absent' || secret === 'too-short'

  if (!secretAlreadyFaulted && (secretOrigin === 'minted-ephemeral' || secretOrigin === 'mint-failed')) {
    const ephemeral = secretOrigin === 'minted-ephemeral'
    findings.push(
      diagnosticFinding({
        code: safeConstant('GRPC_SECRET_NOT_DURABLE'),
        ...(ephemeral
          ? findingCopy('adminDiagEnvSecretEphemeralTitle', 'adminDiagEnvSecretEphemeralDetail')
          : findingCopy('adminDiagEnvSecretMintFailedTitle', 'adminDiagEnvSecretMintFailedDetail')),
        verdict: ephemeral ? 'degraded' : 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForUndurableInternalSecret(ephemeral),
      }),
    )
  }

  if (unreachable && decision !== undefined) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('GRPC_LISTENER_UNREACHABLE'),
        ...findingCopy('adminDiagEnvListenerTitle', 'adminDiagEnvListenerDetail'),
        verdict: 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForUnreachableGrpcListener(decision),
      }),
    )
  }

  if (health === 'grpc-serving-http') {
    findings.push(
      diagnosticFinding({
        code: safeConstant('GRPC_BOUND_SERVING_HTTP'),
        ...findingCopy('adminDiagEnvServingHttpTitle', 'adminDiagEnvServingHttpDetail'),
        verdict: 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForGrpcServingHttp(),
      }),
    )
  }

  if (totals.refused !== undefined && totals.refused > 0) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('GRPC_CALLS_REFUSED'),
        ...findingCopy('adminDiagEnvRefusedTitle', 'adminDiagEnvRefusedDetail'),
        verdict: 'degraded',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForGrpcCallsRefused(),
      }),
    )
  }

  return {
    ...blockCopy('adminDiagEnvTransportHeading', 'adminDiagEnvTransportDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* Block 3: how sessions are held                                             */
/* -------------------------------------------------------------------------- */

function buildSessionBlock(
  topology: DeploymentTopology | undefined,
  runtime: EnvironmentRuntimeView,
  servedOverHttps: boolean | undefined,
): DiagnosticBlock {
  const jwtSecret = presenceOf(topology, 'AUTH_JWT_SECRET')
  const partitionedWithoutSecure = runtime.cookiePartitioned === true && runtime.cookieSecure === false
  const secureOffOnPlainHttp: DiagnosticUiKey | undefined =
    runtime.cookieSecure === false && servedOverHttps === false ? 'adminDiagEnvCookieSecurePlainHttp' : undefined
  function flagValue(flag: boolean | undefined): { value?: DiagnosticUiMessage } {
    return flag === undefined ? {} : { value: { key: flag ? 'adminDiagEnvFlagOn' : 'adminDiagEnvFlagOff' } }
  }

  /**
   * *** THREE EMPTY ROWS OR ONE SENTENCE — AND THEY RETURN NOW. ***
   *
   * All three are read by the AUTH process. While nothing reported them they
   * rendered "not reported" in a column, which an operator read as three broken
   * checks rather than as one input nobody sent, so they were collapsed the way
   * the admission block in `websocketSection.ts` is. The auth runtime route
   * publishes all three today, so on a deployment where that route answers the
   * three rows are back, flag by flag, exactly as this comment promised.
   *
   * The collapse SURVIVES for the deployments where it is still the truth — an
   * older server, and every deployment whose auth process has no HTTP listener to
   * probe — and its one row now says WHICH of those it is instead of implying
   * nobody publishes the facts.
   *
   * It keeps `undetermined`: each of the three carried that when absent, and the
   * cookie pair in particular is a configuration that silently discards every
   * session, so a block that fell to healthy for want of a reading would be
   * reassuring about the exact thing it cannot see. A reading cannot be
   * synthesised here either, because these are EFFECTIVE values rather than
   * presence: both default to true when unset, so "unset" and "off" are opposite
   * answers.
   */
  const runtimeFlagsReported =
    runtime.cookieSecure !== undefined || runtime.cookiePartitioned !== undefined || runtime.e2eTesting !== undefined

  const rows: DiagnosticRow[] = runtimeFlagsReported
    ? [
        diagnosticRow({
          label: safeConstant(englishDiagnosticsUi.adminDiagEnvCookieSecureLabel),
          value: safeState(runtime.cookieSecure, 'on', 'off'),
          // *** "OFF" IS ONLY A FAULT WHERE THE PAGE IS SERVED OVER HTTPS. *** A
          // browser will not send a Secure cookie over plain HTTP, so on a
          // deployment served that way "off" is the one setting under which
          // sign-in works at all — and this row called it a degradation, which
          // made every plain-HTTP deployment read "working, with something lost"
          // over a correct setting. What is lost there is HTTPS, and the Browser
          // section's secure-context row is where that is said. Unknown how the
          // page was served: the cautious reading stands.
          ...absentOr(
            runtime.cookieSecure,
            runtime.cookieSecure === false && servedOverHttps !== false ? 'degraded' : 'informational',
          ),
          ...rowCopy('adminDiagEnvCookieSecureLabel', 'adminDiagEnvCookieSecureNote', {
            noteSuffix: secureOffOnPlainHttp,
            ...flagValue(runtime.cookieSecure),
          }),
        }),
        diagnosticRow({
          label: safeConstant(englishDiagnosticsUi.adminDiagEnvCookiePartitionedLabel),
          value: safeState(runtime.cookiePartitioned, 'on', 'off'),
          ...absentOr(runtime.cookiePartitioned, partitionedWithoutSecure ? 'broken' : 'informational'),
          ...rowCopy(
            'adminDiagEnvCookiePartitionedLabel',
            'adminDiagEnvCookiePartitionedNote',
            flagValue(runtime.cookiePartitioned),
          ),
        }),
        diagnosticRow({
          label: safeConstant(englishDiagnosticsUi.adminDiagEnvE2eLabel),
          value: safeYesNo(runtime.e2eTesting),
          ...absentOr(runtime.e2eTesting, runtime.e2eTesting === true ? 'broken' : 'healthy'),
          ...rowCopy('adminDiagEnvE2eLabel', 'adminDiagEnvE2eNote'),
        }),
      ]
    : [
        diagnosticRow({
          label: safeConstant(englishDiagnosticsUi.adminDiagEnvSessionFlagsLabel),
          value: safePresence(undefined),
          verdict: 'undetermined',
          evidence: EVIDENCE_ABSENT,
          ...rowCopy(
            'adminDiagEnvSessionFlagsLabel',
            runtime.authRuntimeProbe === undefined
              ? 'adminDiagEnvSessionFlagsNoteUnreported'
              : 'adminDiagEnvSessionFlagsNoteReported',
          ),
        }),
      ]

  const findings: DiagnosticFinding[] = []

  if (partitionedWithoutSecure) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('COOKIE_PARTITIONED_WITHOUT_SECURE'),
        ...findingCopy('adminDiagEnvPartitionedTitle', 'adminDiagEnvPartitionedDetail'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForPartitionedWithoutSecure(),
      }),
    )
  }

  if (runtime.e2eTesting === true) {
    findings.push(
      diagnosticFinding({
        code: safeConstant('E2E_TEST_MODE_ENABLED'),
        ...findingCopy('adminDiagEnvE2eTitle', 'adminDiagEnvE2eDetail'),
        verdict: 'broken',
        evidence: EVIDENCE_DIRECT,
        remedy: remedyForE2eTestMode(),
      }),
    )
  }

  if (jwtSecret === false) {
    const remedy = remedyForLiveReason('authorization-adapter-unavailable', topology)
    findings.push(
      diagnosticFinding({
        code: safeConstant('SESSION_SIGNING_KEY_ABSENT'),
        ...findingCopy('adminDiagEnvJwtTitle', 'adminDiagEnvJwtDetail'),
        verdict: 'broken',
        evidence: presenceProxy('AUTH_JWT_SECRET'),
        ...(remedy === undefined ? {} : { remedy }),
      }),
    )
  }

  return {
    ...blockCopy('adminDiagEnvSessionHeading', 'adminDiagEnvSessionDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* Block 4: which build is live                                               */
/* -------------------------------------------------------------------------- */

/**
 * Mirrors `UNSTAMPED_DEPLOYMENT_SENTINEL` in the server's `DeploymentIdentity`
 * and the `revision='unstamped'` default in all three Dockerfiles. Declared here
 * rather than imported because this package does not depend on the server one;
 * if the two ever drift, the state below falls back to "no identity", which is
 * the conservative direction — never a false "published".
 */
const UNSTAMPED_SENTINEL = 'unstamped'

export const IDENTITY_STATES = ['published', 'unstamped-marker', 'no-identity', 'malformed-marker'] as const

export type IdentityState = (typeof IDENTITY_STATES)[number]

const IDENTITY_VALUE_KEY = {
  published: 'adminDiagEnvIdentityPublished',
  'unstamped-marker': 'adminDiagEnvIdentityUnstamped',
  'no-identity': 'adminDiagEnvIdentityNone',
  'malformed-marker': 'adminDiagEnvIdentityMalformed',
} as const satisfies Record<IdentityState, DiagnosticUiKey>

const IDENTITY_VALUE: Record<IdentityState, SafeValue> = {
  published: safeConstant(englishDiagnosticsUi[IDENTITY_VALUE_KEY.published]),
  'unstamped-marker': safeConstant(englishDiagnosticsUi[IDENTITY_VALUE_KEY['unstamped-marker']]),
  'no-identity': safeConstant(englishDiagnosticsUi[IDENTITY_VALUE_KEY['no-identity']]),
  'malformed-marker': safeConstant(englishDiagnosticsUi[IDENTITY_VALUE_KEY['malformed-marker']]),
}

/**
 * Which of four states the deployment marker is in.
 *
 * `describeDeployment` is reused for the sentinel and redaction handling, and
 * its `unstamped` boolean is then split further: a revision that survives it but
 * does not match the 40-lowercase-hex shape `app/Dockerfile` itself validates is
 * a MALFORMED marker, not a published identity. That check uses the same
 * `DEPLOY_REVISION` pattern the copyable report admits the literal revision
 * with, so the two cannot disagree about what counts as published.
 */
const REVISION_LABEL = safeConstant(englishDiagnosticsUi.adminDiagEnvRevisionLabel)

const REVISION_UNSTAMPED = safeConstant(englishDiagnosticsUi.adminDiagEnvRevisionUnstamped)

const REVISION_NONE = safeConstant(englishDiagnosticsUi.adminDiagEnvRevisionNone)

/** Only the two sentinel states have words to translate; a published revision is a hash. */
const REVISION_VALUE_KEY: Partial<Record<IdentityState, DiagnosticUiKey>> = {
  'unstamped-marker': 'adminDiagEnvRevisionUnstamped',
  'no-identity': 'adminDiagEnvRevisionNone',
}

/**
 * *** EXHAUSTIVE `Record` ON PURPOSE. *** What the revision row prints in each
 * marker state.
 *
 * `published` and `malformed-marker` go through the SAME call, and that is the
 * point of the shape rule rather than a missed branch: a marker that matches
 * `DEPLOY_REVISION` prints its revision, and one that does not becomes the
 * withheld constant. The state is derived from that same pattern, so the two
 * cannot disagree about which marker is publishable.
 *
 * The other two states never reach the pattern at all, because their revision is
 * a SENTINEL rather than a malformed value — running `unstamped` or the blank
 * marker's em dash through the shape check would report "withheld (unrecognised
 * format)" over a build that stated its own unstamped-ness perfectly clearly.
 */
const REVISION_VALUE: Record<IdentityState, (identity: DeploymentIdentityView) => SafeValue> = {
  published: (identity) => safeToken(identity.revision, DEPLOY_REVISION),
  'malformed-marker': (identity) => safeToken(identity.revision, DEPLOY_REVISION),
  'unstamped-marker': () => REVISION_UNSTAMPED,
  'no-identity': () => REVISION_NONE,
}

export function describeIdentityState(marker: unknown): IdentityState {
  const view = describeDeployment(marker)
  if (view.unstamped) {
    return view.revision === UNSTAMPED_SENTINEL ? 'unstamped-marker' : 'no-identity'
  }

  return DEPLOY_REVISION.test(view.revision) ? 'published' : 'malformed-marker'
}

/**
 * *** THE DEFECT THIS BLOCK MUST NOT MISREPRESENT ***
 *
 * "Unstamped" currently wears one label over two different causes:
 *
 *   (a) no revision was passed at build time, so the Dockerfiles baked the
 *       `unstamped` sentinel; and
 *   (b) a revision WAS passed, but `SRN_DEPLOY_VERSION` was empty — the build
 *       derives `src-<first 12 of revision>` into the marker while the runtime
 *       read an absent variable as null, the two disagreed on
 *       `marker.version !== version`, and the whole identity was discarded as
 *       `{ null, null }`.
 *
 * Cause (b) is why this app's own advice has been able to reproduce the symptom:
 * rebuilding with `--build-arg SRN_DEPLOY_REVISION=$(git rev-parse HEAD)` and
 * nothing else is exactly the single-argument invocation that lands there.
 *
 * This panel CANNOT tell the two apart. What it reads is the VERIFIED identity,
 * which is `{ null, null }` in both cases, and the presence of
 * `SRN_DEPLOY_REVISION` in the runtime environment does not settle it either —
 * setting that variable on a running container never stamps an image, so a
 * present variable is consistent both with an unstamped image and with a stamped
 * one whose version comparison was rejected. So the finding names both causes,
 * reports which runtime variables were present as the only evidence it has, and
 * claims neither. The cause is a `correlated` proxy and the claim caps to
 * `undetermined` accordingly; the ROW above it keeps its `degraded` verdict on
 * direct evidence, because "no identity is published" is a fact this panel did
 * observe.
 */
function buildIdentityBlock(topology: DeploymentTopology | undefined, marker: unknown): DiagnosticBlock {
  const identity = marker === undefined ? undefined : describeDeployment(marker)
  const state = identity === undefined ? undefined : describeIdentityState(marker)
  const revisionVariable = presenceOf(topology, 'SRN_DEPLOY_REVISION')
  const versionVariable = presenceOf(topology, 'SRN_DEPLOY_VERSION')
  const revisionKey = state === undefined || identity === undefined ? undefined : REVISION_VALUE_KEY[state]

  const rows: DiagnosticRow[] = [
    diagnosticRow({
      label: safeConstant(englishDiagnosticsUi.adminDiagEnvIdentityHeading),
      value: state === undefined ? safePresence(undefined) : IDENTITY_VALUE[state],
      ...absentOr(state, state === 'published' ? 'healthy' : 'degraded'),
      ...rowCopy(
        'adminDiagEnvIdentityHeading',
        'adminDiagEnvIdentityNote',
        state === undefined ? {} : { value: { key: IDENTITY_VALUE_KEY[state] } },
      ),
    }),
    diagnosticRow({
      label: REVISION_LABEL,
      value: state === undefined || identity === undefined ? safePresence(undefined) : REVISION_VALUE[state](identity),
      ...absentOr(state, 'informational'),
      ...rowCopy(
        'adminDiagEnvRevisionLabel',
        'adminDiagEnvRevisionNote',
        revisionKey === undefined ? {} : { value: { key: revisionKey } },
      ),
    }),
  ]

  const findings: DiagnosticFinding[] = []

  if (state !== undefined && state !== 'published') {
    const detailParts: DiagnosticUiMessage[] = [
      { key: 'adminDiagEnvUnstampedCauses' },
      {
        key:
          revisionVariable === true
            ? 'adminDiagEnvUnstampedRevisionSet'
            : revisionVariable === false
              ? 'adminDiagEnvUnstampedRevisionUnset'
              : 'adminDiagEnvUnstampedRevisionUnreported',
      },
      ...(versionVariable === false ? [{ key: 'adminDiagEnvUnstampedVersionUnset' } as const] : []),
      { key: 'adminDiagEnvUnstampedRebuild' },
    ]

    findings.push(
      diagnosticFinding({
        code: safeConstant('DEPLOYMENT_UNSTAMPED'),
        title: en('adminDiagEnvUnstampedTitle'),
        detail: detailParts.map((part) => en(part.key)).join(' '),
        ui: { title: 'adminDiagEnvUnstampedTitle', detailParts },
        verdict: 'degraded',
        evidence: evidenceProxy({
          observed: { key: 'adminDiagEnvUnstampedObserved' },
          cannotConfirm: { key: 'adminDiagEnvUnstampedClaim' },
          necessaryCondition: false,
        }),
        remedy: remedyForUnstampedDeployment(),
      }),
    )
  }

  return {
    ...blockCopy('adminDiagEnvIdentityHeading', 'adminDiagEnvIdentityDescription'),
    rows,
    findings,
  }
}

/* -------------------------------------------------------------------------- */
/* Blocks 5+: configuration presence, from the existing classifier            */
/* -------------------------------------------------------------------------- */

/**
 * The block heading for each group `buildEnvironmentPresence` can produce.
 *
 * A lookup rather than a derivation, because a `SafeValue` heading must be a
 * literal of THIS build and `EnvironmentGroup.title` is a plain `string` — true
 * of every title's value over there, and not of its type, which is exactly the
 * distinction `safeConstant` enforces. The group's own title and description are
 * still printed verbatim in the block description, so a group added over there
 * loses nothing but its heading.
 *
 * `Deployment identity` is renamed here: the block above already owns that
 * heading, and two blocks with one heading is how a report line stops naming
 * which block it came from.
 *
 * There is deliberately no `Reported by a newer server` entry any more. That
 * group's rows were the ones whose keys came off the wire, and it is now a count
 * in a block of this file's own making, below.
 */
const GROUP_HEADING: Readonly<Partial<Record<string, SafeValue>>> = {
  'Realtime transport': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupRealtime),
  'Shared state': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupSharedState),
  'Durable backend': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupDurable),
  'Files lane': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupFiles),
  'Event fan-out': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupFanOut),
  'Deployment identity': safeConstant(englishDiagnosticsUi.adminDiagEnvGroupIdentity),
}

/**
 * The screen copy for each group's heading and its "title — description" line.
 * The report keeps the group's own English, printed verbatim as before; a group
 * added over there without an entry here keeps its English on screen too.
 */
const GROUP_UI: Readonly<Partial<Record<string, { heading: DiagnosticUiKey; description: DiagnosticUiKey }>>> = {
  'Realtime transport': {
    heading: 'adminDiagEnvGroupRealtime',
    description: 'adminDiagEnvGroupRealtimeDescription',
  },
  'Shared state': { heading: 'adminDiagEnvGroupSharedState', description: 'adminDiagEnvGroupSharedStateDescription' },
  'Durable backend': { heading: 'adminDiagEnvGroupDurable', description: 'adminDiagEnvGroupDurableDescription' },
  'Files lane': { heading: 'adminDiagEnvGroupFiles', description: 'adminDiagEnvGroupFilesDescription' },
  'Event fan-out': { heading: 'adminDiagEnvGroupFanOut', description: 'adminDiagEnvGroupFanOutDescription' },
  'Deployment identity': {
    heading: 'adminDiagEnvGroupIdentity',
    description: 'adminDiagEnvGroupIdentityDescription',
  },
}

const GROUP_HEADING_FALLBACK = safeConstant('Other configuration')

/**
 * A configuration row's note and value parts. The classifier's own note wins
 * when it wrote one, through its catalog key; otherwise the relevance's default.
 */
function configCopy(row: EnvironmentRow, fallback: DiagnosticUiKey) {
  const note = row.noteKey ?? fallback
  return {
    note: row.note || en(fallback),
    ui: {
      note,
      valueParts: [safePresence(row.present), { key: RELEVANCE_SUFFIX_KEY[row.relevance] }],
    },
  }
}

/**
 * One row from `buildEnvironmentPresence`, as a contract row.
 *
 * Nothing is re-judged here. The key, the presence boolean, the relevance and
 * the note all come from that module; this function's whole job is to turn a
 * relevance into a verdict and an evidence kind, which is the part the section
 * contract adds and the part `EnvironmentRow.tone` cannot express — a tone
 * cannot say that a positive reading rests on a necessary condition and is
 * therefore not a claim that the thing works.
 *
 * `row.key` is a `KnownEnvKey`, so the label is a literal of this build and
 * `safeEnvName` is a floor under it rather than the admission. It was the
 * admission, and that was the hole: shape is not membership, so a key off the
 * wire in upper snake case was printed as a row label while differently-shaped
 * ones were refused.
 */
function configRow(row: EnvironmentRow, witness: WitnessOf): DiagnosticRow {
  const label = safeEnvName(row.key)
  const value = safeTokens(safePresence(row.present), RELEVANCE_SUFFIX[row.relevance])

  if (row.relevance === 'required') {
    const confirming = PRESENCE_WITNESS[row.key]

    return diagnosticRow({
      label,
      value,
      verdict: row.present ? 'healthy' : 'broken',
      evidence: presenceProxy(row.key, confirming === undefined ? undefined : witness(confirming)),
      ...configCopy(row, 'adminDiagEnvConfigRequiredNote'),
    })
  }

  if (row.relevance === 'inert') {
    /**
     * SET AND INERT IS UNTIDY, NOT IMPAIRED.
     *
     * This arm answered `degraded` for a variable that is set and never read,
     * which dragged this whole section's worst verdict — and the Overview router
     * with it — over two variables that impair nothing. `REDIS_HOST` and
     * `REDIS_PORT` set on a topology that binds Redis from `REDIS_URL` is the
     * live reading that made the point: the deployment is correct, the rows say
     * so in words, and the chip said Degraded.
     *
     * What makes the downgrade safe rather than quieter is that the impairing
     * case has its OWN row and its own finding, and they are not this one. A
     * variable whose being unread MATTERS is a variable the topology needs and
     * does not have — the operator set `REDIS_HOST` where this topology reads
     * `REDIS_URL` — and that is the `required`-and-absent arm above, which
     * answers `broken` and raises `REQUIRED_CONFIG_ABSENT`. Both are computed
     * from the same presence rows in the same pass, so the pair arrives together
     * and the severity comes from the half that has a consequence.
     */
    return diagnosticRow({
      label,
      value,
      verdict: 'informational',
      evidence: EVIDENCE_DIRECT,
      ...configCopy(row, 'adminDiagEnvConfigInertNote'),
    })
  }

  if (row.relevance === 'optional') {
    return diagnosticRow({
      label,
      value,
      verdict: 'informational',
      evidence: EVIDENCE_DIRECT,
      ...configCopy(row, 'adminDiagEnvConfigOptionalNote'),
    })
  }

  return diagnosticRow({
    label,
    value,
    verdict: 'informational',
    evidence: EVIDENCE_DIRECT,
    ...configCopy(row, 'adminDiagEnvConfigUnknownNote'),
  })
}

function configBlocks(groups: readonly EnvironmentGroup[], witness: WitnessOf): DiagnosticBlock[] {
  return groups.map((group) => ({
    heading: GROUP_HEADING[group.title] ?? GROUP_HEADING_FALLBACK,
    description: `${group.title} — ${group.description}`,
    ...(GROUP_UI[group.title] === undefined ? {} : { ui: GROUP_UI[group.title] }),
    rows: group.rows.map((row) => configRow(row, witness)),
    findings: [],
  }))
}

/**
 * The variables this server reports that this build has no guidance for, as a
 * COUNT.
 *
 * A row rather than nothing, and a count rather than names: the fact an operator
 * needs is that the gap is on the client, which is what a number against "this
 * build does not recognise" says. The names are the half that cannot be printed
 * — a presence key is chosen by the server — and are also the half that tells a
 * reader least, since they are strings this build has never heard of either.
 *
 * Present at zero as well, like the unrecognised-services row in the Database
 * section: "none the rows above could not name" is a reading, and an absent row
 * cannot be told apart from a build that never counted.
 */
function unrecognisedBlock(unrecognised: number): DiagnosticBlock {
  return {
    ...blockCopy('adminDiagEnvUnrecognisedHeading', 'adminDiagEnvUnrecognisedDescription'),
    rows: [
      diagnosticRow({
        label: safeConstant(englishDiagnosticsUi.adminDiagEnvUnrecognisedLabel),
        value: safeCount(unrecognised),
        verdict: 'informational',
        evidence: EVIDENCE_DIRECT,
        ...rowCopy('adminDiagEnvUnrecognisedLabel', 'adminDiagEnvUnrecognisedNote'),
      }),
    ],
    findings: [],
  }
}

/* -------------------------------------------------------------------------- */
/* The section                                                                */
/* -------------------------------------------------------------------------- */

const REPORT_NO_VALUES = reportLine(
  safeConstant('Configured values'),
  safeConstant('never collected; this section carries names, booleans and closed codes only'),
)

const REPORT_SECRET_LENGTHS = reportLine(
  safeConstant('Secret lengths'),
  safeConstant('never reported; a secret appears as a threshold state only'),
)

const REPORT_REVISION = reportLine(
  safeConstant('Build version'),
  safeConstant(
    'reported under the Deployment heading of this report, admitted by shape; the revision is a row in this section, admitted by the same rule',
  ),
)

/**
 * Build the Environment & setup section.
 *
 * Pure and synchronous. Every input is optional, and every absent input produces
 * rows reading "not reported" on absent evidence rather than a negative verdict,
 * which is the contract's third rule holding by construction rather than by
 * remembering to write it.
 */
export function buildEnvironmentSection(input: EnvironmentSectionInput = {}): SectionModel {
  const runtime = input.runtime ?? {}
  const witness = witnessFrom(input.witnesses)
  const checks = buildChecksBlock('environment', input.checks)

  const presence: EnvironmentPresence = buildEnvironmentPresence(input.topology)
  const configured = configBlocks(presence.groups, witness)

  const blocks: DiagnosticBlock[] = [
    buildShapeBlock(input.topology, runtime),
    buildTransportBlock(input.topology, input.fallback, witness),
    buildSessionBlock(input.topology, runtime, input.servedOverHttps),
    buildIdentityBlock(input.topology, input.deploymentMarker),
  ]

  // Branched on whether a presence block was REPORTED, not on whether any of it
  // could be named: a server that reports only variables this build has no name
  // for has reported something, and saying "nothing was reported" there would be
  // the one claim this section must never make.
  if (!presence.reported) {
    blocks.push({
      heading: safeConstant(englishDiagnosticsUi.adminDiagEnvPresenceHeading),
      description: en('adminDiagEnvPresenceDescription'),
      ui: {
        heading: 'adminDiagEnvPresenceHeading',
        description: 'adminDiagEnvPresenceDescription',
        emptyNote: 'adminDiagEnvPresenceEmpty',
      },
      rows: [],
      findings: [],
      emptyNote: en('adminDiagEnvPresenceEmpty'),
    })
  } else {
    blocks.push(...configured, unrecognisedBlock(presence.unrecognised))

    const absentRequired = presence.groups.flatMap((group) =>
      group.rows.filter((row) => row.relevance === 'required' && !row.present).map((row) => row.key),
    )
    const inertAndSet = presence.groups.flatMap((group) =>
      group.rows.filter((row) => row.relevance === 'inert' && row.present).map((row) => row.key),
    )

    const verdictFindings: DiagnosticFinding[] = []

    if (absentRequired.length > 0) {
      verdictFindings.push(
        diagnosticFinding({
          code: safeConstant('REQUIRED_CONFIG_ABSENT'),
          ...findingCopy('adminDiagEnvAbsentTitle', 'adminDiagEnvAbsentDetail'),
          verdict: 'broken',
          evidence: evidenceProxy({
            observed: { key: 'adminDiagEnvAbsentObserved' },
            cannotConfirm: { key: 'adminDiagEnvAbsentClaim' },
            necessaryCondition: true,
          }),
          remedy: remedyForAbsentRequiredConfig(absentRequired),
        }),
      )
    }

    if (inertAndSet.length > 0) {
      verdictFindings.push(
        diagnosticFinding({
          code: safeConstant('CONFIG_SET_BUT_NEVER_READ'),
          ...findingCopy('adminDiagEnvInertTitle', 'adminDiagEnvInertDetail'),
          /**
           * `informational`, not `degraded`. Set-and-unread configuration impairs
           * nothing by itself, and rating it a degradation took this section's
           * worst verdict — and the Overview router — to Degraded over two inert
           * Redis variables on a correctly configured deployment. The impairing
           * case keeps its own `broken` finding directly above, derived from the
           * same rows in the same pass, so nothing that has a consequence is
           * downgraded with it.
           */
          verdict: 'informational',
          evidence: EVIDENCE_DIRECT,
          remedy: remedyForInertConfig(inertAndSet),
        }),
      )
    }

    if (verdictFindings.length > 0) {
      blocks.push({
        ...blockCopy('adminDiagEnvVerdictHeading', 'adminDiagEnvVerdictDescription'),
        rows: [],
        findings: verdictFindings,
      })
    }
  }

  // Placed first and OUTSIDE the branch above: a check belonging to this section
  // must survive a server that reported no configuration presence at all, which
  // is exactly the deployment most likely to need one.
  if (checks !== undefined) {
    blocks.unshift(checks)
  }

  return buildSectionModel({
    id: 'environment',
    blocks,
    extraReportLines: [REPORT_NO_VALUES, REPORT_SECRET_LENGTHS, REPORT_REVISION],
  })
}
