import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";

import { createGateway } from "./index.js";

async function listener(server, t) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("forwards a public API request over the runtime binding", async (t) => {
  const upstream = await listener(
    createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      response.writeHead(202, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({
          url: request.url,
          method: request.method,
          body: JSON.parse(Buffer.concat(chunks)),
        }),
      );
    }),
    t,
  );
  const base = await listener(createServer(createGateway(() => upstream)), t);

  const response = await fetch(base + "/api/experiments?mode=hosted", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ runs: 10 }),
  });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    url: "/api/experiments?mode=hosted",
    method: "POST",
    body: { runs: 10 },
  });
});

test("blocks unrelated routes and reports missing bindings", async (t) => {
  const base = await listener(createServer(createGateway(() => undefined)), t);
  assert.equal((await fetch(base + "/private")).status, 404);
  assert.equal(
    (await fetch(base + "/api/roads", { method: "DELETE" })).status,
    405,
  );
  assert.equal((await fetch(base + "/api/roads")).status, 503);
});
