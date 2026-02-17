import { NextRequest, NextResponse } from "next/server";
import { coerceMyVASettings, DEFAULT_MYVA_SETTINGS, MyVASettings } from "@/lib/myva-onboarding";
import { requireUser } from "../_shared";

function validateImportPayload(value: any): { ok: boolean; message?: string } {
  if (!value || typeof value !== "object") return { ok: false, message: "Invalid JSON payload" };
  if (!value.myva || typeof value.myva !== "object") return { ok: false, message: "Missing myva object" };
  return { ok: true };
}

function mergeConfig(existing: MyVASettings, incomingRaw: unknown): MyVASettings {
  const incoming = coerceMyVASettings(incomingRaw);
  return {
    ...existing,
    ...incoming,
    enabled_sections: { ...existing.enabled_sections, ...incoming.enabled_sections },
    agents: {
      defaults: { ...existing.agents.defaults, ...incoming.agents.defaults },
      providers: incoming.agents.providers.length > 0 ? incoming.agents.providers : existing.agents.providers,
    },
    web_tools: {
      brave: { ...existing.web_tools.brave, ...incoming.web_tools.brave },
      duckduckgo: { ...existing.web_tools.duckduckgo, ...incoming.web_tools.duckduckgo },
    },
    channels: {
      telegram: { ...existing.channels.telegram, ...incoming.channels.telegram },
      discord: { ...existing.channels.discord, ...incoming.channels.discord },
      slack: { ...existing.channels.slack, ...incoming.channels.slack },
      email: { ...existing.channels.email, ...incoming.channels.email },
    },
    mcp: {
      servers: incoming.mcp.servers.length > 0 ? incoming.mcp.servers : existing.mcp.servers,
    },
  };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const body = await request.json();
    const { config, confirm } = body as { config: any; confirm?: boolean };

    const validated = validateImportPayload(config);
    if (!validated.ok) {
      return NextResponse.json({ success: false, message: validated.message }, { status: 400 });
    }

    const { data: profile } = await supabase.from("profiles").select("settings").eq("id", user.id).single();
    const existing = coerceMyVASettings(profile?.settings?.myva || DEFAULT_MYVA_SETTINGS);
    const merged = mergeConfig(existing, config.myva);

    const preview = {
      providers: merged.agents.providers.length,
      web_tools: [merged.web_tools.brave.enabled, merged.web_tools.duckduckgo.enabled].filter(Boolean).length,
      channels: [
        merged.channels.telegram.enabled,
        merged.channels.discord.enabled,
        merged.channels.slack.enabled,
        merged.channels.email?.enabled,
      ].filter(Boolean).length,
      mcp_servers: merged.mcp.servers.length,
      secrets_note: "Secrets marked REDACTED are not imported and existing secrets are preserved.",
    };

    if (!confirm) {
      return NextResponse.json({
        success: true,
        preview,
        message: "Preview generated. Confirm to apply import.",
      });
    }

    const nextSettings = {
      ...(profile?.settings || {}),
      myva: {
        ...merged,
        onboarded_at: merged.onboarded_at || new Date().toISOString(),
      },
    };

    const { error } = await supabase.from("profiles").update({ settings: nextSettings }).eq("id", user.id);
    if (error) {
      return NextResponse.json(
        { success: false, message: "Failed to import configuration" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Configuration imported successfully",
      preview,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Import failed" },
      { status: 500 }
    );
  }
}
