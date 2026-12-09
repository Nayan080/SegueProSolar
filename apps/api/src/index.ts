import { serve } from "@hono/node-server";
import app from "./app.js";

const hostname = process.env.API_HOST ?? "127.0.0.1";
const port = Number(process.env.API_PORT ?? 4000);
serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.info(`API listening on http://${hostname}:${info.port}`);
});
