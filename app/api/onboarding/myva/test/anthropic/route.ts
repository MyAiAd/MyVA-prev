import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { apiKey } = (await request.json()) as { apiKey?: string };
    if (!apiKey?.trim()) return failure("API key is required");

    const response = await fetchWithTimeout("https://api.anthropic.com/v1/models", {
      method: "GET",
      headers: {
        "x-api-key": apiKey.trim(),
        "anthropic-version": "2023-06-01",
      },
    });

    if (!response.ok) {
      if (response.status === 401) return failure("Invalid Anthropic API key.");
      if (response.status === 429) return failure("Anthropic rate limit exceeded.");
      return failure(`Anthropic API error (${response.status}).`);
    }

    const data = await response.json();
    return success("Anthropic connection successful!", { modelCount: data?.data?.length || 0 });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test Anthropic credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
