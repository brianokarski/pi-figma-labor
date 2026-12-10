// figma-labor for Claude Code (and any stdio MCP client).
//
// Loads the pi extension (../../extensions/index.ts) against a small stand-in
// for pi's ExtensionAPI and serves the tools it registers over MCP stdio. The
// tools, their schemas, the bridge startup, file targeting and the Figma
// desktop MCP proxy are all the pi extension's own code, so pi and Claude
// behave the same. The Labor guide (extensions/prompt.md) is sent as the
// server's instructions.
import extension from "../../extensions/index.ts";

// stdout carries JSON-RPC only.
console.log = (...args: unknown[]) => console.error(...args);

type Content = { type: string; text?: string; data?: string; mimeType?: string };
type ToolResult = { content: Content[]; isError?: boolean };
interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (id: string, params: unknown, signal?: AbortSignal, onUpdate?: unknown, ctx?: unknown) => Promise<ToolResult>;
}
type Handler = (event: unknown, ctx: unknown) => unknown;

const tools = new Map<string, Tool>();
const handlers = new Map<string, Handler[]>();
let initialized = false;

const ctx = {
  hasUI: false,
  ui: {
    setStatus() {},
    notify(message: string) {
      console.error(`[figma-labor] ${message}`);
    },
    theme: undefined,
  },
};

const pi = new Proxy(
  {
    registerTool(tool: Tool) {
      tools.set(tool.name, tool);
      if (initialized) send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
    },
    getActiveTools() {
      return [...tools.keys()];
    },
    getAllTools() {
      return [...tools.values()];
    },
    on(event: string, handler: Handler) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    },
  } as Record<string, unknown>,
  // Commands, flags, shortcuts and the rest have no meaning here.
  { get: (target, key: string) => target[key] ?? (() => undefined) },
);

(extension as (api: unknown) => void)(pi);

async function emit(event: string, payload: unknown = {}) {
  const results: unknown[] = [];
  for (const h of handlers.get(event) ?? []) {
    try {
      results.push(await h(payload, ctx));
    } catch (e) {
      console.error(`[figma-labor] ${event} handler failed:`, e);
    }
  }
  return results;
}

async function instructions(): Promise<string> {
  const results = (await emit("before_agent_start", { systemPrompt: "" })) as Array<{ systemPrompt?: string } | undefined>;
  return results
    .map((r) => r?.systemPrompt?.trim())
    .filter(Boolean)
    .join("\n\n");
}

function send(msg: unknown) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const inflight = new Map<string | number, AbortController>();

async function handle(msg: { id?: string | number; method: string; params?: Record<string, unknown> }) {
  const { id, method, params } = msg;
  const reply = (result: unknown) => id !== undefined && send({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => id !== undefined && send({ jsonrpc: "2.0", id, error: { code, message } });
  try {
    switch (method) {
      case "initialize": {
        // Starts the bridge (and the Figma desktop MCP poll) as a pi session would.
        await emit("session_start", { reason: "startup" });
        reply({
          protocolVersion: (params?.protocolVersion as string) ?? "2025-06-18",
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: "figma-labor", version: "0.2.1" },
          instructions: await instructions(),
        });
        return;
      }
      case "notifications/initialized":
        initialized = true;
        return;
      case "notifications/cancelled":
        inflight.get(params?.requestId as string)?.abort();
        return;
      case "ping":
        reply({});
        return;
      case "tools/list":
        reply({
          tools: [...tools.values()].map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: { type: "object", properties: {}, ...t.parameters },
          })),
        });
        return;
      case "tools/call": {
        const tool = tools.get(params?.name as string);
        if (!tool) return fail(-32602, `Unknown tool: ${String(params?.name)}`);
        const controller = new AbortController();
        if (id !== undefined) inflight.set(id, controller);
        try {
          const result = await tool.execute(String(id ?? ""), params?.arguments ?? {}, controller.signal, () => {}, ctx);
          reply({
            content: (result?.content ?? []).filter((c) => c.type === "text" || c.type === "image"),
            isError: result?.isError ?? false,
          });
        } catch (e) {
          reply({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
        } finally {
          if (id !== undefined) inflight.delete(id);
        }
        return;
      }
      default:
        if (id !== undefined) fail(-32601, `Method not found: ${method}`);
    }
  } catch (e) {
    fail(-32603, e instanceof Error ? e.message : String(e));
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let nl: number;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    try {
      void handle(JSON.parse(line));
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
  }
});
const shutdown = async () => {
  await emit("session_shutdown", {});
  process.exit(0);
};
process.stdin.on("end", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
