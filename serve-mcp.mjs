#!/usr/bin/env node
// The tunnel router sends MCP HTTP, discovery, OAuth and WebSocket traffic
// directly here. No dependency on the web process or its release directory.
import http from "node:http";
import { createMcpRelay } from "./mcp-relay.mjs";

// Render sets RENDER_EXTERNAL_URL and needs the server to listen on 0.0.0.0.
const publicOrigin = process.env.MCP_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
const host = process.env.RENDER ? "0.0.0.0" : "127.0.0.1";
const relay = createMcpRelay({ publicOrigin });
const server = http.createServer(relay.serveHttp);
server.keepAliveTimeout = 65_000;
server.headersTimeout = 30_000;
// Cover the entire lifetime, including resets during HTTP parsing and
// handoff to the WebSocket handler. One lost peer must only cost its socket.
server.on("connection", (socket) => {
  socket.on("error", () => socket.destroy());
});
server.on("upgrade", (req, socket, head) => {
  if (!relay.handleUpgrade(req, socket, head)) socket.destroy();
});
const backlog = Math.max(511, Number(process.env.MCP_LISTEN_BACKLOG || 4096) || 4096);
server.listen(Number(process.env.PORT || 8090), host, backlog, () => {
  console.log(`[rustudio-mcp] listening on ${host}:${server.address().port} (backlog=${backlog})`);
});

function shutdown() {
  relay.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
