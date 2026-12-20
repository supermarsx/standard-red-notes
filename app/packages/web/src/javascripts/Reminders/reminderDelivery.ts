import { SettingName, isErrorResponse } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { detectInterfaceLanguage } from '@/Internationalization/Locales'

/**
 * Standard Red Notes: client helpers for the OPTIONAL server-side reminder
 * DELIVERY feature (WhatsApp / Telegram / email).
 *
 * ## E2E tradeoff (read this)
 * In-app reminders live in the note's end-to-end-encrypted appData; the server
 * only ever sees ciphertext for those. To DELIVER a reminder over an external
 * channel, the server can only act on a per-user delivery config (channel +
 * destination) and on reminders the user has EXPLICITLY published in PLAINTEXT.
 * This mirrors the CalDAV published-calendar / email-reminders model: opt-in, OFF
 * by default, never exposing any other E2E data.
 *
 * Two gates exist server-side (both must be true before delivery-config or
 * publishing work):
 *  1. Operator: the REMINDER_DELIVERY_ENABLED env master switch (reported by the
 *     `/config` endpoint as `reminderDeliveryEnabled`).
 *  2. Account: the per-user REMINDER_DELIVERY_ENABLED setting (this module reads
 *     and toggles it; reported by `/config` as `allowed`). Default disabled.
 *
 * NOTE: the web app consumes the PUBLISHED `@standardnotes/domain-core`, whose
 * `SettingName.NAMES` does not include this Standard Red Notes setting and whose
 * `SettingName.create` rejects unknown names. The settings service only needs the
 * name's string `value` at the wire boundary, so we cast a `{ value }` object to
 * `SettingName` exactly like the email-reminders helper does. This is the
 * documented cross-dep-tree workaround.
 */

const REMINDER_DELIVERY_ENABLED_NAME = 'REMINDER_DELIVERY_ENABLED'
const reminderDeliveryEnabledSettingName = { value: REMINDER_DELIVERY_ENABLED_NAME } as unknown as SettingName

export type DeliveryChannel = 'whatsapp' | 'telegram' | 'email'

export const DELIVERY_CHANNELS: DeliveryChannel[] = ['whatsapp', 'telegram', 'email']

export type ReminderDeliveryConfig = {
  /** The operator env master switch. */
  reminderDeliveryEnabled: boolean
  /** The per-user opt-in setting. */
  allowed: boolean
  /** enabled && allowed — the feature is fully usable. */
  available: boolean
}

export type DeliveryConfig = {
  channel: DeliveryChannel
  destination: string
  enabled: boolean
}

export type PublishedReminder = {
  id: string
  message: string
  dueAtUtc: string
  /** Opaque server publication generation; never note content. */
  deliveryRevision?: string
  channel?: DeliveryChannel
  destination?: string
  sent: boolean
  sentAt?: number
  error?: string
  createdAt: number
  updatedAt: number
}

const deliveryFailureKeys = {
  'Reminder delivery is not configured for this user.': 'reminderDeliveryNeedsConfiguration',
  'Reminder delivery is disabled for this user.': 'reminderDeliveryAccountDisabled',
  'Reminder delivery requires a channel and destination.': 'reminderDeliveryNeedsConfiguration',
  'A recipient email address (destination) is required.': 'reminderDeliveryDestinationRequired',
  'The recipient email address contains invalid line breaks.': 'reminderDeliveryInvalidEmail',
  'A Telegram chat id (destination) is required.': 'reminderDeliveryDestinationRequired',
  'A WhatsApp destination (phone number) is required.': 'reminderDeliveryDestinationRequired',
  'The reminder is awaiting provider acceptance.': 'reminderDeliveryAwaitingProvider',
  'SMTP did not accept the reminder recipient.': 'reminderDeliveryRecipientRejected',
  'The reminder delivery provider reported a failure.': 'reminderDeliveryAttemptFailed',
  'Reminder delivery failed without an error message.': 'reminderDeliveryAttemptFailed',
  'Reminder delivery failed with an unreadable error.': 'reminderDeliveryAttemptFailed',
  'Telegram delivery timed out.': 'reminderDeliveryProviderTimedOut',
  'WhatsApp (Meta) delivery timed out.': 'reminderDeliveryProviderTimedOut',
  'WhatsApp (Twilio) delivery timed out.': 'reminderDeliveryProviderTimedOut',
} as const

const unavailableProviderReasons = new Set([
  ...DELIVERY_CHANNELS.map((channel) => `No reminder delivery provider is registered for ${channel}.`),
  'No fetch implementation available for Telegram delivery.',
  'No fetch implementation available for WhatsApp delivery.',
  'SMTP is not configured correctly (check host, from, port, and paired credentials).',
  'TELEGRAM_BOT_TOKEN is not set.',
  'WhatsApp is not configured (set WHATSAPP_TOKEN+WHATSAPP_PHONE_ID or TWILIO_*).',
  'Email delivery has no ready relay worker.',
])

/** Localize the persisted errors sent by current and older reminder delivery servers. */
export function reminderDeliveryFailure(error: string) {
  if (Object.hasOwn(deliveryFailureKeys, error)) {
    return { key: deliveryFailureKeys[error as keyof typeof deliveryFailureKeys], values: undefined, detail: undefined }
  }
  if (unavailableProviderReasons.has(error)) {
    return { key: 'reminderDeliveryProviderUnavailable', values: undefined, detail: error } as const
  }
  const providerResponse = /^(?:Telegram|WhatsApp \((?:Meta|Twilio)\)) API returned ([1-5]\d\d)(?:: ([\s\S]+))?$/.exec(
    error,
  )
  if (providerResponse) {
    return {
      key: 'reminderDeliveryProviderHttpError',
      values: { status: Number(providerResponse[1]) },
      detail: providerResponse[2],
    } as const
  }
  return { key: 'reminderDeliveryAttemptFailed', values: undefined, detail: error } as const
}

// ---- pure helpers (unit-tested) ----

/**
 * Light client-side validation of a destination for a channel. Returns an error
 * translation key when invalid, or null when acceptable. The server is authoritative;
 * this only catches obvious mistakes before a round-trip.
 */
export function validateDestination(channel: DeliveryChannel, destination: string) {
  const value = destination.trim()
  if (value.length === 0) {
    return 'reminderDeliveryDestinationRequired'
  }
  switch (channel) {
    case 'whatsapp': {
      // E.164-ish: optional leading +, 7–15 digits.
      if (!/^\+?[0-9]{7,15}$/.test(value)) {
        return 'reminderDeliveryInvalidPhone'
      }
      return null
    }
    case 'telegram': {
      // Telegram chat ids are numeric (may be negative for groups).
      if (!/^-?[0-9]{1,20}$/.test(value)) {
        return 'reminderDeliveryInvalidTelegram'
      }
      return null
    }
    case 'email': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return 'reminderDeliveryInvalidEmail'
      }
      return null
    }
  }
}

export function isDeliveryChannel(value: unknown): value is DeliveryChannel {
  return typeof value === 'string' && (DELIVERY_CHANNELS as string[]).includes(value)
}

// ---- account opt-in setting ----

/** Read whether the user has opted in at the account level. Default false. */
export async function getReminderDeliveryOptIn(application: WebApplication): Promise<boolean> {
  if (!application.hasAccount()) {
    return false
  }
  try {
    const settings = await application.settings.listSettings()
    return settings.getSettingValue<string, string>(reminderDeliveryEnabledSettingName, 'false') === 'true'
  } catch (error) {
    console.error(error)
    return false
  }
}

/** Set the account-level opt-in. Returns true on success. */
export async function setReminderDeliveryOptIn(application: WebApplication, enabled: boolean): Promise<boolean> {
  try {
    if (!enabled) {
      const response = await application.legacyApi.optOutReminderDelivery()
      if (isErrorResponse(response)) {
        return false
      }
      // Server delivery is already revoked even if the synced setting write
      // below fails. Force the next reminder operation to re-read that state.
      deliveryStateCache = null
    }
    await application.settings.updateSetting(reminderDeliveryEnabledSettingName, enabled ? 'true' : 'false', false)
    // The opt-in gates the delivery-config routes server-side; drop the cached
    // gate decision so the next reminder save re-evaluates against the server.
    deliveryStateCache = null
    return true
  } catch (error) {
    console.error(error)
    return false
  }
}

// ---- server config / delivery config ----

/** Whether the feature is enabled on this server and allowed for this user. */
export async function getReminderDeliveryConfig(application: WebApplication): Promise<ReminderDeliveryConfig> {
  const disabled: ReminderDeliveryConfig = { reminderDeliveryEnabled: false, allowed: false, available: false }
  if (!application.hasAccount()) {
    return disabled
  }
  try {
    const response = await application.legacyApi.getReminderDeliveryConfig()
    if (isErrorResponse(response)) {
      return disabled
    }
    const data = (response as { data?: Partial<ReminderDeliveryConfig> }).data
    return {
      reminderDeliveryEnabled: Boolean(data?.reminderDeliveryEnabled),
      allowed: Boolean(data?.allowed),
      available: Boolean(data?.available),
    }
  } catch (error) {
    console.error(error)
    return disabled
  }
}

/** Read the current per-user delivery config (channel/destination/enabled). */
export async function getDeliveryConfig(application: WebApplication): Promise<DeliveryConfig | null> {
  try {
    const response = await application.legacyApi.getReminderDeliveryDeliveryConfig()
    if (isErrorResponse(response)) {
      return null
    }
    const data = (response as { data?: { config?: DeliveryConfig | null } }).data
    const config = data?.config
    if (!config || !isDeliveryChannel(config.channel)) {
      return null
    }
    return { channel: config.channel, destination: config.destination ?? '', enabled: Boolean(config.enabled) }
  } catch (error) {
    console.error(error)
    return null
  }
}

/** Save the per-user delivery config. Returns the saved config, or null on error. */
export async function setDeliveryConfig(
  application: WebApplication,
  config: DeliveryConfig,
): Promise<DeliveryConfig | null> {
  try {
    const response = await application.legacyApi.setReminderDeliveryDeliveryConfig({
      channel: config.channel,
      destination: config.destination,
      enabled: config.enabled,
    })
    if (isErrorResponse(response)) {
      return null
    }
    const data = (response as { data?: { config?: DeliveryConfig } }).data
    const saved = data?.config ?? config
    // Keep the automatic publish gate below in sync immediately (no TTL wait).
    deliveryStateCache = { config: saved, fetchedAt: Date.now() }
    return saved
  } catch (error) {
    console.error(error)
    return null
  }
}

/** List the reminders the user has published for server delivery. */
export async function listPublishedReminders(application: WebApplication): Promise<PublishedReminder[]> {
  try {
    const response = await application.legacyApi.listReminderDeliveries()
    if (isErrorResponse(response)) {
      return []
    }
    const data = (response as { data?: { reminders?: PublishedReminder[] } }).data
    return data?.reminders ?? []
  } catch (error) {
    console.error(error)
    return []
  }
}

/**
 * Publish a single reminder for server-side delivery, in PLAINTEXT. Best-effort
 * and additive: callers use it alongside the existing in-app / email reminder
 * paths and must only call it for reminders the user explicitly opted in.
 * Returns true on success.
 */
export async function publishReminderForDelivery(
  application: WebApplication,
  reminder: { id: string; message: string; dueAtIso: string; channel?: DeliveryChannel; destination?: string },
): Promise<boolean> {
  try {
    const response = await application.legacyApi.publishReminderDelivery({
      id: reminder.id,
      message: reminder.message,
      dueAtUtc: reminder.dueAtIso,
      ...(i18n.language ? { locale: detectInterfaceLanguage([i18n.language]) } : {}),
      ...(reminder.channel ? { channel: reminder.channel } : {}),
      ...(reminder.destination ? { destination: reminder.destination } : {}),
    })
    return !isErrorResponse(response)
  } catch (error) {
    console.error(error)
    return false
  }
}

/** Best-effort unpublish of a published reminder. Swallows errors. */
export async function unpublishReminderForDelivery(application: WebApplication, id: string): Promise<boolean> {
  try {
    const response = await application.legacyApi.deleteReminderDelivery(id)
    return !isErrorResponse(response)
  } catch (error) {
    console.error(error)
    return false
  }
}

// ---- automatic publish/unpublish gate (used by NotesController) ----

/**
 * Cached "should the client mirror reminders to the delivery store?" decision so
 * saving a reminder does not cost a config round-trip every time. TTL keeps a
 * Preferences change (enable/disable) effective within a minute on other code
 * paths; the Preferences pane itself always talks to the server directly.
 */
type DeliveryState = { config: DeliveryConfig | null; fetchedAt: number }
let deliveryStateCache: DeliveryState | null = null
const DELIVERY_STATE_TTL_MS = 60_000

export function resetReminderDeliveryStateCacheForTests(): void {
  deliveryStateCache = null
}

async function getCachedDeliveryConfig(application: WebApplication): Promise<DeliveryConfig | null> {
  const now = Date.now()
  if (deliveryStateCache && now - deliveryStateCache.fetchedAt < DELIVERY_STATE_TTL_MS) {
    return deliveryStateCache.config
  }
  // getDeliveryConfig returns null when the feature is off, the user has not
  // opted in (the route 403s), or the server predates the feature — all of
  // which correctly disable the automatic mirror below.
  const config = await getDeliveryConfig(application)
  deliveryStateCache = { config, fetchedAt: now }
  return config
}

/**
 * Publish a reminder for server-side delivery IF (and only if) the user has an
 * ENABLED delivery config. Fire-and-forget safe: never throws, degrades silently
 * (log-gated) when the feature is off / not opted in / the endpoint is absent.
 * Re-publishing an edited or advanced reminder under the same id updates the
 * server record and re-arms delivery when the due time changed.
 */
export async function maybePublishReminderForDelivery(
  application: WebApplication,
  reminder: { id: string; dueAt: string; message?: string },
): Promise<boolean> {
  try {
    if (!application.hasAccount()) {
      return false
    }
    const config = await getCachedDeliveryConfig(application)
    if (!config || !config.enabled) {
      return false
    }
    return await publishReminderForDelivery(application, {
      id: reminder.id,
      message: reminder.message?.trim() ?? '',
      dueAtIso: reminder.dueAt,
    })
  } catch (error) {
    console.error(error)
    return false
  }
}

/**
 * Unpublish a cleared/removed reminder IF the user has a delivery config at all
 * (enabled or not — a disabled config can be re-enabled later, and the stale
 * record would then deliver). Fire-and-forget safe; degrades silently.
 */
export async function maybeUnpublishReminderForDelivery(application: WebApplication, id: string): Promise<boolean> {
  try {
    if (!application.hasAccount()) {
      return false
    }
    const config = await getCachedDeliveryConfig(application)
    if (!config) {
      return false
    }
    return await unpublishReminderForDelivery(application, id)
  } catch (error) {
    console.error(error)
    return false
  }
}
