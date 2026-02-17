import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { token } = (await request.json()) as { token?: string };
    if (!token?.trim()) return failure("Slack bot token is required");

    const response = await fetchWithTimeout("https://slack.com/api/auth.test", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "",
    });

    const data = await response.json();
    if (!response.ok || !data?.ok) {
      return failure(data?.error ? `Slack validation failed: ${data.error}` : "Invalid Slack token.");
    }

    return success("Slack connection successful!", {
      team: data?.team,
      user: data?.user,
    });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test Slack credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
