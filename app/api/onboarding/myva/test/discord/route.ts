import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { token } = (await request.json()) as { token?: string };
    if (!token?.trim()) return failure("Discord bot token is required");

    const response = await fetchWithTimeout("https://discord.com/api/v10/users/@me", {
      method: "GET",
      headers: {
        Authorization: `Bot ${token.trim()}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401) return failure("Invalid Discord bot token.");
      return failure(`Discord API error (${response.status}).`);
    }

    const data = await response.json();
    return success("Discord connection successful!", { botId: data?.id, botName: data?.username });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test Discord credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
