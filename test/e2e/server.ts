import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { serveScript } from "../../src/functions/script";
import { machineScriptResponse } from "../../src/lib/instl/response";

/** The production hosts the server stands in for, one port each. */
export const hosts = { site: "installer.dev", update: "update.installer.dev", un: "un.installer.dev" } as const;

export type HostName = keyof typeof hosts;

export interface ScriptServer {
  /** The port that answers as each production host. */
  ports: Record<HostName, number>;
  close(): Promise<void>;
}

/**
 * Serves the scripts of the working tree the way production does: the
 * repository routes through the production function, the machine-wide routes
 * through the response the Astro route builds. Each host gets a port of its
 * own, so a client reaches update.installer.dev without DNS or a Host header,
 * on every platform.
 */
export async function startScriptServer(bind: string): Promise<ScriptServer> {
  const entries = await Promise.all(
    (Object.keys(hosts) as HostName[]).map(async (name) => [name, await listen(hosts[name], bind)] as const),
  );
  const servers = entries.map(([, server]) => server);
  return {
    ports: Object.fromEntries(entries.map(([name, server]) => [name, (server.address() as AddressInfo).port])) as Record<HostName, number>,
    close: () => Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve())))).then(() => {}),
  };
}

function listen(host: string, bind: string): Promise<Server> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `https://${host}`);
    const request = new Request(url, { headers: { "User-Agent": req.headers["user-agent"] ?? "" } });
    const segments = url.pathname.split("/").filter(Boolean);
    const response =
      (segments.length === 1 ? machineScriptResponse(url, segments[0]) : serveScript(request)) ?? new Response("Not found\n", { status: 404 });
    void response.text().then((body) => {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, bind, () => resolve(server));
  });
}
