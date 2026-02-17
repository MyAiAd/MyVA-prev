/**
 * PicoClaw Gateway Client for Next.js (US-084)
 *
 * Architecture Note:
 * PicoClaw's gateway mode is a channel-based system (Telegram, Discord, etc.)
 * It does NOT expose a REST API for programmatic chat like OpenClaw does.
 *
 * Integration approach:
 * 1. PRIMARY: Docker exec into the PicoClaw container and run `picoclaw agent -m "message"`
 *    This uses PicoClaw's direct agent mode with session persistence via workspace volume.
 * 2. FALLBACK: If PicoClaw adds HTTP API in future versions, the client is structured to swap.
 *
 * Session isolation:
 * Each MyVA user gets their own session key (e.g., "web:user_{userId}").
 * PicoClaw stores sessions as JSON files in workspace/sessions/{sessionKey}.json.
 * The workspace is bind-mounted so sessions persist across container restarts.
 *
 * How PicoClaw extensibility works (NOT MCP):
 * - Tools: Built-in Go functions (ReadFile, WriteFile, Exec, WebSearch, etc.)
 * - Skills: Markdown files in workspace/skills/ that the agent reads at context time.
 *   To add Ralphy integration, drop a SKILL.md in the skills folder describing
 *   how to queue and manage build jobs. PicoClaw will use Exec tool to run scripts.
 */

import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PicoClawConfig {
  /** Docker Compose project directory where picoclaw service lives */
  composeDir: string;
  /** Docker Compose service name (default: "picoclaw-gateway") */
  serviceName?: string;
  /** Docker Compose project name if custom (optional) */
  projectName?: string;
  /** Max execution time per message in ms (default: 120000 = 2 min) */
  timeoutMs?: number;
  /** Whether to use docker exec (into running gateway) or docker compose run (ephemeral) */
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

export interface Skill {
  name: string;
  path: string;
  hasSkillMd: boolean;
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class PicoClawClient {
  private composeDir: string;
  private serviceName: string;
  private projectName?: string;
  private timeoutMs: number;
  private mode: "exec" | "run";

  constructor(config: PicoClawConfig) {
    this.composeDir = config.composeDir;
    this.serviceName = config.serviceName ?? "picoclaw-gateway";
    this.projectName = config.projectName;
    this.timeoutMs = config.timeoutMs ?? 120_000;
    this.mode = config.mode ?? "exec";
  }

  // -------------------------------------------------------------------------
  // Session Management
  // -------------------------------------------------------------------------

  /**
   * Generate a deterministic session key for a user.
   * PicoClaw uses session keys like "cli:default", "telegram:{chatId}", etc.
   * For web UI, we use "web:user_{userId}" or "web:project_{projectId}".
   */
  getSessionKey(userId: string, projectId?: string): string {
    if (projectId) {
      return `web:project_${projectId}_${userId.slice(0, 8)}`;
    }
    return `web:user_${userId.slice(0, 8)}`;
  }

  /**
   * Create or resume a session. PicoClaw auto-creates sessions on first message,
   * so this just returns the session metadata for our Supabase records.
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
  // Messaging
  // -------------------------------------------------------------------------

  /**
   * Send a message to PicoClaw and get a response.
   *
   * Under the hood this runs:
   *   docker exec picoclaw-gateway picoclaw agent -m "message" --session "web:user_xxx"
   *
   * Or in "run" mode:
   *   docker compose run --rm picoclaw-agent -m "message"
   */
  async sendMessage(
    sessionKey: string,
    message: string,
    context?: { projectName?: string; projectDescription?: string; prdContent?: string },
    envOverrides?: Record<string, string>
  ): Promise<MessageResponse> {
    // Build the message with optional project context prepended
    let fullMessage = message;
    if (context) {
      const contextParts: string[] = [];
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
    const cmd = this.buildCommand(sessionKey, escapedMessage, envOverrides);

    try {
      const { stdout, stderr } = await execAsync(cmd, {
        timeout: this.timeoutMs,
        cwd: this.composeDir,
        maxBuffer: 1024 * 1024 * 5, // 5MB buffer for large responses
      });

      // PicoClaw outputs the response to stdout
      // stderr may contain debug/info logs — we ignore those
      const content = this.parseAgentOutput(stdout);

      return {
        content,
        sessionId: sessionKey,
        timestamp: new Date().toISOString(),
        toolsUsed: this.extractToolsUsed(stderr),
      };
    } catch (error: unknown) {
      const err = error as { killed?: boolean; code?: number; stderr?: string };
      if (err.killed) {
        throw new PicoClawError(
          "TIMEOUT",
          `PicoClaw response timed out after ${this.timeoutMs}ms`
        );
      }
      throw new PicoClawError(
        "EXEC_FAILED",
        `PicoClaw execution failed: ${err.stderr || String(error)}`
      );
    }
  }

  // -------------------------------------------------------------------------
  // Skills
  // -------------------------------------------------------------------------

  /**
   * List available skills by reading the workspace/skills directory.
   */
  async listSkills(): Promise<Skill[]> {
    try {
      const cmd =
        this.mode === "exec"
          ? `docker exec ${this.serviceName} ls -1 /root/.picoclaw/workspace/skills/ 2>/dev/null || echo ""`
          : `docker compose ${this.projectFlag()}run --rm picoclaw-agent ls -1 /root/.picoclaw/workspace/skills/ 2>/dev/null || echo ""`;

      const { stdout } = await execAsync(cmd, {
        timeout: 10_000,
        cwd: this.composeDir,
      });

      const dirs = stdout
        .trim()
        .split("\n")
        .filter((d) => d.length > 0);

      return dirs.map((name) => ({
        name,
        path: `/root/.picoclaw/workspace/skills/${name}`,
        hasSkillMd: true, // PicoClaw only recognizes dirs with SKILL.md
      }));
    } catch {
      return [];
    }
  }

  /**
   * Install a skill from a GitHub repo.
   * Uses PicoClaw's built-in skill management.
   */
  async installSkill(repoUrl: string): Promise<string> {
    const cmd =
      this.mode === "exec"
        ? `docker exec ${this.serviceName} picoclaw skills install ${repoUrl}`
        : `docker compose ${this.projectFlag()}run --rm picoclaw-agent skills install ${repoUrl}`;

    const { stdout } = await execAsync(cmd, {
      timeout: 30_000,
      cwd: this.composeDir,
    });

    return stdout.trim();
  }

  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------

  /**
   * Check if PicoClaw container is running and healthy.
   */
  async isHealthy(): Promise<boolean> {
    try {
      const cmd = `docker inspect --format='{{.State.Health.Status}}' ${this.serviceName} 2>/dev/null || docker inspect --format='{{.State.Status}}' ${this.serviceName}`;
      const { stdout } = await execAsync(cmd, { timeout: 5_000 });
      const status = stdout.trim();
      return status === "healthy" || status === "running";
    } catch {
      return false;
    }
  }

  /**
   * Get PicoClaw status (config, providers, tools).
   */
  async getStatus(): Promise<string> {
    const cmd =
      this.mode === "exec"
        ? `docker exec ${this.serviceName} picoclaw status`
        : `docker compose ${this.projectFlag()}run --rm picoclaw-agent status`;

    try {
      const { stdout } = await execAsync(cmd, {
        timeout: 10_000,
        cwd: this.composeDir,
      });
      return stdout.trim();
    } catch (error) {
      throw new PicoClawError("STATUS_FAILED", String(error));
    }
  }

  // -------------------------------------------------------------------------
  // Session History
  // -------------------------------------------------------------------------

  /**
   * Get session history by reading PicoClaw's session file.
   * Sessions are stored as JSON at workspace/sessions/{sessionKey}.json
   */
  async getSessionHistory(sessionKey: string): Promise<Message[]> {
    try {
      const safeKey = sessionKey.replace(/[^a-zA-Z0-9_:-]/g, "");
      const cmd =
        this.mode === "exec"
          ? `docker exec ${this.serviceName} cat /root/.picoclaw/workspace/sessions/${safeKey}.json 2>/dev/null || echo "[]"`
          : `docker compose ${this.projectFlag()}run --rm picoclaw-agent cat /root/.picoclaw/workspace/sessions/${safeKey}.json 2>/dev/null || echo "[]"`;

      const { stdout } = await execAsync(cmd, {
        timeout: 10_000,
        cwd: this.composeDir,
      });

      const data = JSON.parse(stdout.trim());

      // PicoClaw session format: array of {role, content, ...}
      if (Array.isArray(data)) {
        return data.map((msg: Record<string, string>, i: number) => ({
          id: `${sessionKey}-${i}`,
          sessionId: sessionKey,
          role: msg.role === "assistant" ? "agent" : (msg.role as "user" | "system"),
          content: msg.content || "",
          createdAt: msg.timestamp || new Date().toISOString(),
        }));
      }

      // Some PicoClaw versions use {messages: [...]}
      if (data.messages && Array.isArray(data.messages)) {
        return data.messages.map((msg: Record<string, string>, i: number) => ({
          id: `${sessionKey}-${i}`,
          sessionId: sessionKey,
          role: msg.role === "assistant" ? "agent" : (msg.role as "user" | "system"),
          content: msg.content || "",
          createdAt: msg.timestamp || new Date().toISOString(),
        }));
      }

      return [];
    } catch {
      return [];
    }
  }

  // -------------------------------------------------------------------------
  // Private Helpers
  // -------------------------------------------------------------------------

  private buildCommand(
    sessionKey: string,
    escapedMessage: string,
    envOverrides?: Record<string, string>
  ): string {
    const safeSession = sessionKey.replace(/[^a-zA-Z0-9_:-]/g, "");
    const envPrefix = envOverrides
      ? Object.entries(envOverrides)
          .filter(([, value]) => typeof value === "string" && value.length > 0)
          .map(([key, value]) => `${key}=${this.escapeEnvValue(value)}`)
          .join(" ")
      : "";
    const envCommand = envPrefix ? `env ${envPrefix} ` : "";

    if (this.mode === "exec") {
      // Exec into the running gateway container
      // The gateway container has the picoclaw binary available
      return `docker exec ${this.serviceName} ${envCommand}picoclaw agent -m ${escapedMessage} --session "${safeSession}"`;
    }

    // Run an ephemeral agent container. Keep legacy shape for compatibility.
    // Most production usage is exec mode where env overrides are injected.
    return `docker compose ${this.projectFlag()}run --rm picoclaw-agent -m ${escapedMessage}`;
  }

  private projectFlag(): string {
    return this.projectName ? `-p ${this.projectName} ` : "";
  }

  private escapeForShell(message: string): string {
    // Use $'...' syntax for safe shell escaping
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

  private parseAgentOutput(stdout: string): string {
    // PicoClaw agent mode outputs the response directly to stdout.
    // There may be a logo/header line ("🦞 ...") — strip it.
    const lines = stdout.split("\n");
    const contentLines = lines.filter(
      (line) =>
        !line.startsWith("🦞") &&
        !line.startsWith("🦐") &&
        !line.match(/^\s*picoclaw/i) &&
        !line.match(/^Loading/)
    );
    return contentLines.join("\n").trim();
  }

  private extractToolsUsed(stderr: string): string[] | undefined {
    // PicoClaw logs tool usage to stderr in debug mode
    // Format: [DEBUG] tool_call: ToolName(...)
    const toolMatches = stderr.match(/tool_call:\s*(\w+)/g);
    if (!toolMatches) return undefined;
    return Array.from(new Set(toolMatches.map((m) => m.replace("tool_call:", "").trim())));
  }
}

// ---------------------------------------------------------------------------
// Error Types
// ---------------------------------------------------------------------------

export class PicoClawError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "PicoClawError";
  }
}

// ---------------------------------------------------------------------------
// Factory / Singleton
// ---------------------------------------------------------------------------

let _client: PicoClawClient | null = null;

/**
 * Get or create the PicoClaw client singleton.
 * Uses environment variables for configuration.
 *
 * Required env vars:
 *   PICOCLAW_COMPOSE_DIR - path to the directory containing docker-compose.yml
 *                          with picoclaw service (e.g., "/srv/MyVA/services/picoclaw")
 *
 * Optional env vars:
 *   PICOCLAW_SERVICE_NAME - Docker container/service name (default: "picoclaw-gateway")
 *   PICOCLAW_PROJECT_NAME - Docker Compose project name
 *   PICOCLAW_TIMEOUT_MS   - Timeout per message in ms (default: 120000)
 *   PICOCLAW_MODE          - "exec" (into running container) or "run" (ephemeral)
 */
export function getPicoClawClient(): PicoClawClient {
  if (!_client) {
    const composeDir = process.env.PICOCLAW_COMPOSE_DIR;
    if (!composeDir) {
      throw new PicoClawError(
        "CONFIG_MISSING",
        "PICOCLAW_COMPOSE_DIR environment variable is required"
      );
    }

    _client = new PicoClawClient({
      composeDir,
      serviceName: process.env.PICOCLAW_SERVICE_NAME || "picoclaw-gateway",
      projectName: process.env.PICOCLAW_PROJECT_NAME,
      timeoutMs: parseInt(process.env.PICOCLAW_TIMEOUT_MS || "120000", 10),
      mode: (process.env.PICOCLAW_MODE as "exec" | "run") || "exec",
    });
  }
  return _client;
}

// ---------------------------------------------------------------------------
// Next.js Server Action Helpers
// ---------------------------------------------------------------------------

/**
 * Helper for use in Next.js Server Actions.
 * Handles the common pattern of: get client → build session key → send message → persist to Supabase.
 *
 * Example usage in a server action:
 *
 * ```ts
 * "use server"
 * import { sendAgentMessage } from "@/lib/picoclaw-client"
 * import { createClient } from "@/lib/supabase/server"
 *
 * export async function chatWithAgent(projectId: string, message: string) {
 *   const supabase = createClient()
 *   const { data: { user } } = await supabase.auth.getUser()
 *   if (!user) throw new Error("Not authenticated")
 *
 *   // Get project context
 *   const { data: project } = await supabase
 *     .from("projects")
 *     .select("name, description, prd_content")
 *     .eq("id", projectId)
 *     .single()
 *
 *   const response = await sendAgentMessage({
 *     userId: user.id,
 *     projectId,
 *     message,
 *     context: project ? {
 *       projectName: project.name,
 *       projectDescription: project.description,
 *       prdContent: project.prd_content,
 *     } : undefined,
 *   })
 *
 *   // Persist to agent_messages table
 *   await supabase.from("agent_messages").insert([
 *     { session_id: response.sessionId, role: "user", content: message },
 *     { session_id: response.sessionId, role: "agent", content: response.content },
 *   ])
 *
 *   return response
 * }
 * ```
 */
export async function sendAgentMessage(params: {
  userId: string;
  projectId?: string;
  message: string;
  envOverrides?: Record<string, string>;
  context?: {
    projectName?: string;
    projectDescription?: string;
    prdContent?: string;
  };
}): Promise<MessageResponse> {
  const client = getPicoClawClient();
  const sessionKey = client.getSessionKey(params.userId, params.projectId);

  return client.sendMessage(sessionKey, params.message, params.context, params.envOverrides);
}
