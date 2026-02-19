import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';
import { ZeroClawClient, ZeroClawError, getZeroClawClient } from '@/lib/zeroclaw-client';
import type { MessageResponse } from '@/lib/zeroclaw-client';
import { PicoClawError, getPicoClawClient } from '@/lib/picoclaw-client';
import { coerceMyVASettings, detectEnvVars, mcpEnvKey, providerKey } from '@/lib/myva-onboarding';
import { routeMessage } from '@/lib/model-router';
import { buildErrorContract } from '@/lib/error-contract';
import {
  getSessionModelPreference,
  setSessionModelPreference,
  createModelPreference,
  type SessionData,
} from '@/lib/session-model';

export const runtime = 'nodejs';
export const maxDuration = 120;

// ---------------------------------------------------------------------------
// Backend selection
// ---------------------------------------------------------------------------
// Set AGENT_BACKEND=picoclaw in production .env to roll back to PicoClaw.
// Default is zeroclaw. This flag lets the team flip backends without a deploy.
const AGENT_BACKEND = process.env.AGENT_BACKEND ?? 'zeroclaw';

function resolveCustomRoutingPrompt(rawMyvaSettings: unknown): string | undefined {
  if (!rawMyvaSettings || typeof rawMyvaSettings !== 'object') return undefined;

  const source = rawMyvaSettings as {
    custom_prompt?: unknown;
    system_prompt?: unknown;
    agents?: {
      custom_prompt?: unknown;
      system_prompt?: unknown;
      defaults?: {
        system_prompt?: unknown;
      };
    };
  };

  const candidates = [
    source.agents?.custom_prompt,
    source.agents?.system_prompt,
    source.agents?.defaults?.system_prompt,
    source.custom_prompt,
    source.system_prompt,
  ];

  for (const value of candidates) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
}

function isMcpConnectivityError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lowered = message.toLowerCase();
  return (
    lowered.includes('mcp') ||
    lowered.includes('sse') ||
    lowered.includes('econnrefused') ||
    lowered.includes('enotfound') ||
    lowered.includes('connection refused') ||
    lowered.includes('failed to fetch') ||
    lowered.includes('timed out') ||
    lowered.includes('timeout')
  );
}

async function probeN8nMcpAvailability(mcpConfigJson: string): Promise<{ reachable: boolean; reason?: string }> {
  try {
    const parsed = JSON.parse(mcpConfigJson) as {
      servers?: {
        n8n?: {
          url?: string;
          headers?: Record<string, string>;
        };
      };
    };
    const n8nServer = parsed.servers?.n8n;
    const url = n8nServer?.url;
    if (!url) {
      return { reachable: false, reason: 'missing_n8n_mcp_url' };
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: n8nServer.headers ?? {},
      signal: AbortSignal.timeout(3000),
    });

    // 400/405 are acceptable here because we only need endpoint reachability/auth path validity.
    if ([200, 204, 400, 405].includes(response.status)) {
      return { reachable: true };
    }

    return { reachable: false, reason: `http_${response.status}` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown_mcp_probe_error';
    return { reachable: false, reason };
  }
}

// ---------------------------------------------------------------------------
// ZeroClaw env builder
// ---------------------------------------------------------------------------

async function buildZeroClawEnv(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  rawSettings: unknown,
  connectedServices?: string[]
): Promise<
  | { error: string }
  | {
      myva: ReturnType<typeof coerceMyVASettings>;
      providerOrder: Array<{ name: string; primary: boolean; model: string; base_url?: string | null; proxy?: string | null }>;
      env: Record<string, string>;
      apiKey: string;
      provider: string;
      model: string;
      temperature: number;
      n8nMcpEnabled: boolean;
      n8nMcpReason?: string;
    }
> {
  const myva = coerceMyVASettings(rawSettings);
  const providers = myva.agents.providers.length > 0 ? myva.agents.providers : [];
  if (!myva.quick_start && providers.length === 0) {
    return { error: 'No AI providers configured' as const };
  }

  const providerOrder = myva.quick_start
    ? [{ name: 'openrouter', primary: true, model: 'openai/gpt-4o', base_url: null, proxy: null }]
    : [...providers].sort((a, b) => (a.primary === b.primary ? 0 : a.primary ? -1 : 1));

  const primaryProvider = providerOrder[0];
  const provider = primaryProvider?.name ?? 'openrouter';
  const model = myva.quick_start
    ? 'openai/gpt-4o'
    : myva.agents.defaults.model || primaryProvider?.model || 'openai/gpt-4o';
  const temperature = myva.quick_start ? 0.7 : myva.agents.defaults.temperature ?? 0.7;

  // Look up the API key from Supabase Vault for the primary provider
  const { data: apiKey } = await supabase.rpc('get_api_key', {
    p_user_id: userId,
    p_key_name: providerKey(provider),
  });

  if (!apiKey && !myva.quick_start) {
    return { error: `No API key found for provider ${provider}` };
  }

  // ZeroClaw env overrides — passed as -e flags on docker exec
  // CONFIRMED env vars from ZeroClaw's apply_env_overrides():
  //   ZEROCLAW_API_KEY / API_KEY — API key
  //   PROVIDER / ZEROCLAW_PROVIDER — provider
  //   ZEROCLAW_MODEL — model
  //   ZEROCLAW_TEMPERATURE — temperature
  const env: Record<string, string> = {
    PROVIDER: provider,
    ZEROCLAW_MODEL: model,
    ZEROCLAW_TEMPERATURE: String(temperature),
    ZEROCLAW_API_KEY: apiKey,
  };

  // Build MCP servers JSON if any are configured
  const resolvedMcpServers: Record<string, unknown> = {};
  for (const server of myva.mcp.servers) {
    if (!server.enabled) continue;
    const envVars = server.env_vars?.length ? server.env_vars : detectEnvVars(server.command, server.args || []);
    let command = server.command;
    let args = [...(server.args || [])];
    let missing = false;
    for (const varName of envVars) {
      const { data: value } = await supabase.rpc('get_api_key', {
        p_user_id: userId,
        p_key_name: mcpEnvKey(server.name, varName),
      });
      if (!value) {
        missing = true;
        break;
      }
      const pattern = new RegExp(`\\$\\{${varName}\\}`, 'g');
      command = command.replace(pattern, value);
      args = args.map((arg) => arg.replace(pattern, value));
    }
    if (missing) continue;
    resolvedMcpServers[server.name] = {
      transport: server.transport,
      command,
      args,
      url: server.url || '',
      enabled: true,
    };
  }

  // Inject n8n MCP config if user has connected services (US-006)
  let n8nMcpEnabled = false;
  let n8nMcpReason: string | undefined;
  const n8nMcpConfig = getZeroClawClient().buildN8nMcpConfig(connectedServices);
  if (n8nMcpConfig) {
    const probe = await probeN8nMcpAvailability(n8nMcpConfig);
    if (probe.reachable) {
      const parsedN8n = JSON.parse(n8nMcpConfig) as { servers: Record<string, unknown> };
      Object.assign(resolvedMcpServers, parsedN8n.servers);
      n8nMcpEnabled = true;
    } else {
      n8nMcpReason = probe.reason ?? 'mcp_unreachable';
      console.warn('[Agent Chat] Skipping n8n MCP injection due to probe failure', {
        userId: userId.slice(0, 8),
        reason: n8nMcpReason,
      });
    }
  }

  if (Object.keys(resolvedMcpServers).length > 0) {
    // ZEROCLAW_MCP_SERVERS is picked up by ZeroClaw to configure MCP servers
    env.ZEROCLAW_MCP_SERVERS = JSON.stringify({ servers: resolvedMcpServers });
  }

  return {
    myva,
    providerOrder,
    env,
    apiKey: apiKey ?? '',
    provider,
    model,
    temperature,
    n8nMcpEnabled,
    n8nMcpReason,
  };
}

// ---------------------------------------------------------------------------
// PicoClaw env builder (unchanged from original — rollback path)
// ---------------------------------------------------------------------------

function providerEnvName(providerName: string, suffix: string): string {
  return `PICOCLAW_PROVIDERS_${providerName.toUpperCase()}_${suffix}`;
}

async function buildPicoClawEnv(supabase: ReturnType<typeof createClient>, userId: string, rawSettings: unknown) {
  const myva = coerceMyVASettings(rawSettings);
  const providers = myva.agents.providers.length > 0 ? myva.agents.providers : [];
  if (!myva.quick_start && providers.length === 0) {
    return { error: 'No AI providers configured' as const };
  }

  const env: Record<string, string> = {
    PICOCLAW_AGENTS_DEFAULTS_PROVIDER: myva.quick_start
      ? 'openrouter'
      : myva.agents.defaults.provider || providers.find((p) => p.primary)?.name || providers[0]?.name || 'openrouter',
    PICOCLAW_AGENTS_DEFAULTS_MODEL: myva.quick_start
      ? 'openai/gpt-4o'
      : myva.agents.defaults.model || providers.find((p) => p.primary)?.model || 'openai/gpt-4o',
    PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS: String(myva.quick_start ? 4096 : myva.agents.defaults.max_tokens),
    PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE: String(myva.quick_start ? 0.7 : myva.agents.defaults.temperature),
    PICOCLAW_AGENTS_DEFAULTS_MAX_TOOL_ITERATIONS: String(myva.agents.defaults.max_tool_iterations || 10),
    PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE: String(myva.agents.defaults.restrict_to_workspace ?? true),
  };

  const providerOrder = myva.quick_start
    ? [{ name: 'openrouter', primary: true, model: 'openai/gpt-4o', base_url: null, proxy: null }]
    : [...providers].sort((a, b) => (a.primary === b.primary ? 0 : a.primary ? -1 : 1));

  for (const provider of providerOrder) {
    const { data: keyValue } = await supabase.rpc('get_api_key', {
      p_user_id: userId,
      p_key_name: providerKey(provider.name),
    });
    if (!keyValue) continue;

    env[providerEnvName(provider.name, 'API_KEY')] = keyValue;
    if (provider.base_url) env[providerEnvName(provider.name, 'API_BASE')] = provider.base_url;
    if (provider.proxy) env[providerEnvName(provider.name, 'PROXY')] = provider.proxy;
  }

  if (myva.web_tools.brave.enabled) {
    const { data: braveKey } = await supabase.rpc('get_api_key', {
      p_user_id: userId,
      p_key_name: 'myva_tool_brave_api_key',
    });
    if (braveKey) {
      env.PICOCLAW_TOOLS_WEB_BRAVE_ENABLED = 'true';
      env.PICOCLAW_TOOLS_WEB_BRAVE_API_KEY = braveKey;
      env.PICOCLAW_TOOLS_WEB_BRAVE_MAX_RESULTS = String(myva.web_tools.brave.max_results || 10);
    }
  }
  env.PICOCLAW_TOOLS_WEB_DUCKDUCKGO_ENABLED = String(myva.web_tools.duckduckgo.enabled);
  env.PICOCLAW_TOOLS_WEB_DUCKDUCKGO_MAX_RESULTS = String(myva.web_tools.duckduckgo.max_results || 10);

  for (const channel of ['telegram', 'discord', 'slack'] as const) {
    const cfg = myva.channels[channel];
    if (!cfg?.enabled) continue;
    const { data: token } = await supabase.rpc('get_api_key', {
      p_user_id: userId,
      p_key_name: `myva_channel_${channel}_token`,
    });
    if (!token) continue;
    env[`PICOCLAW_CHANNELS_${channel.toUpperCase()}_ENABLED`] = 'true';
    if (channel === 'slack') {
      env.PICOCLAW_CHANNELS_SLACK_BOT_TOKEN = token;
    } else {
      env[`PICOCLAW_CHANNELS_${channel.toUpperCase()}_TOKEN`] = token;
    }
    if (cfg.allow_from?.length) {
      env[`PICOCLAW_CHANNELS_${channel.toUpperCase()}_ALLOW_FROM`] = JSON.stringify(cfg.allow_from);
    }
  }

  const resolvedMcpServers: Record<string, unknown> = {};
  for (const server of myva.mcp.servers) {
    if (!server.enabled) continue;
    const envVars = server.env_vars?.length ? server.env_vars : detectEnvVars(server.command, server.args || []);
    let command = server.command;
    let args = [...(server.args || [])];
    let missing = false;
    for (const varName of envVars) {
      const { data: value } = await supabase.rpc('get_api_key', {
        p_user_id: userId,
        p_key_name: mcpEnvKey(server.name, varName),
      });
      if (!value) {
        missing = true;
        break;
      }
      const pattern = new RegExp(`\\$\\{${varName}\\}`, 'g');
      command = command.replace(pattern, value);
      args = args.map((arg) => arg.replace(pattern, value));
    }
    if (missing) continue;
    resolvedMcpServers[server.name] = {
      transport: server.transport,
      command,
      args,
      url: server.url || '',
      enabled: true,
    };
  }

  if (Object.keys(resolvedMcpServers).length > 0) {
    env.PICOCLAW_MCP_SERVERS = JSON.stringify(resolvedMcpServers);
  }

  return { myva, providerOrder, env };
}

// ---------------------------------------------------------------------------
// POST /api/agent/chat
// ---------------------------------------------------------------------------

/**
 * Send a message to the agent backend and persist both user + agent messages.
 *
 * Body: { projectId: string; message: string }
 * Returns: { content, sessionId, timestamp, toolsUsed? }
 *
 * Backend is selected via AGENT_BACKEND env var:
 *   AGENT_BACKEND=zeroclaw  (default) — ZeroClaw Rust backend
 *   AGENT_BACKEND=picoclaw  — PicoClaw Go backend (rollback)
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        buildErrorContract({
          code: 'unauthorized',
          message: 'Not authenticated.',
        }),
        { status: 401 }
      );
    }

    const body = await request.json();
    const { projectId, message } = body as {
      projectId?: string;
      message?: string;
    };

    if (!message?.trim()) {
      return NextResponse.json(
        buildErrorContract({
          code: 'validation_error',
          message: 'Message is required.',
        }),
        { status: 400 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        buildErrorContract({
          code: 'validation_error',
          message: 'projectId is required.',
        }),
        { status: 400 }
      );
    }

    // Verify the user owns this project
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id, name, description, prd_content')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        buildErrorContract({
          code: 'not_found',
          message: 'Project not found.',
        }),
        { status: 404 }
      );
    }

    // Get user profile settings
    const { data: profile } = await supabase
      .from('profiles')
      .select('settings')
      .eq('id', user.id)
      .single();

    // Fetch user's connected services for n8n MCP injection (US-006)
    const { data: connections } = await supabase
      .from('user_connections')
      .select('provider')
      .eq('user_id', user.id)
      .is('revoked_at', null);
    const connectedServices = (connections ?? []).map((c: { provider: string }) => c.provider);

    // -----------------------------------------------------------------------
    // Session management (same for both backends)
    // -----------------------------------------------------------------------
    let sessionKey: string;

    if (AGENT_BACKEND === 'picoclaw') {
      const picoClient = getPicoClawClient();
      sessionKey = picoClient.getSessionKey(user.id, projectId);
    } else {
      const zeroClient = getZeroClawClient();
      sessionKey = zeroClient.getSessionKey(user.id, projectId);
    }

    // Upsert session in agent_sessions
    const { data: session, error: sessionError } = await supabase
      .from('agent_sessions')
      .upsert(
        {
          user_id: user.id,
          channel: 'web',
          session_data: { project_id: projectId, session_key: sessionKey },
        },
        { onConflict: 'user_id,channel' }
      )
      .select('id')
      .single();

    // Fall back to finding existing session if upsert fails
    let sessionId: string;
    if (sessionError || !session) {
      const { data: existingSession } = await supabase
        .from('agent_sessions')
        .select('id')
        .eq('user_id', user.id)
        .eq('channel', 'web')
        .single();

      if (!existingSession) {
        const { data: newSession, error: createError } = await supabase
          .from('agent_sessions')
          .insert({
            user_id: user.id,
            channel: 'web',
            session_data: { project_id: projectId, session_key: sessionKey },
          })
          .select('id')
          .single();

        if (createError || !newSession) {
          return NextResponse.json({ error: 'Failed to create agent session' }, { status: 500 });
        }
        sessionId = newSession.id;
      } else {
        sessionId = existingSession.id;
      }
    } else {
      sessionId = session.id;
    }

    // -----------------------------------------------------------------------
    // Backend: ZeroClaw (default)
    // -----------------------------------------------------------------------
    let response: MessageResponse | null = null;
    let lastError: unknown = null;
    let modelUsed: { provider: string; model: string; tier: string } | undefined;
    let modelSwitched = false;
    let switchReason: string | undefined;
    let mcpDegraded = false;
    let mcpDegradedReason: string | undefined;

    if (AGENT_BACKEND !== 'picoclaw') {
      const zeroEnvResult = await buildZeroClawEnv(supabase, user.id, profile?.settings?.myva, connectedServices);
      if ('error' in zeroEnvResult) {
        return NextResponse.json(
          buildErrorContract({
            code: 'provider_unavailable',
            message: zeroEnvResult.error,
          }),
          { status: 400 }
        );
      }

      const { providerOrder, env, apiKey, provider, model, temperature, myva, n8nMcpEnabled, n8nMcpReason } = zeroEnvResult;
      const zeroClient = getZeroClawClient() as ZeroClawClient;
      const routingPrompt = zeroClient.buildSystemPrompt({
        connectedServices,
        userName: user.user_metadata?.full_name || user.user_metadata?.name,
        customPrompt: resolveCustomRoutingPrompt(profile?.settings?.myva),
      });
      if (!n8nMcpEnabled && n8nMcpReason) {
        mcpDegraded = true;
        mcpDegradedReason = `preflight:${n8nMcpReason}`;
      }

      // -----------------------------------------------------------------------
      // Model Router: Detect model-switch intent in message
      // -----------------------------------------------------------------------
      const sessionPreference = await getSessionModelPreference(supabase, sessionId);

      const routeResult = await routeMessage(message.trim(), myva, sessionPreference, {
        apiKey: env.ZEROCLAW_API_KEY,
        skipLLMClassifier: false,
      });

      // US-023: Handle unavailable provider gracefully
      if (routeResult.unavailableProvider && routeResult.unavailableMessage) {
        // Persist user message
        await supabase.from('agent_messages').insert({
          session_id: sessionId,
          role: 'user',
          content: message.trim(),
        });

        // Return friendly message with alternatives - skip docker exec
        const unavailableContent = routeResult.unavailableMessage;
        await supabase.from('agent_messages').insert({
          session_id: sessionId,
          role: 'agent',
          content: unavailableContent,
        });

        return NextResponse.json({
          content: unavailableContent,
          sessionId,
          timestamp: new Date().toISOString(),
          modelUsed: undefined,
          modelSwitched: false,
          switchReason: 'provider_unavailable',
        });
      }

      // Handle switch-only commands (e.g., "switch to Claude" with no question)
      if (routeResult.switchOnly && routeResult.shouldSwitch) {
        // Update session preference if sticky
        if (routeResult.persistence === 'sticky' && routeResult.provider && routeResult.tier) {
          const pref = createModelPreference(
            {
              provider: routeResult.provider,
              model: routeResult.model!,
              tier: routeResult.tier,
              source: 'message',
              displayName: routeResult.displayName!,
              costPer1MTokens: routeResult.costPer1MTokens!,
            },
            'user'
          );
          await setSessionModelPreference(supabase, sessionId, pref);
        }

        // Persist user message
        await supabase.from('agent_messages').insert({
          session_id: sessionId,
          role: 'user',
          content: message.trim(),
        });

        // Persist confirmation response
        const confirmationContent = routeResult.notification || `*Switched to ${routeResult.displayName}*`;
        await supabase.from('agent_messages').insert({
          session_id: sessionId,
          role: 'agent',
          content: confirmationContent,
        });

        return NextResponse.json({
          content: confirmationContent,
          sessionId,
          timestamp: new Date().toISOString(),
          modelUsed: routeResult.provider
            ? { provider: routeResult.provider, model: routeResult.model!, tier: routeResult.tier! }
            : undefined,
          modelSwitched: true,
          switchReason: 'user_request',
        });
      }

      // Determine effective provider/model (use route result if switching)
      let effectiveProvider = provider;
      let effectiveModel = model;
      const zeroMessageContext = {
        systemPrompt: routingPrompt,
        projectName: project.name,
        projectDescription: project.description ?? undefined,
        prdContent: project.prd_content ?? undefined,
      };

      if (routeResult.shouldSwitch && routeResult.provider && routeResult.model) {
        effectiveProvider = routeResult.provider;
        effectiveModel = routeResult.model;
        modelSwitched = true;
        switchReason = 'user_request';

        // Update session preference if sticky
        if (routeResult.persistence === 'sticky' && routeResult.tier) {
          const pref = createModelPreference(
            {
              provider: routeResult.provider,
              model: routeResult.model,
              tier: routeResult.tier,
              source: 'message',
              displayName: routeResult.displayName!,
              costPer1MTokens: routeResult.costPer1MTokens!,
            },
            'user'
          );
          await setSessionModelPreference(supabase, sessionId, pref);
        }
      }

      // Use cleaned message (model-switch command stripped)
      const messageToSend = routeResult.cleanedMessage || message.trim();

      // Track model used
      modelUsed = {
        provider: effectiveProvider,
        model: effectiveModel,
        tier: routeResult.tier || 'standard',
      };

      // Bootstrap per-project HOME dir on first message (idempotent)
      await zeroClient.bootstrapProjectHome(sessionKey, {
        apiKey,
        provider: effectiveProvider,
        model: effectiveModel,
        temperature,
        restrictToWorkspace: myva.agents.defaults.restrict_to_workspace ?? true,
        connectedServices,
      });

      // Build env with potentially overridden provider/model
      const attemptEnv = {
        ...env,
        PROVIDER: effectiveProvider,
        ZEROCLAW_MODEL: effectiveModel,
      };

      const sendWithMcpResilience = async (attemptEnvVars: Record<string, string>) => {
        try {
          return await zeroClient.sendMessage(
            sessionKey,
            messageToSend,
            zeroMessageContext,
            attemptEnvVars
          );
        } catch (error) {
          if (attemptEnvVars.ZEROCLAW_MCP_SERVERS && isMcpConnectivityError(error)) {
            const degradedEnv = { ...attemptEnvVars };
            delete degradedEnv.ZEROCLAW_MCP_SERVERS;
            mcpDegraded = true;
            mcpDegradedReason = error instanceof Error ? `runtime:${error.message}` : 'runtime:mcp_unavailable';
            console.warn('[Agent Chat] n8n MCP unavailable, retrying without MCP', {
              sessionId,
              provider: attemptEnvVars.PROVIDER,
            });
            return await zeroClient.sendMessage(
              sessionKey,
              messageToSend,
              zeroMessageContext,
              degradedEnv
            );
          }
          throw error;
        }
      };

      try {
        console.info('[Agent Chat] ZeroClaw routing prompt injected', {
          sessionId,
          connectedServicesCount: connectedServices.length,
          connectedServices,
        });
        response = await sendWithMcpResilience(attemptEnv);

        // Prepend notification if model was switched
        if (modelSwitched && routeResult.notification && response) {
          response = {
            ...response,
            content: routeResult.notification + response.content,
          };
        }
      } catch (err) {
        lastError = err;

        // Fallback: try other providers if primary fails
        const fallbackProviders = providerOrder.filter((p) => p.name !== effectiveProvider);
        for (const prov of fallbackProviders) {
          try {
            const fallbackEnv = {
              ...env,
              PROVIDER: prov.name,
              ZEROCLAW_MODEL: prov.model || model,
            };

            await zeroClient.bootstrapProjectHome(sessionKey, {
              apiKey,
              provider: prov.name,
              model: prov.model || model,
              temperature,
              restrictToWorkspace: myva.agents.defaults.restrict_to_workspace ?? true,
            });

            response = await sendWithMcpResilience(fallbackEnv);

            modelUsed = {
              provider: prov.name,
              model: prov.model || model,
              tier: 'standard',
            };
            break;
          } catch (fallbackErr) {
            lastError = fallbackErr;
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // Backend: PicoClaw (rollback)
    // -----------------------------------------------------------------------
    else {
      const picoEnvResult = await buildPicoClawEnv(supabase, user.id, profile?.settings?.myva);
      if ('error' in picoEnvResult) {
        return NextResponse.json({ error: picoEnvResult.error }, { status: 400 });
      }

      const { providerOrder, env, myva } = picoEnvResult;
      const picoClient = getPicoClawClient();

      const fallbackProviders = providerOrder.length
        ? providerOrder
        : [{ name: 'openrouter', primary: true, model: 'openai/gpt-4o' }];

      for (const prov of fallbackProviders) {
        try {
          const attemptEnv = {
            ...env,
            PICOCLAW_AGENTS_DEFAULTS_PROVIDER: prov.name,
            PICOCLAW_AGENTS_DEFAULTS_MODEL:
              prov.model || myva.agents.defaults.model || 'openai/gpt-4o',
          };
          response = await picoClient.sendMessage(
            sessionKey,
            message.trim(),
            {
              projectName: project.name,
              projectDescription: project.description ?? undefined,
              prdContent: project.prd_content ?? undefined,
            },
            attemptEnv
          );
          break;
        } catch (err) {
          lastError = err;
        }
      }
    }

    if (!response) {
      if (isMcpConnectivityError(lastError)) {
        return NextResponse.json(
          buildErrorContract({
            code: 'mcp_unavailable',
            message: 'Automation tools are temporarily unavailable. Please retry shortly.',
            details: { backend: AGENT_BACKEND },
          }),
          { status: 503 }
        );
      }

      return NextResponse.json(
        buildErrorContract({
          code: 'service_unavailable',
          message: 'All configured providers failed.',
          details: {
            backend: AGENT_BACKEND,
            provider_error: lastError instanceof Error ? lastError.message : 'unknown_provider_error',
          },
        }),
        { status: 500 }
      );
    }

    // Persist user message
    await supabase.from('agent_messages').insert({
      session_id: sessionId,
      role: 'user',
      content: message.trim(),
    });

    // Persist agent response
    await supabase.from('agent_messages').insert({
      session_id: sessionId,
      role: 'agent',
      content: response.content,
    });

    return NextResponse.json({
      content: response.content,
      sessionId,
      timestamp: response.timestamp,
      toolsUsed: response.toolsUsed,
      modelUsed,
      modelSwitched,
      switchReason,
      mcpDegraded,
      mcpDegradedReason,
    });
  } catch (error) {
    console.error('[Agent Chat] Error:', error);

    // Handle ZeroClaw errors
    if (error instanceof ZeroClawError) {
      const status = error.code === 'TIMEOUT' ? 504 : 502;
      return NextResponse.json(
        buildErrorContract({
          code: error.code === 'TIMEOUT' ? 'service_unavailable' : 'internal_error',
          message: error.message,
          retryable: error.code === 'TIMEOUT',
        }),
        { status }
      );
    }

    // Handle PicoClaw errors (rollback path)
    if (error instanceof PicoClawError) {
      const status = error.code === 'TIMEOUT' ? 504 : 502;
      return NextResponse.json(
        buildErrorContract({
          code: error.code === 'TIMEOUT' ? 'service_unavailable' : 'internal_error',
          message: error.message,
          retryable: error.code === 'TIMEOUT',
        }),
        { status }
      );
    }

    return NextResponse.json(
      buildErrorContract({
        code: 'internal_error',
        message: 'Internal server error.',
      }),
      { status: 500 }
    );
  }
}
