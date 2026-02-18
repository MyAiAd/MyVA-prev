import { NextRequest, NextResponse } from "next/server";
import { channelKey, coerceMyVASettings, mcpEnvKey, MyVAOnboardingPayload, providerKey, toolKey } from "@/lib/myva-onboarding";
import { requireUser } from "./_shared";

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

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasUsableSecret(value: unknown): value is string {
  return nonEmpty(value) && value.trim().toUpperCase() !== "REDACTED";
}

function normalizePayloadForSecrets(payload: MyVAOnboardingPayload): MyVAOnboardingPayload {
  const hasProviderSecrets = (payload.agents?.providers || []).some((provider) => hasUsableSecret(provider.api_key));
  const hasBraveSecret = hasUsableSecret(payload.web_tools?.brave_api_key);
  const hasTelegramSecret = hasUsableSecret(payload.channels?.telegram_token);
  const hasDiscordSecret = hasUsableSecret(payload.channels?.discord_token);
  const hasSlackSecret = hasUsableSecret(payload.channels?.slack_bot_token);
  const hasEmailSecret = hasUsableSecret(payload.channels?.email_password);
  const hasMcpServers = (payload.mcp?.servers || []).length > 0;

  return {
    ...payload,
    enabled_sections: {
      ...payload.enabled_sections,
      providers: payload.enabled_sections?.providers || hasProviderSecrets,
      web_tools: payload.enabled_sections?.web_tools || hasBraveSecret,
      channels: payload.enabled_sections?.channels || hasTelegramSecret || hasDiscordSecret || hasSlackSecret || hasEmailSecret,
      mcp: payload.enabled_sections?.mcp || hasMcpServers,
    },
    web_tools: {
      ...payload.web_tools,
      brave: {
        ...(payload.web_tools?.brave || { enabled: false, max_results: 10 }),
        enabled: payload.web_tools?.brave?.enabled || hasBraveSecret,
      },
      duckduckgo: payload.web_tools?.duckduckgo || { enabled: false, max_results: 10 },
    },
    channels: {
      ...payload.channels,
      telegram: {
        ...(payload.channels?.telegram || { enabled: false, allow_from: [] }),
        enabled: payload.channels?.telegram?.enabled || hasTelegramSecret,
      },
      discord: {
        ...(payload.channels?.discord || { enabled: false, allow_from: [] }),
        enabled: payload.channels?.discord?.enabled || hasDiscordSecret,
      },
      slack: {
        ...(payload.channels?.slack || { enabled: false, allow_from: [] }),
        enabled: payload.channels?.slack?.enabled || hasSlackSecret,
      },
      email: {
        ...(payload.channels?.email || { enabled: false, allow_from: [] }),
        enabled: payload.channels?.email?.enabled || hasEmailSecret,
      },
    },
  };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const payload = normalizePayloadForSecrets((await request.json()) as MyVAOnboardingPayload);
    const storedKeys: string[] = [];

    try {
      for (const provider of payload.agents?.providers || []) {
        if (nonEmpty(provider.api_key)) {
          const keyName = providerKey(provider.name);
          const { error } = await storeSecret(supabase, user.id, keyName, provider.api_key.trim());
          if (error) throw new Error(`Failed to store provider key for ${provider.name}: ${error.message}`);
          storedKeys.push(keyName);
        }
      }

      if (nonEmpty(payload.web_tools?.brave_api_key)) {
        const keyName = toolKey("brave");
        const { error } = await storeSecret(supabase, user.id, keyName, payload.web_tools.brave_api_key.trim());
        if (error) throw new Error(`Failed to store Brave API key: ${error.message}`);
        storedKeys.push(keyName);
      }

      if (nonEmpty(payload.channels?.telegram_token)) {
        const keyName = channelKey("telegram");
        const { error } = await storeSecret(supabase, user.id, keyName, payload.channels.telegram_token.trim());
        if (error) throw new Error(`Failed to store Telegram token: ${error.message}`);
        storedKeys.push(keyName);
      }
      if (nonEmpty(payload.channels?.discord_token)) {
        const keyName = channelKey("discord");
        const { error } = await storeSecret(supabase, user.id, keyName, payload.channels.discord_token.trim());
        if (error) throw new Error(`Failed to store Discord token: ${error.message}`);
        storedKeys.push(keyName);
      }
      if (nonEmpty(payload.channels?.slack_bot_token)) {
        const keyName = channelKey("slack");
        const { error } = await storeSecret(supabase, user.id, keyName, payload.channels.slack_bot_token.trim());
        if (error) throw new Error(`Failed to store Slack token: ${error.message}`);
        storedKeys.push(keyName);
      }
      if (nonEmpty(payload.channels?.email_password)) {
        const keyName = channelKey("email_smtp_password");
        const { error } = await storeSecret(supabase, user.id, keyName, payload.channels.email_password.trim());
        if (error) throw new Error(`Failed to store SMTP password: ${error.message}`);
        storedKeys.push(keyName);
      }

      for (const server of payload.mcp?.servers || []) {
        for (const [envName, envValue] of Object.entries(server.env_values || {})) {
          if (!nonEmpty(envValue)) continue;
          const keyName = mcpEnvKey(server.name, envName);
          const { error } = await storeSecret(supabase, user.id, keyName, envValue.trim());
          if (error) throw new Error(`Failed to store MCP env var ${envName}: ${error.message}`);
          storedKeys.push(keyName);
        }
      }

      const settingsRecord = {
        quick_start: !!payload.quick_start,
        enabled_sections: payload.enabled_sections,
        agents: {
          defaults: payload.agents.defaults,
          providers: (payload.agents.providers || []).map((provider) => ({
            name: provider.name,
            primary: provider.primary,
            model: provider.model,
            base_url: provider.base_url || null,
            proxy: provider.proxy || null,
          })),
        },
        web_tools: {
          brave: payload.web_tools?.brave || { enabled: false, max_results: 10 },
          duckduckgo: payload.web_tools?.duckduckgo || { enabled: false, max_results: 10 },
        },
        channels: {
          telegram: payload.channels?.telegram || { enabled: false, allow_from: [] },
          discord: payload.channels?.discord || { enabled: false, allow_from: [] },
          slack: payload.channels?.slack || { enabled: false, allow_from: [] },
          email: payload.channels?.email || { enabled: false, allow_from: [] },
        },
        mcp: {
          servers: (payload.mcp?.servers || []).map((server) => ({
            name: server.name,
            transport: server.transport,
            command: server.command,
            args: server.args,
            url: server.url || null,
            enabled: server.enabled,
            env_vars: server.env_vars,
          })),
        },
        onboarded_at: new Date().toISOString(),
      };

      const { data: profile, error: readError } = await supabase
        .from("profiles")
        .select("settings")
        .eq("id", user.id)
        .single();
      if (readError) throw new Error("Failed to load profile before save");

      const merged = {
        ...(profile?.settings || {}),
        myva: coerceMyVASettings(settingsRecord),
      };

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ settings: merged })
        .eq("id", user.id);
      if (updateError) throw new Error("Failed to save MyVA settings");

      return NextResponse.json({ success: true, message: "Configuration saved successfully" });
    } catch (error) {
      // Best-effort rollback for newly stored secrets.
      await Promise.allSettled(storedKeys.map((keyName) => deleteSecret(supabase, user.id, keyName)));
      throw error;
    }
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to save configuration",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const { data: profile } = await supabase.from("profiles").select("settings").eq("id", user.id).single();
    const myva = coerceMyVASettings(profile?.settings?.myva || {});

    const keySet = new Set<string>([
      "myva_provider_openrouter_api_key",
      "myva_provider_openai_api_key",
      "myva_provider_anthropic_api_key",
      "myva_provider_custom_api_key",
      "myva_tool_brave_api_key",
      "myva_channel_telegram_token",
      "myva_channel_discord_token",
      "myva_channel_slack_token",
      "myva_channel_email_smtp_password_token",
    ]);

    for (const provider of myva.agents.providers) keySet.add(providerKey(provider.name));
    for (const server of myva.mcp.servers) {
      for (const envName of server.env_vars || []) keySet.add(mcpEnvKey(server.name, envName));
    }

    await Promise.allSettled(Array.from(keySet).map((keyName) => deleteSecret(supabase, user.id, keyName)));

    const nextSettings = {
      ...(profile?.settings || {}),
      myva: null,
    };

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ settings: nextSettings })
      .eq("id", user.id);
    if (updateError) {
      return NextResponse.json(
        { success: false, message: "Failed to clear profile settings" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: "Configuration deleted. You can start fresh anytime." });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Delete failed" },
      { status: 500 }
    );
  }
}
