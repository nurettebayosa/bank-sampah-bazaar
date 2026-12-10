// Vercel function: POST /api/v1/chat/completions. See ../../_proxy-core.mjs.
import { handle } from "../../_proxy-core.mjs";

function ipOf(request) {
  return (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
}

export function OPTIONS(request) {
  return handle(request, process.env, ipOf(request));
}

export function POST(request) {
  return handle(request, process.env, ipOf(request));
}
