/**
 * Reads the Claude API's streamed reply (server-sent events) and keeps track of
 * the text written so far and the web searches made. Pure code, so it is tested
 * without calling the real API.
 */

export type StreamState = {
  text: string;
  searches: string[];
  stopReason: string | null;
  error: string | null;
  blocks: Record<number, { type: string; json: string }>;
};

export const newStreamState = (): StreamState => ({ text: "", searches: [], stopReason: null, error: null, blocks: {} });

export type StreamUpdate = { type: "search"; query: string } | { type: "text" } | { type: "done" } | { type: "error"; message: string };

/** Splits raw SSE text into complete events; returns the leftover partial chunk. */
export function splitSse(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const parts = buffer.split(/\r?\n\r?\n/);
  const rest = parts.pop() ?? "";
  const events = parts
    .map((block) => {
      let event = "message";
      const data: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      return { event, data: data.join("\n") };
    })
    .filter((e) => e.data);
  return { events, rest };
}

/** Applies one event to the state; returns what changed (for progress messages). */
export function applyEvent(state: StreamState, ev: { event: string; data: string }): StreamUpdate | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(ev.data);
  } catch {
    return null;
  }
  const type = (d.type as string) ?? ev.event;
  if (type === "content_block_start") {
    const idx = d.index as number;
    const block = d.content_block as { type: string; input?: unknown };
    state.blocks[idx] = { type: block.type, json: "" };
    return null;
  }
  if (type === "content_block_delta") {
    const idx = d.index as number;
    const delta = d.delta as { type: string; text?: string; partial_json?: string };
    if (delta.type === "text_delta" && delta.text) {
      state.text += delta.text;
      return { type: "text" };
    }
    if (delta.type === "input_json_delta" && state.blocks[idx]) state.blocks[idx].json += delta.partial_json ?? "";
    return null;
  }
  if (type === "content_block_stop") {
    const b = state.blocks[d.index as number];
    if (b?.type === "server_tool_use") {
      try {
        const q = (JSON.parse(b.json || "{}") as { query?: string }).query;
        if (q) {
          state.searches.push(q);
          return { type: "search", query: q };
        }
      } catch {
        /* partial input — ignore */
      }
    }
    return null;
  }
  if (type === "message_delta") {
    state.stopReason = ((d.delta as { stop_reason?: string })?.stop_reason as string) ?? state.stopReason;
    return null;
  }
  if (type === "message_stop") return { type: "done" };
  if (type === "error") {
    const err = d.error as { type?: string; message?: string };
    state.error = err?.message ?? "The Claude API returned an error.";
    return { type: "error", message: state.error };
  }
  return null;
}

/** True when the API rejected the web search location (so it's worth retrying without it). */
export function isLocationRejection(status: number, body: string) {
  return status === 400 && /user_location|country|city|region|timezone/i.test(body);
}

/**
 * Cleans common paste mistakes from an API key: surrounding quotes, a leading
 * "ANTHROPIC_API_KEY=" or "Bearer ", spaces and line breaks.
 */
export function cleanApiKey(raw: string | undefined | null) {
  if (!raw) return "";
  let k = raw.trim();
  k = k.replace(/^export\s+/i, "").replace(/^ANTHROPIC_API_KEY\s*=\s*/i, "").replace(/^Bearer\s+/i, "");
  k = k.replace(/^["'`]+|["'`]+$/g, "");
  return k.replace(/\s+/g, "");
}

/** A safe way to show which key is in use: first characters + last 4, never the whole key. */
export function keyFingerprint(key: string) {
  if (!key) return "";
  return key.length <= 16 ? "(too short to be a valid key)" : `${key.slice(0, 10)}…${key.slice(-4)} (${key.length} characters)`;
}
