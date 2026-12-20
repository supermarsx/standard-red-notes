import { validate as isUuid } from "uuid";

// Keep this allowlist independent of upstream additions. Never retain the
// original notification, free-form payload fields or server-provided labels.
const eventTypes = new Set([
  "shared_vault_item_removed",
  "self_removed_from_shared_vault",
  "user_removed_from_shared_vault",
  "user_designated_as_survivor",
  "user_added_to_shared_vault",
  "shared_vault_invite_canceled",
  "shared_vault_file_uploaded",
  "shared_vault_file_removed",
]);

type NotificationEvent = {
  uuid: string;
  type: string;
  primaryIdentifier?: string;
  secondaryIdentifier?: string;
};

function project(raw: unknown, owner: string): NotificationEvent | undefined {
  if (!raw || typeof raw !== "object") return;
  const { uuid, type, user_uuid, payload } = raw as Record<string, unknown>;
  if (
    user_uuid !== owner ||
    typeof uuid !== "string" ||
    !isUuid(uuid) ||
    typeof type !== "string" ||
    !eventTypes.has(type)
  )
    return;
  const event: NotificationEvent = { uuid, type };
  if (typeof payload === "string" && payload.length <= 4096) {
    try {
      const details = JSON.parse(payload);
      if (details?.type === type) {
        for (const key of [
          "primaryIdentifier",
          "secondaryIdentifier",
        ] as const) {
          if (typeof details[key] === "string" && isUuid(details[key]))
            event[key] = details[key];
        }
      }
    } catch {
      // The envelope can still identify an event with an unreadable payload.
    }
  }
  return event;
}

export class NotificationEvents {
  private readonly recent = new Map<string, NotificationEvent>();
  private remove?: () => void;

  observe(
    sync: {
      addEventObserver(
        callback: (name: string, data: unknown) => void,
      ): () => void;
    },
    owner: string,
  ) {
    this.clear();
    if (!isUuid(owner)) return;
    this.remove = sync.addEventObserver((name, data) => {
      if (name !== "received-user-events" || !Array.isArray(data)) return;
      for (const raw of data) {
        const event = project(raw, owner);
        if (!event) continue;
        this.recent.delete(event.uuid);
        this.recent.set(event.uuid, event);
        if (this.recent.size > 100)
          this.recent.delete(this.recent.keys().next().value!);
      }
    });
  }

  clear() {
    this.remove?.();
    this.remove = undefined;
    this.recent.clear();
  }

  get active() {
    return !!this.remove;
  }

  snapshot() {
    return Array.from(this.recent.values(), (event) => ({
      ...event,
    })).reverse();
  }
}
