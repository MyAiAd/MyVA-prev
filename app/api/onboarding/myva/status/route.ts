import { NextResponse } from "next/server";
import { channelKey, coerceMyVASettings, mcpEnvKey, providerKey, toolKey } from "@/lib/myva-onboarding";
import { requireUser } from "../_shared";

export async function GET() {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const { data: profile } = await supabase.from("profiles").select("settings").eq("id", user.id).single();
    const myva = coerceMyVASettings(profile?.settings?.myva || {});
    const onboarded = !!myva.onboarded_at;

    const keys = [
      providerKey("openrouter"),
      providerKey("openai"),
      providerKey("anthropic"),
      toolKey("brave"),
      channelKey("telegram"),
      channelKey("discord"),
      channelKey("slack"),
      ...myva.agents.providers.map((provider) => providerKey(provider.name)),
      ...myva.mcp.servers.flatMap((server) => (server.env_vars || []).map((name) => mcpEnvKey(server.name, name))),
    ];

    const uniqueKeys = Array.from(new Set(keys));
    const secretPairs = await Promise.all(
      uniqueKeys.map(async (keyName) => {
        const { data } = await supabase.rpc("has_api_key", {
          p_user_id: user.id,
          p_key_name: keyName,
        });
        return [keyName, data === true] as const;
      })
    );

    const secrets = Object.fromEntries(secretPairs);
    return NextResponse.json({
      onboarded,
      quick_start: !!myva.quick_start,
      secrets,
      settings: myva,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to get status" },
      { status: 500 }
    );
  }
}
