import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { validate as isUuid } from "uuid";

type Snapshot = {
  title: string;
  text: string;
  pinned: boolean;
  archived: boolean;
};
export type NotePatch = Partial<Snapshot> | { args: Record<string, unknown> };
export type RelayEdit = {
  tool: string;
  changeTitle: string;
  patch: NotePatch;
} & ({ uuid: string; base: Snapshot } | { uuid?: never; base?: never });

export type NoteRelay = (edit: RelayEdit) => Promise<string>;

const online = "Keep the signed-in web client online to apply delegated edits.";
const timeout =
  "MCP relay timed out after 45 seconds. The edit may have applied. Inspect the note before retrying. " +
  online;

export class UnknownRelayOutcome extends Error {
  constructor(
    readonly editId: string,
    message = timeout,
  ) {
    super(message);
  }
}

export function decodeRelayKey(value: unknown): Buffer {
  if (typeof value !== "string" || value.length !== 44)
    throw new Error("Invalid MCP relay key.");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value)
    throw new Error("Invalid MCP relay key.");
  return key;
}

// Keep the secret in the authenticated session closure, never in the
// serializable scope or tool arguments. Read the current bearer on each poll.
export function createNoteRelay(
  serverUrl: string,
  tokenUuid: string,
  key: Buffer,
  sessionToken: () => string | undefined,
  expiresAt?: number,
): NoteRelay {
  const url = serverUrl.replace(/\/$/, "") + "/v1/mcp-tokens/relay";
  return async (edit) => {
    const issuedAt = Date.now();
    const deadline = issuedAt + 45_000;
    const id = randomUUID();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([
      iv,
      cipher.update(
        JSON.stringify({ ...edit, id, tokenUuid, issuedAt }),
        "utf8",
      ),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString("base64");
    if (ciphertext.length > 1.5 * 1024 * 1024)
      throw new Error(
        "The encrypted edit exceeds the web client's relay size limit.",
      );

    const remaining = (until: number) => {
      const now = Date.now();
      if (expiresAt !== undefined && now >= expiresAt)
        throw new Error("MCP token expired.");
      return Math.min(until, expiresAt ?? Infinity) - now;
    };
    const post = async (action: "submit" | "status", until: number) => {
      const budget = remaining(until);
      if (budget <= 0) return undefined;
      const token = sessionToken();
      if (!token)
        throw new Error("MCP relay requires an authenticated session.");
      const signal = AbortSignal.timeout(Math.min(budget, 5000));
      let response: Response;
      let data;
      try {
        response = await fetch(url, {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify(
            action === "submit" ? { action, id, ciphertext } : { action, id },
          ),
        });
        if (response.ok) {
          const json = await response.json();
          data = json?.data ?? json;
        } else {
          await response.body?.cancel();
        }
      } catch {
        remaining(until);
        // Even a lost submit response may have queued the edit. Only poll
        // this ID. Never submit the edit or generate a new ID again.
        return undefined;
      }
      if (remaining(until) <= 0) return undefined;
      if ([408, 429, 500, 502, 503, 504].includes(response.status))
        return undefined;
      if (!response.ok)
        throw new Error(
          `MCP relay returned HTTP ${response.status}. ${online}`,
        );
      return data;
    };

    const submitted = await post("submit", deadline);
    if (submitted !== undefined && submitted?.status !== "pending")
      throw new Error("MCP relay did not accept the edit. " + online);
    for (;;) {
      await new Promise<void>((resolve) =>
        setTimeout(resolve, Math.max(0, Math.min(1000, remaining(deadline)))),
      );
      // The server retains terminal receipts after the fixed execution
      // window. Read one last time, without renewing the grant or the job.
      const final = remaining(deadline) <= 0;
      const result = await post("status", final ? deadline + 2000 : deadline);
      if (result === undefined || result?.status === "pending") {
        if (final) throw new UnknownRelayOutcome(id);
        continue;
      }
      switch (result?.status) {
        case "applied": {
          const uuid = result.noteUuid ?? edit.uuid;
          if (!isUuid(uuid) || (edit.uuid && uuid !== edit.uuid))
            throw new Error(
              "Relay applied the edit but returned an invalid note UUID. Check the note before retrying.",
            );
          return uuid;
        }
        case "rejected":
          throw new Error(
            "The web client rejected the edit. Refresh the note and check its scope.",
          );
        case "expired":
          throw new UnknownRelayOutcome(
            id,
            "MCP relay edit expired. Inspect the note before retrying. " +
              online,
          );
        default:
          throw new Error(
            "Invalid MCP relay status. Check the note before retrying.",
          );
      }
    }
  };
}
