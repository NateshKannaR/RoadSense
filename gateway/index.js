import express from "express";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export function createGateway(
  backendUrl = () => process.env.ROADPATCH_BACKEND_URL,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.raw({ type: () => true, limit: "2.5mb" }));

  app.use(async (request, response) => {
    const url = new URL(request.originalUrl, "http://roadpatch.invalid");
    const publicPath =
      url.pathname.startsWith("/api/") ||
      url.pathname === "/docs" ||
      url.pathname === "/openapi.json";
    if (url.origin !== "http://roadpatch.invalid" || !publicPath) {
      return response.status(404).json({ detail: "Route not found." });
    }
    if (!["GET", "HEAD", "POST"].includes(request.method)) {
      return response.set("Allow", "GET, HEAD, POST").status(405).end();
    }

    const binding = backendUrl();
    if (!binding) {
      return response
        .status(503)
        .json({ detail: "The RoadPatch service binding is unavailable." });
    }

    try {
      const target = new URL(binding);
      target.pathname = target.pathname.replace(/\/$/, "") + url.pathname;
      target.search = url.search;

      const upstream = await fetch(target, {
        method: request.method,
        body: request.method === "POST" ? request.body : undefined,
        headers: {
          "Content-Type": request.get("Content-Type") || "application/json",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(115_000),
      });

      response.status(upstream.status);
      for (const name of [
        "content-type",
        "content-disposition",
        "cache-control",
        "allow",
      ]) {
        const value = upstream.headers.get(name);
        if (value) response.set(name, value);
      }
      const location = upstream.headers.get("location");
      if (location) {
        const redirect = new URL(location, target);
        if (
          redirect.origin === target.origin &&
          redirect.pathname.startsWith("/api/")
        ) {
          response.set("Location", redirect.pathname + redirect.search);
        }
      }
      if (upstream.body) {
        await pipeline(Readable.fromWeb(upstream.body), response);
      } else {
        response.end();
      }
    } catch (error) {
      if (!response.headersSent) {
        const timedOut = error.name === "TimeoutError";
        response.status(timedOut ? 504 : 502).json({
          detail: timedOut
            ? "The RoadPatch calculation timed out."
            : "The RoadPatch engine could not be reached.",
        });
      }
    }
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    const oversized = error.type === "entity.too.large";
    response.status(oversized ? 413 : 400).json({
      detail: oversized
        ? "The request exceeds the RoadPatch upload limit."
        : "Invalid request body.",
    });
  });
  return app;
}

export default createGateway();
