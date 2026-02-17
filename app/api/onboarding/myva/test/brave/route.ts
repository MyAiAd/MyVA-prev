import { NextRequest } from "next/server";
import { failure, fetchWithTimeout, isAbortError, success } from "../../_shared";

export async function POST(request: NextRequest) {
  try {
    const { apiKey } = (await request.json()) as { apiKey?: string };
    if (!apiKey?.trim()) return failure("Brave API key is required");

    const response = await fetchWithTimeout("https://api.search.brave.com/res/v1/web/search?q=myva&count=3", {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey.trim(),
      },
    });

    if (!response.ok) {
      if (response.status === 401) return failure("Invalid Brave API key.");
      if (response.status === 429) return failure("Brave rate limit exceeded.");
      return failure(`Brave API error (${response.status}).`);
    }

    const data = await response.json();
    const resultCount = data?.web?.results?.length || 0;
    return success("Brave connection successful!", { resultCount });
  } catch (error) {
    if (isAbortError(error)) return failure("Connection timeout. Please try again.");
    return failure("Failed to test Brave credentials.", 500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
