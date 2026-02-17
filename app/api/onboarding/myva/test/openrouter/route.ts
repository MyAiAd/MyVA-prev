import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { apiKey } = (await request.json()) as { apiKey?: string };
    if (!apiKey?.trim()) return failure("API key is required");

    const response = await fetchWithTimeout("https://openrouter.ai/api/v1/models", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
        "X-Title": "MyVA",
      },
    });

    if (!response.ok) {
      if (response.status === 401) return failure("Invalid API key. Please check and try again.");
      if (response.status === 429) return failure("Rate limit exceeded. Try again in a moment.");
      return failure(`OpenRouter API error (${response.status}).`);
    }

    const data = await response.json();
    return success("Connection successful!", { modelCount: data?.data?.length || 0 });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Network error. Please check your connection.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
