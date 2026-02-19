/**
 * ZeroClaw Agent Client for MyVA (Replaces PicoClaw client)
 *
 * Architecture:
 * ZeroClaw is a Rust-based AI agent accessed via `docker exec` — NOT an HTTP API.
 * Each chat message runs:
 *   docker exec -e HOME=/state/<sessionKey> -e PROVIDER=openrouter -e ZEROCLAW_MODEL=... \
 *     zeroclaw-agent zeroclaw agent -m "message"
 *
 * Session isolation:
 * Unlike PicoClaw's `--session` flag, ZeroClaw has no session flag.
 * Per-project isolation is achieved by setting HOME=/state/<sessionKey> on each docker exec.
 * This causes ZeroClaw to read from ~/.zeroclaw/ relative to the per-project HOME dir,
 * giving each project its own config.toml, SQLite memory database, and workspace.
 *
 * First-message bootstrap:
 * On the first message to any project, we create the per-project HOME structure and
 * write a config.toml with the user's API key, provider, model, and temperature.
 * This is the only way to set api_key — there is no confirmed ZEROCLAW_API_KEY env var.
 *
 * Interface compatibility:
 * Public interface matches picoclaw-client.ts so callers need minimal changes.
 */

import { exec } from "child_process";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { promisify } from "util";
import { join } from "path";
import { getN8nInternalUrl, getN8nMcpPathToken, getN8nMcpToken } from "@/lib/n8n-runtime";

const execAsync = promisify(exec);

// ---------------------------------------------------------------------------
// Types (interface-compatible with picoclaw-client.ts)
// ---------------------------------------------------------------------------

export interface ZeroClawConfig {
  /** Directory containing docker-compose.yml (used as cwd for docker commands) */
  composeDir: string;
  /** Docker container name (default: "zeroclaw-agent") */
  containerName?: string;
  /** Max execution time per message in ms (default: 120000 = 2 min) */
  timeoutMs?: number;
  /** Whether to use docker exec (default) or docker compose run (ephemeral) */
  mode?: "exec" | "run";
}

export interface SessionResponse {
  sessionId: string;
  userId: string;
  channel: "web" | "telegram" | "discord";
  createdAt: string;
}

export interface MessageResponse {
  content: string;
  sessionId: string;
  timestamp: string;
  toolsUsed?: string[];
}

export interface Message {
  id: string;
  sessionId: string;
  role: "user" | "agent" | "system";
  content: string;
  createdAt: string;
}

/** Settings used to generate per-project config.toml */
export interface ProjectSettings {
  apiKey: string;
  provider: string;
  model: string;
  temperature?: number;
  restrictToWorkspace?: boolean;
  /** Connected services for this user (determines whether n8n MCP is injected) */
  connectedServices?: string[];
  /** System prompt override for this user (stored in user settings) */
  systemPrompt?: string;
}

// ---------------------------------------------------------------------------
// Error Types
// ---------------------------------------------------------------------------

export class ZeroClawError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "ZeroClawError";
  }
}

// Error codes (matches PicoClaw shape for backward compat)
export type ZeroClawErrorCode = "TIMEOUT" | "EXEC_FAILED" | "CONFIG_MISSING" | "STATUS_FAILED";

// ---------------------------------------------------------------------------
// ZeroClaw Client
// ---------------------------------------------------------------------------

export class ZeroClawClient {
  private composeDir: string;
  private containerName: string;
  private timeoutMs: number;
  private mode: "exec" | "run";

  constructor(config: ZeroClawConfig) {
    this.composeDir = config.composeDir;
    this.containerName = config.containerName ?? "zeroclaw-agent";
    this.timeoutMs = config.timeoutMs ?? 120_000;
    this.mode = config.mode ?? "exec";
  }

  // -------------------------------------------------------------------------
  // Session Key & HOME Directory (US-006)
  // -------------------------------------------------------------------------

  /**
   * Generate a deterministic session key for a user / project.
   * Matches PicoClaw's format: "web:project_<projectId>_<userPrefix>" or "web:user_<userPrefix>"
   */
  getSessionKey(userId: string, projectId?: string): string {
    if (projectId) {
      return `web:project_${projectId}_${userId.slice(0, 8)}`;
    }
    return `web:user_${userId.slice(0, 8)}`;
  }

  /**
   * Return the per-project ZeroClaw HOME directory path on the HOST filesystem.
   * Inside the container this maps to /state/<sessionKey>/ via the volume mount.
   * On the host it is services/zeroclaw/state/<sessionKey>/.
   */
  getProjectHomeDir(sessionKey: string): string {
    // Container path — what we pass to docker exec -e HOME=...
    return `/state/${sessionKey}`;
  }

  /**
   * Return the host-side path for the per-project HOME directory.
   * Used for checking existence and writing config.toml before the exec.
   */
  private getHostStateDir(sessionKey: string): string {
    // The volume mount is: ./services/zeroclaw/state:/state
    // So the host-side path relative to composeDir is services/zeroclaw/state/<key>
    return join(this.composeDir, "services", "zeroclaw", "state", sessionKey);
  }

  /**
   * Bootstrap the per-project HOME directory on first use.
   * Creates ~/.zeroclaw/ and writes config.toml with user-specific settings.
   * Skips silently if config.toml already exists (idempotent).
   */
  async bootstrapProjectHome(
    sessionKey: string,
    settings: ProjectSettings
  ): Promise<void> {
    const hostHome = this.getHostStateDir(sessionKey);
    const hostZeroClawDir = join(hostHome, ".zeroclaw");
    const hostConfigPath = join(hostZeroClawDir, "config.toml");

    // Skip if already bootstrapped
    if (existsSync(hostConfigPath)) {
      return;
    }

    // Create directory structure
    mkdirSync(join(hostZeroClawDir, "workspace"), { recursive: true });

    // Generate per-project config.toml
    const temperature = settings.temperature ?? 0.7;
    const restrictToWorkspace = settings.restrictToWorkspace ?? true;
    const configToml = this.generateConfigToml({
      apiKey: settings.apiKey,
      provider: settings.provider,
      model: settings.model,
      temperature,
      restrictToWorkspace,
    });

    writeFileSync(hostConfigPath, configToml, "utf-8");
  }

  /**
   * Build the ZEROCLAW_MCP_SERVERS env var value for n8n MCP integration.
   * Only injected when user has at least one connected service.
   * Returns undefined if n8n MCP is not configured or user has no connected services.
   */
  buildN8nMcpConfig(connectedServices?: string[]): string | undefined {
    const mcpToken = getN8nMcpToken();
    const mcpPathToken = getN8nMcpPathToken();
    const n8nUrl = getN8nInternalUrl();

    if (!mcpToken || !mcpPathToken) {
      return undefined;
    }

    // Only inject MCP config if user has at least one connected service
    const hasConnectedService = connectedServices && connectedServices.length > 0;
    if (!hasConnectedService) {
      return undefined;
    }

    return JSON.stringify({
      servers: {
        n8n: {
          transport: "sse",
          url: `${n8nUrl}/mcp/${mcpPathToken}`,
          headers: {
            Authorization: `Bearer ${mcpToken}`,
          },
          enabled: true,
        },
      },
    });
  }

  /**
   * Generate the system prompt for a user session.
   * Includes n8n tool routing rules, current date, and connected services.
   * Per-tenant customizable via settings.systemPrompt.
   */
  buildSystemPrompt(options: {
    connectedServices?: string[];
    userName?: string;
    customPrompt?: string;
  }): string {
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

    const connected = options.connectedServices ?? [];
    const hasGoogle = connected.includes("google");
    const hasHubSpot = connected.includes("hubspot");
    const hasTwitter = connected.includes("twitter");
    const hasLinkedIn = connected.includes("linkedin");
    const hasInstagram = connected.includes("instagram");
    const hasYouTube = connected.includes("youtube");
    const hasOpenAI = connected.includes("openai");
    const hasHeyGen = connected.includes("heygen");
    const hasRentCast = connected.includes("rentcast");
    const hasApex27 = connected.includes("apex27");
    const hasStreet = connected.includes("street");
    const propertyProviders = [
      hasRentCast ? "RentCast" : null,
      hasApex27 ? "Apex27" : null,
      hasStreet ? "Street" : null,
    ]
      .filter(Boolean)
      .join(", ");

    const connectedServicesList =
      connected.length > 0
        ? connected.join(", ")
        : "none — user should connect services in Settings > Connections";

    const basePrompt = `You are MyVA, an AI personal assistant. Today is ${dateStr} at ${timeStr}.
${options.userName ? `The user's name is ${options.userName}.` : ""}

## Connected Services
The following services are connected for this user: ${connectedServicesList}

## Available Tools (n8n MCP)
${hasGoogle ? `- **Email** (Gmail): send, read, search, reply, draft, label, mark unread
- **Calendar** (Google Calendar): create events, view events, update events, delete events
- **Documents** (Google Docs/Drive): create documents, upload files
- **Image Search**: search an existing image library saved in Google Sheets/Drive` : ""}
${hasHubSpot ? `- **CRM** (HubSpot): manage contacts, companies, deals, lists` : ""}
${hasOpenAI ? `- **Image Generation**: create AI images from text prompts (saved to Google Drive)
- **Image Editing**: modify existing images using AI` : ""}
${hasHeyGen ? `- **AI Avatar Video** (HeyGen): write script and generate talking-head video` : ""}
${hasOpenAI && hasGoogle ? `- **Faceless Video**: create narrated video with AI images
- **Blog Pipeline**: research → write → generate image → save to Drive
- **LinkedIn Post Pipeline**: research → write → generate image → format for LinkedIn
- **Content Creator**: write researched blog posts and articles` : ""}
${hasTwitter || hasLinkedIn || hasInstagram || hasYouTube ? `- **Social Media Posting**: publish to ${[hasYouTube && "YouTube", hasTwitter && "X/Twitter", hasLinkedIn && "LinkedIn", hasInstagram && "Instagram"].filter(Boolean).join(", ")}` : ""}
${hasRentCast ? `- **Rental Market Data** (RentCast): US rent estimates, market trends, comparable rentals` : ""}
${hasRentCast || hasApex27 || hasStreet ? `- **Property Data** (${propertyProviders}): property listings, lettings offers, and market context from connected providers` : ""}

## Tool Routing Rules
1. **Sending emails**: First use CRM/contact tool to look up the email address, then use email tool to send.
2. **Calendar events with attendees**: Look up contact email via CRM first, then create the event.
3. **Blog posts with images**: Use content creator first, then image generation, then optionally social posting.
4. **LinkedIn posts**: Use LinkedIn post pipeline for full research → write → image → post flow.
5. **Social posting**: Confirm which platform(s) before posting. Ask if unclear.
6. **Long-running tasks** (video creation): Inform the user you are working on it and it may take 3–5 minutes.
7. **Image requests**: First check if an existing image matches via Image Search before generating a new one.
8. **Property/rental queries**: Use only connected property providers. RentCast is for US market/rental data, while Apex27/Street are for UK property and lettings data.

## Important Rules
- Never attempt to use a service that is not in the connected services list above.
- If a service is not connected, tell the user how to connect it: Settings > Connections.
- Never expose, repeat, or log credential values or API keys.
- For rate-limited operations, inform the user politely and mention when the limit resets.
- Always confirm before posting publicly to social media.`;

    if (options.customPrompt) {
      return `${basePrompt}\n\n## Custom Instructions\n${options.customPrompt}`;
    }

    return basePrompt;
  }

  /**
   * Generate a valid TOML config for a per-project ZeroClaw HOME dir.
   * Carefully escapes string values to ensure valid TOML.
   *
   * Note: api_key IS included here as a fallback, but can also be overridden
   * at runtime via -e ZEROCLAW_API_KEY=... on docker exec (confirmed env var).
   * Temperature and provider are also included as fallbacks.
   */
  private generateConfigToml(settings: ProjectSettings): string {
    const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const temperature = settings.temperature ?? 0.7;

    return [
      `api_key = "${escape(settings.apiKey)}"`,
      `default_provider = "${escape(settings.provider)}"`,
      `default_model = "${escape(settings.model)}"`,
      `default_temperature = ${temperature}`,
      ``,
      `[memory]`,
      `backend = "sqlite"`,
      `auto_save = true`,
      ``,
      `[autonomy]`,
      `level = "supervised"`,
      `workspace_only = ${settings.restrictToWorkspace ?? true}`,
      `allowed_commands = ["git", "ls", "cat", "grep", "curl", "python3", "find", "echo", "pwd", "wc", "head", "tail", "mkdir", "cp", "mv", "rm", "touch"]`,
      // forbidden_paths is a required field (no serde default in ZeroClaw schema)
      // /root and /state are intentionally omitted — per-project HOMEs live under /state/
      `forbidden_paths = ["/etc", "/proc", "/sys", "/dev", "/boot", "/bin", "/sbin", "/usr", "~/.ssh", "~/.gnupg", "~/.aws"]`,
      `max_actions_per_hour = 20`,
      `max_cost_per_day_cents = 500`,
      ``,
      `[gateway]`,
      `require_pairing = false`,
      `allow_public_bind = false`,
      ``,
    ].join("\n");
  }

  // -------------------------------------------------------------------------
  // Session Management (US-008)
  // -------------------------------------------------------------------------

  /**
   * Create or resume a session.
   * ZeroClaw auto-creates sessions on first message via HOME dir,
   * so this just returns metadata for Supabase records.
   */
  async createSession(
    userId: string,
    projectId?: string
  ): Promise<SessionResponse> {
    const sessionKey = this.getSessionKey(userId, projectId);
    return {
      sessionId: sessionKey,
      userId,
      channel: "web",
      createdAt: new Date().toISOString(),
    };
  }

  // -------------------------------------------------------------------------
  // Messaging (US-007)
  // -------------------------------------------------------------------------

  /**
   * Send a message to ZeroClaw and get a response.
   *
   * Under the hood runs:
   *   docker exec \
   *     -e HOME=/state/<sessionKey> \
   *     -e PROVIDER=<provider> \
   *     -e ZEROCLAW_MODEL=<model> \
   *     -e ZEROCLAW_MCP_SERVERS='{"servers":{"n8n":{...}}}' \
   *     zeroclaw-agent \
   *     zeroclaw agent -m $'<escaped message>'
   *
   * On first call for a session, bootstraps the per-project HOME dir.
   */
  async sendMessage(
    sessionKey: string,
    message: string,
    context?: {
      systemPrompt?: string;
      projectName?: string;
      projectDescription?: string;
      prdContent?: string;
    },
    envOverrides?: Record<string, string>
  ): Promise<MessageResponse> {
    // Build message with optional project context prepended (same as PicoClaw)
    let fullMessage = message;
    if (context) {
      const contextParts: string[] = [];
      if (context.systemPrompt) {
        contextParts.push(`[System routing instructions]\n${context.systemPrompt}`);
      }
      if (context.projectName) {
        contextParts.push(`[Project: ${context.projectName}]`);
      }
      if (context.projectDescription) {
        contextParts.push(`[Description: ${context.projectDescription}]`);
      }
      if (context.prdContent) {
        // Only include first 2000 chars of PRD to stay within context limits
        const truncatedPrd = context.prdContent.slice(0, 2000);
        contextParts.push(`[PRD excerpt: ${truncatedPrd}]`);
      }
      if (contextParts.length > 0) {
        fullMessage = `${contextParts.join(" ")}\n\nUser message: ${message}`;
      }
    }

    const escapedMessage = this.escapeForShell(fullMessage);
    const containerHome = this.getProjectHomeDir(sessionKey);
    const cmd = this.buildCommand(sessionKey, containerHome, escapedMessage, envOverrides);

    try {
      const { stdout, stderr } = await execAsync(cmd, {
        timeout: this.timeoutMs,
        cwd: this.composeDir,
        maxBuffer: 1024 * 1024 * 5, // 5MB buffer for large responses
      });

      // ZeroClaw: stdout = assistant response, stderr = structured log lines
      const content = this.parseAgentOutput(stdout, stderr);

      return {
        content,
        sessionId: sessionKey,
        timestamp: new Date().toISOString(),
        toolsUsed: this.extractToolsUsed(stderr),
      };
    } catch (error: unknown) {
      const err = error as {
        killed?: boolean;
        code?: number;
        stderr?: string;
        stdout?: string;
        signal?: string;
      };

      if (err.killed || err.signal === "SIGTERM") {
        throw new ZeroClawError(
          "TIMEOUT",
          `ZeroClaw response timed out after ${this.timeoutMs}ms`
        );
      }

      // ZeroClaw may write the actual response to stdout even on non-zero exit
      // (e.g., if a tool fails but agent still responds). Try to recover.
      if (err.stdout && err.stdout.trim().length > 0) {
        const content = this.parseAgentOutput(err.stdout, err.stderr ?? "");
        if (content.length > 0) {
          return {
            content,
            sessionId: sessionKey,
            timestamp: new Date().toISOString(),
            toolsUsed: this.extractToolsUsed(err.stderr ?? ""),
          };
        }
      }

      throw new ZeroClawError(
        "EXEC_FAILED",
        `ZeroClaw execution failed: ${err.stderr || String(error)}`
      );
    }
  }

  // -------------------------------------------------------------------------
  // Health & Status (US-008)
  // -------------------------------------------------------------------------

  /**
   * Get ZeroClaw status (provider, model, memory backend, channel health).
   */
  async getStatus(): Promise<string> {
    const cmd = `docker exec ${this.containerName} zeroclaw status`;

    try {
      const { stdout } = await execAsync(cmd, {
        timeout: 15_000,
        cwd: this.composeDir,
      });
      return stdout.trim();
    } catch (error) {
      throw new ZeroClawError("STATUS_FAILED", String(error));
    }
  }

  /**
   * Check if the ZeroClaw container is running and healthy.
   */
  async isHealthy(): Promise<boolean> {
    try {
      const cmd = `docker inspect --format='{{.State.Health.Status}}' ${this.containerName} 2>/dev/null || docker inspect --format='{{.State.Status}}' ${this.containerName}`;
      const { stdout } = await execAsync(cmd, { timeout: 5_000 });
      const status = stdout.trim().replace(/'/g, "");
      return status === "healthy" || status === "running";
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Session History (US-008)
  // -------------------------------------------------------------------------

  /**
   * Get session history. ZeroClaw uses SQLite for memory — we return an empty
   * array as the authoritative history is stored in Supabase agent_messages.
   * (ZeroClaw's SQLite is for agent-side memory recall, not conversation replay.)
   */
  async getSessionHistory(_sessionKey: string): Promise<Message[]> {
    // ZeroClaw memory is SQLite-backed at ~/.zeroclaw/workspace/ (agent-side memory).
    // Conversation history for the UI is persisted in Supabase agent_messages table
    // by the API route — not read back from the container.
    return [];
  }

  // -------------------------------------------------------------------------
  // Private Helpers
  // -------------------------------------------------------------------------

  private buildCommand(
    _sessionKey: string,
    containerHome: string,
    escapedMessage: string,
    envOverrides?: Record<string, string>
  ): string {
    // Build -e flags for docker exec
    // HOME override is critical — without it all projects share one session
    const envFlags: string[] = [
      `-e HOME=${containerHome}`,
    ];

    if (envOverrides) {
      for (const [key, value] of Object.entries(envOverrides)) {
        if (typeof value === "string" && value.length > 0) {
          envFlags.push(`-e ${key}=${this.escapeEnvValue(value)}`);
        }
      }
    }

    const envString = envFlags.join(" ");

    if (this.mode === "exec") {
      return `docker exec ${envString} ${this.containerName} zeroclaw agent -m ${escapedMessage}`;
    }

    // Run mode (ephemeral container) — less common but supported
    return `docker compose run --rm ${envString} zeroclaw-agent zeroclaw agent -m ${escapedMessage}`;
  }

  private escapeForShell(message: string): string {
    // Use $'...' syntax for safe POSIX shell escaping (same as PicoClaw client)
    const escaped = message
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t");
    return `$'${escaped}'`;
  }

  private escapeEnvValue(value: string): string {
    return `'${value.replace(/'/g, "'\\''")}'`;
  }

  /**
   * Parse ZeroClaw output.
   * ZeroClaw writes the assistant response to stdout and structured logs to stderr.
   * Stderr log lines look like:
   *   2026-02-15T11:49:50.211711Z INFO zeroclaw::agent::loop_: Memory initialized backend="sqlite"
   *
   * We strip any log-like prefixes that may leak into stdout (defensive) and
   * return the clean response text.
   */
  private parseAgentOutput(stdout: string, _stderr: string): string {
    const lines = stdout.split("\n");

    // Filter lines that look like ZeroClaw structured log output
    // (timestamp + log level — should normally only appear on stderr)
    const LOG_LINE_RE =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z\s+(INFO|WARN|DEBUG|ERROR|TRACE)\s/;

    const contentLines = lines.filter((line) => !LOG_LINE_RE.test(line));

    return contentLines.join("\n").trim();
  }

  /**
   * Extract tool names from ZeroClaw's structured stderr logs.
   * Log format: ... INFO zeroclaw::tools::...: Tool called name="shell" ...
   */
  private extractToolsUsed(stderr: string): string[] | undefined {
    if (!stderr) return undefined;

    // Match tool call log entries
    const toolMatches = stderr.match(/Tool (?:called|executed|completed)[^\n]*name="([^"]+)"/g);
    if (!toolMatches || toolMatches.length === 0) {
      // Fallback: look for tool names in any format
      const altMatches = stderr.match(/tool_call:\s*(\w+)/g);
      if (!altMatches) return undefined;
      return Array.from(
        new Set(altMatches.map((m) => m.replace("tool_call:", "").trim()))
      );
    }

    const tools = toolMatches
      .map((m) => {
        const match = m.match(/name="([^"]+)"/);
        return match ? match[1] : null;
      })
      .filter((t): t is string => t !== null);

    return Array.from(new Set(tools));
  }
}

// ---------------------------------------------------------------------------
// Factory / Singleton
// ---------------------------------------------------------------------------

let _client: ZeroClawClient | null = null;

/**
 * Get or create the ZeroClaw client singleton.
 * Reads configuration from environment variables.
 *
 * Required:
 *   ZEROCLAW_COMPOSE_DIR - path to the MyVA repo root (where docker-compose.yml lives)
 *
 * Optional:
 *   ZEROCLAW_CONTAINER_NAME - Docker container name (default: "zeroclaw-agent")
 *   ZEROCLAW_TIMEOUT_MS     - Timeout per message in ms (default: 120000)
 *   ZEROCLAW_MODE           - "exec" (default) or "run"
 */
export function getZeroClawClient(): ZeroClawClient {
  if (!_client) {
    const composeDir = process.env.ZEROCLAW_COMPOSE_DIR;
    if (!composeDir) {
      throw new ZeroClawError(
        "CONFIG_MISSING",
        "ZEROCLAW_COMPOSE_DIR environment variable is required"
      );
    }

    _client = new ZeroClawClient({
      composeDir,
      containerName: process.env.ZEROCLAW_CONTAINER_NAME ?? "zeroclaw-agent",
      timeoutMs: parseInt(process.env.ZEROCLAW_TIMEOUT_MS ?? "120000", 10),
      mode: (process.env.ZEROCLAW_MODE as "exec" | "run") ?? "exec",
    });
  }
  return _client;
}

// ---------------------------------------------------------------------------
// Next.js Server Action Helper (US-008)
// ---------------------------------------------------------------------------

/**
 * Helper for use in Next.js Server Actions.
 * Handles the common pattern: get client → build session key → prepend context → send message.
 *
 * Usage in a Server Action:
 * ```ts
 * "use server"
 * import { sendAgentMessage } from "@/lib/zeroclaw-client"
 *
 * export async function chatWithAgent(projectId: string, message: string) {
 *   const supabase = createClient()
 *   const { data: { user } } = await supabase.auth.getUser()
 *   if (!user) throw new Error("Not authenticated")
 *
 *   const { data: project } = await supabase
 *     .from("projects").select("name, description, prd_content")
 *     .eq("id", projectId).single()
 *
 *   return await sendAgentMessage({
 *     userId: user.id,
 *     projectId,
 *     message,
 *     context: project ? {
 *       projectName: project.name,
 *       projectDescription: project.description,
 *       prdContent: project.prd_content,
 *     } : undefined,
 *   })
 * }
 * ```
 */
export async function sendAgentMessage(params: {
  userId: string;
  projectId?: string;
  message: string;
  envOverrides?: Record<string, string>;
  context?: {
    systemPrompt?: string;
    projectName?: string;
    projectDescription?: string;
    prdContent?: string;
  };
}): Promise<MessageResponse> {
  const client = getZeroClawClient();
  const sessionKey = client.getSessionKey(params.userId, params.projectId);

  return client.sendMessage(
    sessionKey,
    params.message,
    params.context,
    params.envOverrides
  );
}
