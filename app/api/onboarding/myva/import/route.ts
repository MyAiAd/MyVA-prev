import { NextRequest, NextResponse } from "next/server";
import { coerceMyVASettings, DEFAULT_MYVA_SETTINGS, MyVASettings } from "@/lib/myva-onboarding";
import { channelKey, mcpEnvKey, providerKey, toolKey } from "@/lib/myva-onboarding";
import { requireUser } from "../_shared";

function validateImportPayload(value: any): { ok: boolean; message?: string } {
  if (!value || typeof value !== "object") return { ok: false, message: "Invalid JSON payload" };
  if (!value.myva || typeof value.myva !== "object") return { ok: false, message: "Missing myva object" };
  return { ok: true };
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasUsableSecret(value: unknown): value is string {
  return nonEmpty(value) && value.trim().toUpperCase() !== "REDACTED";
}

async function storeSecret(supabase: any, userId: string, keyName: string, keyValue: string) {
  return supabase.rpc("store_api_key", {
    p_user_id: userId,
    p_key_name: keyName,
    p_key_value: keyValue,
  });
}

async function deleteSecret(supabase: any, userId: string, keyName: string) {
  return supabase.rpc("delete_api_key", {
    p_user_id: userId,
    p_key_name: keyName,
  });
}

async function storeSecretsFromImport(supabase: any, userId: string, incomingRaw: any): Promise<string[]> {
  const storedKeys: string[] = [];
  const incoming = (incomingRaw || {}) as any;

  for (const provider of incoming?.agents?.providers || []) {
    if (!hasUsableSecret(provider?.api_key)) continue;
    const keyName = providerKey(provider.name || "provider");
    const { error } = await storeSecret(supabase, userId, keyName, provider.api_key.trim());
    if (error) throw new Error(`Failed to store provider key for ${provider.name || "provider"}`);
    storedKeys.push(keyName);
  }

  if (hasUsableSecret(incoming?.web_tools?.brave_api_key)) {
    const keyName = toolKey("brave");
    const { error } = await storeSecret(supabase, userId, keyName, incoming.web_tools.brave_api_key.trim());
    if (error) throw new Error("Failed to store Brave API key");
    storedKeys.push(keyName);
  }

  if (hasUsableSecret(incoming?.channels?.telegram_token)) {
    const keyName = channelKey("telegram");
    const { error } = await storeSecret(supabase, userId, keyName, incoming.channels.telegram_token.trim());
    if (error) throw new Error("Failed to store Telegram token");
    storedKeys.push(keyName);
  }
  if (hasUsableSecret(incoming?.channels?.discord_token)) {
    const keyName = channelKey("discord");
    const { error } = await storeSecret(supabase, userId, keyName, incoming.channels.discord_token.trim());
    if (error) throw new Error("Failed to store Discord token");
    storedKeys.push(keyName);
  }
  if (hasUsableSecret(incoming?.channels?.slack_bot_token)) {
    const keyName = channelKey("slack");
    const { error } = await storeSecret(supabase, userId, keyName, incoming.channels.slack_bot_token.trim());
    if (error) throw new Error("Failed to store Slack token");
    storedKeys.push(keyName);
  }
  if (hasUsableSecret(incoming?.channels?.email_password)) {
    const keyName = channelKey("email_smtp_password");
    const { error } = await storeSecret(supabase, userId, keyName, incoming.channels.email_password.trim());
    if (error) throw new Error("Failed to store SMTP password");
    storedKeys.push(keyName);
  }

  for (const server of incoming?.mcp?.servers || []) {
    for (const [envName, envValue] of Object.entries(server?.env_values || {})) {
      if (!hasUsableSecret(envValue)) continue;
      const keyName = mcpEnvKey(server?.name || "mcp_server", envName);
      const { error } = await storeSecret(supabase, userId, keyName, envValue.trim());
      if (error) throw new Error(`Failed to store MCP env var ${envName}`);
      storedKeys.push(keyName);
    }
  }

  return storedKeys;
}

function mergeConfig(existing: MyVASettings, incomingRaw: unknown): MyVASettings {
  const incoming = coerceMyVASettings(incomingRaw);
  const incomingAny = (incomingRaw || {}) as any;
  const hasProviderSecrets = (incomingAny?.agents?.providers || []).some((provider: any) => hasUsableSecret(provider?.api_key));
  const hasBraveSecret = hasUsableSecret(incomingAny?.web_tools?.brave_api_key);
  const hasTelegramSecret = hasUsableSecret(incomingAny?.channels?.telegram_token);
  const hasDiscordSecret = hasUsableSecret(incomingAny?.channels?.discord_token);
  const hasSlackSecret = hasUsableSecret(incomingAny?.channels?.slack_bot_token);
  const hasEmailSecret = hasUsableSecret(incomingAny?.channels?.email_password);

  return {
    ...existing,
    ...incoming,
    enabled_sections: {
      ...existing.enabled_sections,
      ...incoming.enabled_sections,
      providers: existing.enabled_sections.providers || incoming.enabled_sections.providers || hasProviderSecrets,
      web_tools: existing.enabled_sections.web_tools || incoming.enabled_sections.web_tools || hasBraveSecret,
      channels:
        existing.enabled_sections.channels ||
        incoming.enabled_sections.channels ||
        hasTelegramSecret ||
        hasDiscordSecret ||
        hasSlackSecret ||
        hasEmailSecret,
    },
    agents: {
      defaults: { ...existing.agents.defaults, ...incoming.agents.defaults },
      providers: incoming.agents.providers.length > 0 ? incoming.agents.providers : existing.agents.providers,
    },
    web_tools: {
      brave: {
        ...existing.web_tools.brave,
        ...incoming.web_tools.brave,
        enabled: existing.web_tools.brave.enabled || incoming.web_tools.brave.enabled || hasBraveSecret,
      },
      duckduckgo: { ...existing.web_tools.duckduckgo, ...incoming.web_tools.duckduckgo },
    },
    channels: {
      telegram: {
        ...existing.channels.telegram,
        ...incoming.channels.telegram,
        enabled: existing.channels.telegram.enabled || incoming.channels.telegram.enabled || hasTelegramSecret,
      },
      discord: {
        ...existing.channels.discord,
        ...incoming.channels.discord,
        enabled: existing.channels.discord.enabled || incoming.channels.discord.enabled || hasDiscordSecret,
      },
      slack: {
        ...existing.channels.slack,
        ...incoming.channels.slack,
        enabled: existing.channels.slack.enabled || incoming.channels.slack.enabled || hasSlackSecret,
      },
      email: {
        ...existing.channels.email,
        ...incoming.channels.email,
        enabled: existing.channels.email.enabled || incoming.channels.email.enabled || hasEmailSecret,
      },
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
        settings: merged,
      });
    }

    const storedKeys: string[] = [];
    try {
      const keys = await storeSecretsFromImport(supabase, user.id, config.myva);
      storedKeys.push(...keys);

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
        settings: nextSettings.myva,
      });
    } catch (error) {
      await Promise.allSettled(storedKeys.map((keyName) => deleteSecret(supabase, user.id, keyName)));
      throw error;
    }
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Import failed" },
      { status: 500 }
    );
  }
}
