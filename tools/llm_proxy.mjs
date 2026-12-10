// Local copy of Setor's model proxy, for testing on this machine.
//   GEMINI_API_KEY=... node tools/llm_proxy.mjs   (listens on 127.0.0.1:8099, path /v1/...)
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { handle } from "../setor/api/_proxy-core.mjs";

const env = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  ALLOWED_ORIGINS: "http://127.0.0.1:8090,http://127.0.0.1:8091,http://127.0.0.1:8092,http://127.0.0.1:8093,http://127.0.0.1:8094",
};

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks);
  const request = new Request(`http://127.0.0.1:8099${req.url}`, { method: req.method, headers: req.headers, body });
  const response = await handle(request, env, req.socket.remoteAddress);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) {
    Readable.fromWeb(response.body).pipe(res);
  } else {
    res.end();
  }
}).listen(8099, "127.0.0.1", () => console.log("LLM proxy on http://127.0.0.1:8099/v1"));
