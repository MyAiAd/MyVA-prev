import { NextResponse } from "next/server";
import { coerceMyVASettings } from "@/lib/myva-onboarding";
import { requireUser } from "../_shared";

export async function GET() {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const { data: profile } = await supabase.from("profiles").select("settings").eq("id", user.id).single();
    const myva = coerceMyVASettings(profile?.settings?.myva || {});

    const exported = {
      version: "1.0",
      myva_version: "1.0",
      exported_at: new Date().toISOString(),
      myva: {
        ...myva,
        agents: {
          ...myva.agents,
          providers: myva.agents.providers.map((provider) => ({
            ...provider,
            api_key: "REDACTED",
          })),
        },
        web_tools: {
          ...myva.web_tools,
          brave_api_key: "REDACTED",
        },
        channels: {
          ...myva.channels,
          telegram_token: "REDACTED",
          discord_token: "REDACTED",
          slack_bot_token: "REDACTED",
        },
        mcp: {
          servers: myva.mcp.servers.map((server) => ({
            ...server,
            env_values: Object.fromEntries((server.env_vars || []).map((name) => [name, "REDACTED"])),
          })),
        },
      },
    };

    return NextResponse.json(exported);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to export configuration" },
      { status: 500 }
    );
  }
}
