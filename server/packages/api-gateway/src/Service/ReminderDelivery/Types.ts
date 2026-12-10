import { ReminderLocale, reminderHeading } from './ReminderCopy'

/**
 * Standard Red Notes: domain types + pure helpers for server-side reminder
 * DELIVERY.
 *
 * WHY THIS EXISTS: notes/reminders are end-to-end encrypted, so the server
 * cannot read them. To deliver a due reminder over WhatsApp / Telegram / Email
 * the server can only act on reminders the user has EXPLICITLY PUBLISHED into a
 * separate, server-readable store (plaintext by design — that is the cost of
 * letting the server send them on the user's behalf). This mirrors the CalDAV
 * "published calendar" model: opt-in, OFF by default, never exposing any other
 * E2E data.
 */

export type DeliveryChannel = 'whatsapp' | 'telegram' | 'email'

export const DELIVERY_CHANNELS: DeliveryChannel[] = ['whatsapp', 'telegram', 'email']

export function isDeliveryChannel(value: unknown): value is DeliveryChannel {
  return typeof value === 'string' && (DELIVERY_CHANNELS as string[]).includes(value)
}

/**
 * A single reminder a user explicitly published for server-side delivery.
 * PLAINTEXT BY DESIGN: this is the only reminder data the server can read, and
 * it exists only because the user asked the server to deliver it.
 */
export interface PublishedReminder {
  /** Stable per-user identifier (caller-supplied). */
  id: string
  /** The text to deliver. */
  message: string
  /** When the reminder is due, as an ISO-8601 UTC timestamp. */
  dueAtUtc: string
  /** Interface language chosen when this reminder was published. */
  locale?: ReminderLocale
  /** Opaque publication generation; prevents a later explicit re-publish from reusing a cancelled queue id. */
  deliveryRevision?: string
  /**
   * Optional per-reminder channel override. When absent, the user's
   * DeliveryConfig channel is used.
   */
  channel?: DeliveryChannel
  /**
   * Optional per-reminder destination override (phone / chat-id / email). When
   * absent, the user's DeliveryConfig destination is used.
   */
  destination?: string
  /** Whether this reminder has been confirmed as delivered. */
  sent: boolean
  /** ms-epoch of the successful delivery confirmation. */
  sentAt?: number
  /** Last delivery error, if the last attempt failed. */
  error?: string
  /** Number of times this occurrence has been claimed for delivery. */
  attemptCount?: number
  /** ms-epoch when the most recent delivery claim was created. */
  lastAttemptAt?: number
  /** ms-epoch before which this occurrence must not be retried. */
  nextAttemptAt?: number
  /** ms-epoch of creation. */
  createdAt: number
  /** ms-epoch of last change. */
  updatedAt: number
}

export type ReminderPublication = Pick<
  PublishedReminder,
  'id' | 'message' | 'dueAtUtc' | 'locale' | 'channel' | 'destination'
>

/** Per-user delivery configuration. Default = disabled / unset. */
export interface DeliveryConfig {
  channel: DeliveryChannel
  /** Phone number (whatsapp), chat-id (telegram) or email address. */
  destination: string
  enabled: boolean
}

/**
 * Outcome of a single send attempt. Adapters should return `ok: false` with a
 * reason when unconfigured or failing. The service also catches an adapter that
 * violates this contract and throws, then persists the same retry state.
 */
export interface DeliveryResult {
  ok: boolean
  /** Accepted into a durable queue but not yet acknowledged by the provider. */
  pending?: boolean
  /** True when the adapter had no credentials and therefore did nothing. */
  notConfigured?: boolean
  /** Human-readable reason on failure / no-op. */
  reason?: string
}

export interface ReminderDeliveryContext {
  /** Stable, opaque identifier used by durable providers to make retries idempotent. */
  deliveryId: string
  locale?: ReminderLocale
}

export interface ReminderDeliveryCancellationResult {
  ok: boolean
  inFlight?: boolean
  providerAccepted?: boolean
  reason?: string
}

/**
 * One interface, three adapters. Implementations read their own credentials from
 * the environment at construction time and NO-OP gracefully (return
 * `{ ok: false, notConfigured: true }`) when those credentials are absent.
 */
export interface ReminderDeliveryProvider {
  readonly channel: DeliveryChannel
  send(destination: string, message: string, context?: ReminderDeliveryContext): Promise<DeliveryResult>
  /** Optional durable cancellation hook; synchronous providers need none. */
  cancel?(context: ReminderDeliveryContext): Promise<ReminderDeliveryCancellationResult>
}

/**
 * Pure due-selection predicate. A reminder is due when it is unsent and its
 * dueAtUtc is at or before `now`. Unparseable timestamps are treated as NOT due
 * (fail-closed: never deliver something we can't reason about).
 */
export function isDue(reminder: Pick<PublishedReminder, 'sent' | 'dueAtUtc'>, now: Date = new Date()): boolean {
  if (reminder.sent) {
    return false
  }
  const due = Date.parse(reminder.dueAtUtc)
  if (Number.isNaN(due)) {
    return false
  }
  return due <= now.getTime()
}

/**
 * Build the delivered message body. Kept deliberately small and channel-agnostic
 * so every adapter sends the same human-readable text.
 */
export function formatReminderMessage(reminder: Pick<PublishedReminder, 'message' | 'dueAtUtc' | 'locale'>): string {
  const message = (reminder.message ?? '').trim()
  const heading = reminderHeading(Date.parse(reminder.dueAtUtc), reminder.locale)
  return message.length > 0 ? `${heading}: ${message}` : heading
}
