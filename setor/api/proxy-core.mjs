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
const MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
const MAX_BODY = 400_000;
const MAX_TOKENS = 4096;
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 60;
const hits = new Map();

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
    return fail(429, "Too many messages from your network for the site's free model. Wait a few minutes, or add your own key in AI model settings.", origin, env);
  }
  const text = await request.text();
  if (text.length > MAX_BODY) {
    return fail(413, "The conversation is too long for the site's free model. Start a new chat.", origin, env);
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "The request body is not JSON.", origin, env);
  }
  body.model = MODELS.includes(body.model) ? body.model : MODELS[0];
  body.max_tokens = Math.min(Number(body.max_tokens) || MAX_TOKENS, MAX_TOKENS);
  delete body.max_completion_tokens;
  delete body.user;
  if (Array.isArray(body.tools)) {
    body.tools = body.tools.map((tool) => tool?.function
      ? { ...tool, function: { ...tool.function, parameters: cleanSchema(tool.function.parameters ?? { type: "object", properties: {} }) } }
      : tool);
  }
  const upstream = await fetch(UPSTREAM, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GEMINI_API_KEY}` },
    body: JSON.stringify(body),
  });
  const headers = { ...cors(origin, env), "Content-Type": upstream.headers.get("content-type") || "application/json", "Cache-Control": "no-store" };
  if (!upstream.ok) {
    const detail = await upstream.text();
    const message = upstream.status === 429
      ? "The site's free model has used today's quota. Add your own key in AI model settings, or try again later."
      : `The model provider answered ${upstream.status}.`;
    console.error("upstream", upstream.status, detail.slice(0, 500));
    return fail(upstream.status === 429 ? 429 : 502, message, origin, env);
  }
  return new Response(upstream.body, { status: 200, headers });
}
