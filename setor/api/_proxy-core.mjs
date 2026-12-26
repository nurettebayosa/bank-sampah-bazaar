// Setor's free model proxy: an OpenAI-compatible /chat/completions that forwards to
// Google's Gemini OpenAI-compatible endpoint with the site's own key, so visitors (and
// judges) can chat without a key. The key stays on the server.
//
// Limits, because the URL is public in agent-manifest.json:
// - only the Bazaar's own origins get CORS; other pages cannot call it from a browser;
// - only the models named in MODELS; any other model name is replaced by the default;
// - a body size cap and an output token cap;
// - a per-IP request limit per instance (serverless instances do not share it);
// - the key is a free-tier key with no billing, so the provider's own quota is the
//   hard spending cap: when it runs out, requests fail and nothing is charged.

const UPSTREAM = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
// The models the network may name, best first. When one is overloaded (503) or out of
// quota (429), the proxy tries the next, so a busy hour does not break the chat.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.1-flash-lite"];
// Gemini 3 asks for each tool call's thought signature back in later turns. The browser
// runtime does not keep it, so the proxy sends the value Google documents for history
// that has no signature.
const NO_SIGNATURE = "skip_thought_signature_validator";
const MAX_BODY = 400_000;
const MAX_TOKENS = 4096;
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 240;
const hits = new Map();
// Models that just failed are skipped for a while (per instance), so a busy model does
// not cost every request a wasted round trip: a 429 means its free quota is used up, which
// lasts longer than a 503 spike.
const COOLDOWN_MS = { 429: 15 * 60 * 1000, default: 60 * 1000 };
const busyUntil = new Map();

// JSON Schema keywords Gemini's OpenAI-compatible endpoint accepts in tool parameters.
const SCHEMA_KEYS = new Set(["type", "properties", "required", "items", "enum", "description", "minimum", "maximum", "nullable", "format", "minItems", "maxItems", "title"]);

/**
 * The origins allowed to call the proxy, from ALLOWED_ORIGINS (comma separated).
 *
 * :param env: The environment.
 * :return: A set of origins.
 */
function allowedOrigins(env) {
  return new Set(String(env.ALLOWED_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean));
}

/**
 * CORS headers for a request's origin, when allowed.
 *
 * :param origin: The request's Origin header.
 * :param env: The environment.
 * :return: Headers to add.
 */
function cors(origin, env) {
  if (!origin || !allowedOrigins(env).has(origin)) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/**
 * A JSON error the browser can read, with CORS.
 */
function fail(status, message, origin, env) {
  return new Response(JSON.stringify({ error: { message, type: "proxy_error" } }), {
    status,
    headers: { "Content-Type": "application/json", ...cors(origin, env) },
  });
}

/**
 * Keep only the schema keywords Gemini accepts, recursively.
 *
 * :param schema: A JSON schema.
 * :return: The cleaned schema.
 */
export function cleanSchema(schema) {
  if (Array.isArray(schema)) {
    return schema.map(cleanSchema);
  }
  if (!schema || typeof schema !== "object") {
    return schema;
  }
  const out = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!SCHEMA_KEYS.has(key)) {
      continue;
    }
    if (key === "properties") {
      out.properties = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, cleanSchema(sub)]));
    } else if (key === "items") {
      out.items = cleanSchema(value);
    } else if (key === "format" && !["date-time", "enum"].includes(value)) {
      // "date" is not accepted: say it in the description instead.
      out.description = `${schema.description ?? ""} Format: ${value}.`.trim();
    } else if (!(key === "description" && out.description)) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Give each earlier tool call in the history a thought signature when it has none.
 *
 * :param message: A chat message.
 * :return: The message, with signatures on its tool calls.
 */
export function addSignatures(message) {
  if (message?.role !== "assistant" || !Array.isArray(message.tool_calls)) {
    return message;
  }
  return {
    ...message,
    tool_calls: message.tool_calls.map((call) => call?.extra_content?.google?.thought_signature
      ? call
      : { ...call, extra_content: { ...(call.extra_content || {}), google: { ...(call.extra_content?.google || {}), thought_signature: NO_SIGNATURE } } }),
  };
}

/**
 * Count a request against the caller's IP.
 *
 * :param ip: The caller's IP.
 * :return: True when the caller is over the limit.
 */
function overLimit(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > PER_WINDOW;
}

/**
 * Handle one request.
 *
 * :param request: A standard Request.
 * :param env: The environment, with GEMINI_API_KEY and ALLOWED_ORIGINS.
 * :param ip: The caller's IP, for the rate limit.
 * :return: A Response.
 */
export async function handle(request, env, ip = "unknown") {
  const origin = request.headers.get("origin");
  const path = new URL(request.url).pathname;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors(origin, env) });
  }
  if (request.method === "GET" && path.endsWith("/models")) {
    return new Response(JSON.stringify({ object: "list", data: MODELS.map((id) => ({ id, object: "model", owned_by: "google" })) }), {
      headers: { "Content-Type": "application/json", ...cors(origin, env) },
    });
  }
  if (request.method !== "POST" || !path.endsWith("/chat/completions")) {
    return fail(404, "Only POST /v1/chat/completions is served here.", origin, env);
  }
  if (!origin || !allowedOrigins(env).has(origin)) {
    return fail(403, "This model proxy serves only the Bank Sampah Bazaar sites. Add your own key in AI model settings to use another site.", origin, env);
  }
  if (!env.GEMINI_API_KEY) {
    return fail(503, "The site's free model is not set up. Add your own key in AI model settings.", origin, env);
  }
  if (overLimit(ip)) {
    return fail(429, "Too many messages from your network for the site's free model. Wait a few minutes, or connect Otari or add your own key in AI model settings.", origin, env);
  }
  const text = await request.text();
  if (text.length > MAX_BODY) {
    return fail(413, "The conversation is too long for the site's free model. Start a new chat.", origin, env);
  }
  let body;
  try {
    body = JSON.parse(text);
    if (!body || typeof body !== "object") throw new TypeError("not an object");
  } catch {
    return fail(400, "The request body is not JSON.", origin, env);
  }
  const first = MODELS.includes(body.model) ? body.model : MODELS[0];
  body.max_tokens = Math.min(Number(body.max_tokens) || MAX_TOKENS, MAX_TOKENS);
  delete body.max_completion_tokens;
  delete body.user;
  if (Array.isArray(body.tools)) {
    body.tools = body.tools.map((tool) => tool?.function
      ? { ...tool, function: { ...tool.function, parameters: cleanSchema(tool.function.parameters ?? { type: "object", properties: {} }) } }
      : tool);
  }
  if (Array.isArray(body.messages)) {
    body.messages = body.messages.map(addSignatures);
  }
  const now = Date.now();
  const all = [first, ...MODELS.filter((model) => model !== first)];
  const ready = all.filter((model) => (busyUntil.get(model) || 0) <= now);
  const order = ready.length ? [...ready, ...all.filter((model) => !ready.includes(model))] : all;
  let upstream;
  for (const model of order) {
    upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GEMINI_API_KEY}` },
      body: JSON.stringify({ ...body, model }),
    });
    if (![429, 500, 503, 404].includes(upstream.status)) {
      break;
    }
    busyUntil.set(model, Date.now() + (COOLDOWN_MS[upstream.status] ?? COOLDOWN_MS.default));
    console.error("upstream", model, upstream.status, "trying the next model");
    await upstream.body?.cancel();
  }
  const headers = { ...cors(origin, env), "Content-Type": upstream.headers.get("content-type") || "application/json", "Cache-Control": "no-store" };
  if (!upstream.ok) {
    const detail = await upstream.text();
    const message = [429, 503].includes(upstream.status)
      ? "The site's free models are all busy right now. Try again in a minute, or connect Otari or add your own key in AI model settings."
      : `The model provider answered ${upstream.status}.`;
    console.error("upstream", upstream.status, detail.slice(0, 500));
    return fail(upstream.status === 429 ? 429 : 502, message, origin, env);
  }
  return new Response(upstream.body, { status: 200, headers });
}
