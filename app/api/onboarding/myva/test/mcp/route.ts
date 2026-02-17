import { NextRequest } from "next/server";
import { promisify } from "util";
import { exec } from "child_process";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

const execAsync = promisify(exec);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      transport?: "stdio" | "http";
      command?: string;
      url?: string;
    };

    if (!body.transport) return failure("MCP transport is required");

    if (body.transport === "http") {
      if (!body.url?.trim()) return failure("HTTP MCP server URL is required");
      try {
        const response = await fetchWithTimeout(body.url.trim(), { method: "GET" });
        if (!response.ok) return failure(`MCP server returned ${response.status}`);
        return success("MCP HTTP server is reachable");
      } catch (error) {
        if (isAbortError(error)) return failure("MCP HTTP test timed out");
        return failure("Could not reach MCP HTTP server", 500);
      }
    }

    if (!body.command?.trim()) return failure("stdio MCP command is required");
    try {
      // Connectivity smoke test: command resolves and can return version/help.
      const { stdout, stderr } = await execAsync(`${body.command.trim()} --version`, {
        timeout: 10_000,
        maxBuffer: 1024 * 1024,
      });
      return success("MCP stdio command is executable", {
        output: (stdout || stderr || "").slice(0, 200),
      });
    } catch {
      return failure("Could not execute MCP stdio command. Verify command and PATH.");
    }
  } catch (error) {
    return failure(error instanceof Error ? error.message : "MCP test failed", 500);
  }
}
