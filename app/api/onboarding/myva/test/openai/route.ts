import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { apiKey, baseUrl } = (await request.json()) as { apiKey?: string; baseUrl?: string };
    if (!apiKey?.trim()) return failure("API key is required");

    const response = await fetchWithTimeout(
      `${baseUrl?.trim() || "https://api.openai.com/v1"}/models`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      if (response.status === 401) return failure("Invalid OpenAI API key.");
      if (response.status === 429) return failure("OpenAI rate limit exceeded.");
      return failure(`OpenAI API error (${response.status}).`);
    }

    const data = await response.json();
    return success("OpenAI connection successful!", { modelCount: data?.data?.length || 0 });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test OpenAI credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
