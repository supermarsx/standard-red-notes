import { englishDiagnosticText } from '@/Internationalization/Resources/en/adminDiagnosticsUi'
import type { DeploymentTopology } from './diagnosticRemedies'
import type { DiagnosticUiKey } from './diagnosticsUiCopy'
import type { Tone } from './syncDiagnostics'

/**
 * Standard Red Notes: the configuration-presence view.
 *
 * The single most expensive failure this panel exists to prevent is a variable
 * that is SET AND NEVER READ. It looks correct in every compose file, in every
 * `printenv`, and in the operator's memory of having configured it — and it is
 * inert, because some other switch decides whether its branch runs at all. That
 * is precisely how `SYNCING_SERVER_GRPC_URL` sat configured on a deployment whose
 * realtime lane was off for days.
 *
 * So this view does not merely list which variables are set. It marks the ones
 * that are set and will not be read in the OBSERVED topology, and it marks the
 * ones that are unset but would be required if a switch were flipped. Both
 * judgements are made only when the topology was actually reported; without it
 * every row degrades to bare presence, with no claim about whether it matters.
 *
 * SECURITY: `present` is a boolean off the wire. No value is ever received here,
 * so none can be rendered. Variable NAMES are public — they are in the compose
 * files and the documentation — and the report is designed to be pasted into an
 * issue, so nothing beyond a name may enter a row.
 *
 * *** AND THE KEY IS NOT A NAME THIS BUILD CHOSE. ***
 *
 * `presence` is an object off the wire, so its KEYS are server-controlled text
 * exactly as much as any value would be. This module used to put a key it had
 * never heard of straight into a row — through `sanitizeServerCopy`, a denylist
 * that says in its own comment that it cannot catch an unstructured secret — and
 * both consumers printed the result: the copyable report's `## Configuration
 * presence`, and the Environment section's rows. A probe over the payload the
 * live stack actually returns settled what that bought: an address-SHAPED key was
 * withheld, and two opaque keys — nothing for a pattern to match — printed
 * verbatim, one of them in a row an operator reads and in a document whose single
 * purpose is to be pasted into an issue. Shape-admission is no answer either: a
 * key in upper snake case LOOKS like a variable name and is still whatever the
 * server put there.
 *
 * So the rule here is the rule the rest of this pane arrived at: NAME ONLY WHAT
 * THIS BUILD'S OWN CLOSED SET CONTAINS, AND COUNT THE REST. `EnvironmentRow.key`
 * is typed `KnownEnvKey` — the union of the literals in `GROUPS` — so a wire key
 * in that field does not compile, and `isKnownEnvKey` runs the same check at
 * runtime because a type is erased and one cast would otherwise reopen this
 * silently. What the operator loses is a string they have never seen; what they
 * keep is `unrecognised`, which says how many and therefore which side the gap is
 * on. Nothing is dropped quietly, which is the failure mode this view exists to
 * end.
 */

export type EnvironmentRelevance =
  | 'required' /** Read in this topology, and the lane needs it. */
  | 'optional' /** Read in this topology; absence is a supported configuration. */
  | 'inert' /** Present or not, this topology never reads it. */
  | 'unknown' /** Topology not reported; no claim is made. */

export const ENVIRONMENT_RELEVANCE_KEYS = {
  required: 'adminDiagEnvRelevanceRequired',
  optional: 'adminDiagEnvRelevanceOptional',
  inert: 'adminDiagEnvRelevanceInert',
  unknown: 'adminDiagEnvRelevanceUnknown',
} as const satisfies Record<EnvironmentRelevance, DiagnosticUiKey>

export type EnvironmentRow = {
  /**
   * A variable name THIS BUILD declares, never one off the wire.
   *
   * Typed as the closed union rather than `string` so that the leak this view
   * had is a compile error at the call site instead of something a redactor is
   * asked to catch: `key: someServerKey` does not compile. A key the server
   * reports and this build has no name for is counted in
   * `EnvironmentPresence.unrecognised` and never becomes a row.
   */
  key: KnownEnvKey
  present: boolean
  relevance: EnvironmentRelevance
  tone: Tone
  /** Why this row is interesting, or empty when it is simply ordinary. */
  note: string
  /** The catalog entry `note` was read from, so a screen can show it in its own language. */
  noteKey?: DiagnosticUiKey
}

export type EnvironmentGroup = {
  title: string
  description: string
  headingKey: DiagnosticUiKey
  descriptionKey: DiagnosticUiKey
  rows: EnvironmentRow[]
}

/**
 * Everything this view can say about a presence block: the variables it can
 * NAME, grouped, and how many it cannot.
 *
 * One object rather than a bare array of groups so that a consumer cannot take
 * the rows and silently leave the count behind — adding it to the return type
 * fails every existing call site to compile until it has been read, which is the
 * only way this file can make a consumer report a fact it has no row for.
 */
export type EnvironmentPresence = {
  groups: EnvironmentGroup[]
  /**
   * Variables the server reported that this build has no name for. COUNTED and
   * never named: a presence key is server-chosen text. The count is the useful
   * half anyway — it says the gap is on the client, where an echoed name says
   * nothing a reader can act on.
   */
  unrecognised: number
  /**
   * Whether the server reported a presence block at all. Distinct from an empty
   * one: "nothing was reported" and "nothing unrecognised was reported" are
   * different readings, and this view must never let a consumer confuse them.
   */
  reported: boolean
}

const GROUPS = [
  {
    title: 'Realtime transport',
    headingKey: 'adminDiagEnvGroupRealtime',
    descriptionKey: 'adminDiagEnvGroupRealtimeDescription',
    description: 'What the socket handshake itself needs before a client can be let on.',
    keys: [
      'WEB_SOCKET_CONNECTION_TOKEN_SECRET',
      'WEBSOCKET_SYNC_ALLOWED_ORIGINS',
      'PUBLIC_URL',
      'WEBSOCKET_GATEWAY_INTERNAL_SECRET',
    ],
  },
  {
    title: 'Shared state',
    headingKey: 'adminDiagEnvGroupSharedState',
    descriptionKey: 'adminDiagEnvGroupSharedStateDescription',
    description: 'Ticket, command-lease and socket-budget state. Realtime sync cannot run on an in-process cache.',
    keys: ['REDIS_URL', 'REDIS_HOST', 'REDIS_PORT'],
  },
  {
    title: 'Durable backend',
    headingKey: 'adminDiagEnvGroupDurable',
    descriptionKey: 'adminDiagEnvGroupDurableDescription',
    description: 'How the gateway reaches the syncing server, and how that hop is authenticated.',
    keys: [
      'SYNCING_SERVER_GRPC_URL',
      'AUTH_SERVER_GRPC_URL',
      'SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET',
      'SYNCING_SERVER_JS_URL',
    ],
  },
  {
    title: 'Files lane',
    headingKey: 'adminDiagEnvGroupFiles',
    descriptionKey: 'adminDiagEnvGroupFilesDescription',
    description: 'What FILES_V1 needs in order to be advertised at all.',
    keys: [
      'WEBSOCKET_SYNC_FILES_URL',
      'FILES_SERVER_PROBE_URL',
      'FILES_SERVER_URL',
      'VALET_TOKEN_SECRET',
      'AUTH_JWT_SECRET',
    ],
  },
  {
    title: 'Event fan-out',
    headingKey: 'adminDiagEnvGroupFanOut',
    descriptionKey: 'adminDiagEnvGroupFanOutDescription',
    description:
      'Optional. Absent on single-node deployments, which fan events out in-process instead. Two queue names rather than one: the PREFIXED one is what gives the gateway a queue of its own.',
    keys: ['SQS_QUEUE_URL', 'API_GATEWAY_SQS_QUEUE_URL', 'SNS_TOPIC_ARN'],
  },
  {
    title: 'Deployment identity',
    headingKey: 'adminDiagEnvGroupIdentity',
    descriptionKey: 'adminDiagEnvGroupIdentityDescription',
    description: 'Answers "which build is live". Baked at image build time; see the Deployment section.',
    keys: ['SRN_DEPLOY_REVISION', 'SRN_DEPLOY_VERSION'],
  },
] as const satisfies readonly (Omit<EnvironmentGroup, 'rows'> & { keys: readonly string[] })[]

/**
 * Every variable name this build declares, as a closed union of literals.
 *
 * Derived from `GROUPS` rather than written out beside it: a second list would
 * be a second thing to keep in step, and the whole value of this union is that
 * it cannot disagree with the rows.
 */
export type KnownEnvKey = (typeof GROUPS)[number]['keys'][number]

/**
 * Every declared name, flat. Exported so a test can hold the two rules that
 * govern a label together: a key this build declares must also satisfy the name
 * shape `safeEnvName` floors labels against, or a real variable would render as
 * though it were a withheld secret.
 */
export const DECLARED_ENV_KEYS: readonly KnownEnvKey[] = GROUPS.flatMap((group) => group.keys)

const KNOWN_ENV_KEYS: ReadonlySet<string> = new Set<string>(DECLARED_ENV_KEYS)

/**
 * The runtime half of the member check.
 *
 * The TYPE is the guarantee — a server-supplied key cannot be assigned to
 * `EnvironmentRow.key` at all — and this is the same check at runtime, because a
 * type is erased: one cast at a future call site would otherwise reopen the hole
 * with nothing to see in the diff. An ALLOW-list, not a scrub: a key is either a
 * literal this build compiled in or it is counted.
 */
export function isKnownEnvKey(key: string): key is KnownEnvKey {
  return KNOWN_ENV_KEYS.has(key)
}

/**
 * Typed as a set of MEMBERS rather than of strings so a typo here is a compile
 * error. It used to be `Set<string>`, where a misspelled entry silently promoted
 * a variable from optional to required — a row reading `bad` on a deployment
 * that is configured correctly.
 */
const OPTIONAL_KEYS: ReadonlySet<KnownEnvKey> = new Set<KnownEnvKey>([
  'WEBSOCKET_SYNC_ALLOWED_ORIGINS',
  'PUBLIC_URL',
  'WEBSOCKET_GATEWAY_INTERNAL_SECRET',
  'REDIS_PORT',
  'SQS_QUEUE_URL',
  'API_GATEWAY_SQS_QUEUE_URL',
  'SNS_TOPIC_ARN',
  'SRN_DEPLOY_REVISION',
  'SRN_DEPLOY_VERSION',
  'SYNCING_SERVER_JS_URL',
  'FILES_SERVER_PROBE_URL',
  'FILES_SERVER_URL',
])

/**
 * The judgement calls. Each one is a statement about which branch of the gateway
 * bootstrap reads a variable, and each is drawn from the topology the server
 * reported rather than assumed.
 */
function noteIf(condition: boolean, noteKey: DiagnosticUiKey): { noteKey?: DiagnosticUiKey } {
  return condition ? { noteKey } : {}
}

function classify(
  key: KnownEnvKey,
  present: boolean,
  topology: DeploymentTopology,
): { relevance: EnvironmentRelevance; noteKey?: DiagnosticUiKey } {
  const grpcBranchRuns = topology.serviceProxySetting === 'grpc' && topology.grpcProxyBindableInThisMode !== false
  const homeServer = topology.mode === 'home-server'

  if (key === 'SYNCING_SERVER_GRPC_URL' || key === 'AUTH_SERVER_GRPC_URL') {
    if (!grpcBranchRuns) {
      return {
        relevance: 'inert',
        noteKey: homeServer
          ? 'adminDiagEnvKeyGrpcUrlHomeServer'
          : present
            ? 'adminDiagEnvKeyGrpcUrlSetUnread'
            : 'adminDiagEnvKeyGrpcUrlUnread',
      }
    }

    return {
      relevance: 'required',
      ...noteIf(!present, 'adminDiagEnvKeyGrpcUrlRequired'),
    }
  }

  if (key === 'SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET') {
    if (!grpcBranchRuns) {
      return { relevance: 'inert', noteKey: 'adminDiagEnvKeySecretUnused' }
    }

    return {
      relevance: 'required',
      noteKey: 'adminDiagEnvKeySecretRequired',
    }
  }

  if (key === 'REDIS_URL') {
    if (homeServer) {
      return {
        relevance: 'inert',
        noteKey: 'adminDiagEnvKeyRedisUrlHomeServer',
      }
    }
    if (topology.cacheSetting === 'memory') {
      return {
        relevance: 'inert',
        noteKey: present ? 'adminDiagEnvKeyRedisUrlMemorySet' : 'adminDiagEnvKeyRedisUrlMemory',
      }
    }

    return { relevance: 'required', ...noteIf(!present, 'adminDiagEnvKeyRedisUrlRequired') }
  }

  if (key === 'REDIS_HOST') {
    if (homeServer) {
      // *** NOT REQUIRED, AND IT USED TO SAY IT WAS. *** A single container keeps
      // realtime state in the one process that holds the sockets, so the lane
      // comes up with no Redis at all — measured: a stock single container with
      // this unset negotiates every operation. Marking it `required` raised
      // REQUIRED_CONFIG_ABSENT, a red "not working", on every healthy one.
      return {
        relevance: 'optional',
        noteKey: present ? 'adminDiagEnvKeyRedisHostHomeSet' : 'adminDiagEnvKeyRedisHostHome',
      }
    }

    return {
      relevance: 'inert',
      noteKey: present ? 'adminDiagEnvKeyRedisHostSet' : 'adminDiagEnvKeyRedisHost',
    }
  }

  if (key === 'REDIS_PORT' && !homeServer) {
    return {
      relevance: 'inert',
      noteKey: 'adminDiagEnvKeyRedisPort',
    }
  }

  /**
   * *** THE PREFIXED QUEUE NAME IS OPTIONAL IN EVERY TOPOLOGY, AND IS NEVER THE
   * SAME ANSWER AS ITS UNPREFIXED SIBLING. ***
   *
   * `API_GATEWAY_SQS_QUEUE_URL` is a PROJECTION SOURCE rather than a knob the
   * gateway reads under that name: the container writes the gateway's dotenv with
   * `printenv | sed -n 's/^API_GATEWAY_//p'`, so this variable arrives in the
   * process as the bare `SQS_QUEUE_URL` the code actually reads. Its presence is
   * therefore the evidence that the gateway has a queue OF ITS OWN, and its
   * absence beside a set bare name is the evidence that it is reading a queue
   * configured for something else.
   *
   * `required` would be wrong everywhere. Absence is a supported configuration in
   * every topology: a deployment with no queue at all fans events out in-process,
   * and a deployment with a queue but no second consumer has nothing to separate
   * from. `inert` would also be wrong, and more subtly: the projection runs
   * unconditionally, so a value set here IS read — what differs by topology is
   * whether it is worth setting. So the relevance is `optional` and the TOPOLOGY
   * is carried in the note, which is where a judgement that depends on the shape
   * of the deployment belongs.
   */
  if (key === 'API_GATEWAY_SQS_QUEUE_URL') {
    if (homeServer) {
      return {
        relevance: 'optional',
        noteKey: present ? 'adminDiagEnvKeyGatewayQueueHomeSet' : 'adminDiagEnvKeyGatewayQueueHome',
      }
    }

    return {
      relevance: 'optional',
      noteKey: present ? 'adminDiagEnvKeyGatewayQueueSet' : 'adminDiagEnvKeyGatewayQueue',
    }
  }

  // The address the socket's file lane reaches a SEPARATE files service on. On a
  // single container there is no separate one: the lane is composed with the
  // files service in-process and negotiates FILES_V1 with this unset — measured,
  // a file read back over that lane on a stock single container.
  if (key === 'WEBSOCKET_SYNC_FILES_URL' && homeServer) {
    return {
      relevance: 'optional',
      noteKey: present ? 'adminDiagEnvKeyFilesUrlHomeSet' : 'adminDiagEnvKeyFilesUrlHome',
    }
  }

  if (OPTIONAL_KEYS.has(key)) {
    return { relevance: 'optional' }
  }

  return { relevance: 'required' }
}

const TONES: Record<EnvironmentRelevance, (present: boolean) => Tone> = {
  required: (present) => (present ? 'good' : 'bad'),
  optional: () => 'neutral',
  // Inert is a warning when the variable IS set, because that is the state that
  // misleads: the operator believes it is doing something. Unset and inert is
  // simply correct, and is not worth alarming anyone about.
  inert: (present) => (present ? 'warn' : 'neutral'),
  unknown: () => 'neutral',
}

export function buildEnvironmentPresence(topology: DeploymentTopology | undefined): EnvironmentPresence {
  const recorded = topology?.recorded === true
  const presence = topology?.presence ?? {}
  const reportedKeys = Object.keys(presence)

  const groups = GROUPS.map((group) => ({
    title: group.title,
    description: group.description,
    headingKey: group.headingKey,
    descriptionKey: group.descriptionKey,
    rows: group.keys
      // `isKnownEnvKey` cannot fail on a key read out of `GROUPS` — that is the
      // point of it. It is here as the runtime floor under the type, so that a
      // later edit feeding this map anything off the wire drops the row and
      // counts it instead of printing it.
      .filter((key) => isKnownEnvKey(key) && key in presence)
      .map((key) => {
        const present = presence[key] === true
        const { relevance, noteKey } = recorded
          ? classify(key, present, topology as DeploymentTopology)
          : { relevance: 'unknown' as EnvironmentRelevance, noteKey: undefined }

        return {
          key,
          present,
          relevance,
          tone: TONES[relevance](present),
          note: noteKey === undefined ? '' : englishDiagnosticText(noteKey),
          ...(noteKey === undefined ? {} : { noteKey }),
        }
      }),
  })).filter((group) => group.rows.length > 0)

  // A newer server reporting a key this client build has never heard of must not
  // vanish — an unknown-but-reported variable is still evidence, and a silently
  // dropped row is the failure mode this whole panel was built to end. It is
  // reported as a COUNT: the key is server-chosen text, and "two variables this
  // build does not recognise" tells the operator the gap is on the client, which
  // two names they have never seen do not.
  return {
    groups,
    unrecognised: reportedKeys.filter((key) => !isKnownEnvKey(key)).length,
    reported: reportedKeys.length > 0,
  }
}

export const TOPOLOGY_MODE_NOTE_KEYS = {
  'home-server': 'adminDiagEnvModeNoteHomeServer',
  'self-hosted': 'adminDiagEnvModeNoteSelfHosted',
  unset: 'adminDiagEnvModeNoteUnset',
  other: 'adminDiagEnvModeNoteOther',
} as const satisfies Record<NonNullable<DeploymentTopology['mode']>, DiagnosticUiKey>

export type TopologyFact = {
  label: string
  value: string
  note: string
  labelKey?: DiagnosticUiKey
  noteKey?: DiagnosticUiKey
}

/** The topology header: short, plain statements of what kind of deployment this is. */
export function describeTopology(topology: DeploymentTopology | undefined): TopologyFact[] {
  if (topology?.recorded !== true) {
    return [
      {
        label: 'Topology',
        labelKey: 'adminDiagExportTopology',
        value: 'not reported',
        note: 'This server build does not report its topology, so every remedy on this page falls back to generic advice that may not apply here.',
        noteKey: 'adminDiagEnvShapeUnreportedNote',
      },
    ]
  }

  const modeNote: Record<NonNullable<DeploymentTopology['mode']>, string> = {
    'home-server': 'Bundled single-process deployment. The durable backend is called in-process, not over gRPC.',
    'self-hosted':
      'Self-hosted deployment. The gRPC branch is reachable, but only when SERVICE_PROXY_TYPE is exactly "grpc".',
    unset: 'MODE is unset — the ordinary multi-container deployment.',
    other: 'MODE is set to something this build does not recognise. It behaves as if unset.',
  }

  const mode = topology.mode ?? 'unset'
  const knownMode = typeof mode === 'string' && Object.hasOwn(modeNote, mode) ? mode : 'other'
  return [
    {
      label: 'MODE',
      value: topology.mode ?? 'unknown',
      note: modeNote[knownMode],
      noteKey: TOPOLOGY_MODE_NOTE_KEYS[knownMode],
    },
    {
      label: 'SERVICE_PROXY_TYPE',
      value: topology.serviceProxySetting ?? 'unknown',
      note:
        topology.serviceProxySetting === 'grpc'
          ? 'The gRPC construction branch is selected.'
          : 'Not "grpc", so no gRPC client is constructed and every gRPC address variable is inert.',
      noteKey: 'adminDiagEnvProxySettingNote',
    },
    {
      label: 'Service proxy in use',
      labelKey: 'adminDiagEnvProxyBoundLabel',
      value: topology.boundServiceProxy ?? 'unknown',
      note: 'The branch that actually ran when the container was configured, not a re-derivation of the conditions.',
      noteKey: 'adminDiagEnvProxyBoundNote',
    },
    {
      label: 'CACHE_TYPE',
      value: topology.cacheSetting ?? 'unknown',
      note:
        topology.cacheSetting === 'memory'
          ? 'The in-memory cache is selected, so no Redis client is bound in this container.'
          : 'Redis is bindable in this container.',
      noteKey: 'adminDiagEnvCacheNote',
    },
    {
      label: 'Redis bound',
      labelKey: 'adminDiagEnvRedisBoundLabel',
      value: topology.redisBound ? 'yes' : 'no',
      note:
        topology.mode === 'home-server'
          ? 'The gateway container is pinned to an in-memory cache in this mode; the realtime lane takes its shared state from REDIS_HOST separately, so "no" here is expected and is not the gate.'
          : 'Whether a Redis client exists in this container.',
      noteKey: 'adminDiagEnvRedisBoundNote',
    },
    {
      label: 'gRPC syncing proxy bound',
      labelKey: 'adminDiagExportGrpcBound',
      value: topology.grpcSyncingProxyBound ? 'yes' : 'no',
      note:
        topology.grpcProxyBindableInThisMode === false
          ? 'It cannot be bound in this mode at all — no environment variable will change this.'
          : 'Bound only when SERVICE_PROXY_TYPE is exactly "grpc".',
      noteKey:
        topology.grpcProxyBindableInThisMode === false
          ? 'adminDiagExportGrpcUnavailable'
          : 'adminDiagExportGrpcBindingCondition',
    },
  ]
}
