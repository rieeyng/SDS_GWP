/**
 * Automatic research with the Claude API (web search).
 *
 * The API key lives ONLY in the server's environment (Netlify environment
 * variable ANTHROPIC_API_KEY). It is never sent to the browser or stored in the
 * database. Without a key the app falls back to the copy/paste research route.
 */
import "server-only";
import { applyEvent, cleanApiKey, isLocationRejection, keyFingerprint, newStreamState, splitSse, type StreamState, type StreamUpdate } from "./anthropic-sse";

export const DEFAULT_MODEL = "claude-sonnet-5-5";
/** Web searches allowed per request — keeps each request short and the cost predictable. */
export const SEARCHES_PER_REQUEST = 4;

export function autoResearchConfig() {
  const key = cleanApiKey(process.env.ANTHROPIC_API_KEY);
  return {
    configured: !!key,
    fingerprint: keyFingerprint(key),
    looksValid: key.startsWith("sk-ant-"),
    model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
    baseUrl: (process.env.ANTHROPIC_BASE_URL?.trim() || "https://api.anthropic.com").replace(/\/$/, ""),
    key,
  };
}

function friendlyHttpError(status: number, body: string) {
  let msg = "";
  try {
    msg = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? "";
  } catch {
    msg = body.slice(0, 200);
  }
  if (status === 401)
    return `The API key was rejected${msg ? ` (${msg})` : ""}. Check ANTHROPIC_API_KEY in Netlify, then use Settings → Integrations → Test connection.`;
  if (status === 403) return `Access denied by the Claude API${msg ? `: ${msg}` : ""}. Web search may need to be enabled for your organization in the Claude Console.`;
  if (status === 429) return "The Claude API is rate-limiting requests or the account is out of credit. Wait a minute or check the Console's billing page.";
  if (status === 529 || status >= 500) return "The Claude API is busy right now. Please try again in a minute.";
  return `The Claude API returned an error (${status})${msg ? `: ${msg}` : ""}.`;
}

/**
 * Sends one research request and streams progress through onUpdate.
 * Resolves with everything Claude wrote (expected to contain the JSON list).
 */
/**
 * Where the searches are "from". The web search tool doesn't accept every country
 * code (it rejected "AE"), so only the city and time zone are sent; the brief itself
 * says Dubai throughout. If the tool still rejects the location, we retry without it.
 */
const SEARCH_LOCATION = { type: "approximate", city: "Dubai", timezone: "Asia/Dubai" } as const;

function requestBody(model: string, prompt: string, withLocation: boolean) {
  return JSON.stringify({
    model,
    max_tokens: 4096,
    stream: true,
    system:
      "You are a careful corporate event researcher in Dubai. Use web search. Only report real, currently operating places found in sources. Never invent prices, contacts, capacities or availability. Reply with the requested JSON only.",
    messages: [{ role: "user", content: prompt }],
    tools: [
      {
        type: "web_search_20250305",
        name: "web_search",
        max_uses: SEARCHES_PER_REQUEST,
        ...(withLocation ? { user_location: SEARCH_LOCATION } : {}),
      },
    ],
  });
}


/**
 * Sends one research request and streams progress through onUpdate.
 * Resolves with everything Claude wrote (expected to contain the JSON list).
 */
export async function runResearch(prompt: string, signal: AbortSignal, onUpdate: (u: StreamUpdate) => void): Promise<StreamState> {
  const cfg = autoResearchConfig();
  if (!cfg.key) throw new Error("Automatic research isn't set up (no ANTHROPIC_API_KEY).");
  const send = (withLocation: boolean) =>
    fetch(`${cfg.baseUrl}/v1/messages`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-api-key": cfg.key!, "anthropic-version": "2023-06-01" },
      body: requestBody(cfg.model, prompt, withLocation),
    });

  let res = await send(true);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (isLocationRejection(res.status, body)) res = await send(false);
    else throw new Error(friendlyHttpError(res.status, body));
  }
  if (!res.ok || !res.body) throw new Error(friendlyHttpError(res.status, await res.text().catch(() => "")));

  const state = newStreamState();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = splitSse(buffer);
    buffer = rest;
    for (const ev of events) {
      const u = applyEvent(state, ev);
      if (u) onUpdate(u);
    }
  }
  if (state.error) throw new Error(state.error);
  return state;
}

/** Checks the key with a free request (lists available models). Never runs a search. */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  const cfg = autoResearchConfig();
  if (!cfg.key) return { ok: false, message: "No ANTHROPIC_API_KEY is set in Netlify (or the site wasn't redeployed after adding it)." };
  try {
    const res = await fetch(`${cfg.baseUrl}/v1/models?limit=100`, {
      headers: { "x-api-key": cfg.key, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.text();
    if (!res.ok) return { ok: false, message: friendlyHttpError(res.status, body) };
    let models: string[] = [];
    try {
      models = ((JSON.parse(body) as { data?: { id: string }[] }).data ?? []).map((m) => m.id);
    } catch {}
    const hasModel = !models.length || models.includes(cfg.model);
    return {
      ok: hasModel,
      message: hasModel
        ? `Connected. The key works and the model ${cfg.model} is available.`
        : `The key works, but the model ${cfg.model} isn't available to this account. Available: ${models.slice(0, 5).join(", ")}…`,
    };
  } catch {
    return { ok: false, message: "Couldn't reach the Claude API. Please try again." };
  }
}
