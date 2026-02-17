import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { token } = (await request.json()) as { token?: string };
    if (!token?.trim()) return failure("Telegram bot token is required");

    const response = await fetchWithTimeout(`https://api.telegram.org/bot${token.trim()}/getMe`, {
      method: "GET",
    });
    const data = await response.json();

    if (!response.ok || !data?.ok) {
      return failure("Invalid Telegram token or Telegram API unavailable.");
    }

    return success("Telegram connection successful!", { botName: data?.result?.username || "Unknown" });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test Telegram credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
