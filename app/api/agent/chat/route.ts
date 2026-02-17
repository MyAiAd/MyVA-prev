import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/database';
import { getPicoClawClient, PicoClawError } from '@/lib/picoclaw-client';
import { coerceMyVASettings, detectEnvVars, mcpEnvKey, providerKey } from '@/lib/myva-onboarding';

export const runtime = 'nodejs';
export const maxDuration = 120;

function providerEnvName(providerName: string, suffix: string): string {
  return `PICOCLAW_PROVIDERS_${providerName.toUpperCase()}_${suffix}`;
}

async function buildMyVAEnv(supabase: any, userId: string, rawSettings: unknown) {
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
      ? 'anthropic/claude-sonnet-4'
      : myva.agents.defaults.model || providers.find((p) => p.primary)?.model || 'anthropic/claude-sonnet-4',
    PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS: String(myva.quick_start ? 4096 : myva.agents.defaults.max_tokens),
    PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE: String(myva.quick_start ? 0.7 : myva.agents.defaults.temperature),
    PICOCLAW_AGENTS_DEFAULTS_MAX_TOOL_ITERATIONS: String(myva.agents.defaults.max_tool_iterations || 10),
    PICOCLAW_AGENTS_DEFAULTS_RESTRICT_TO_WORKSPACE: String(myva.agents.defaults.restrict_to_workspace ?? true),
  };

  const providerOrder = myva.quick_start
    ? [{ name: 'openrouter', primary: true, model: 'anthropic/claude-sonnet-4', base_url: null, proxy: null }]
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

/**
 * POST /api/agent/chat
 *
 * Send a message to PicoClaw and persist both user + agent messages.
 *
 * Body: { projectId: string; message: string }
 * Returns: { content, sessionId, timestamp, toolsUsed? }
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, message } = body as {
      projectId?: string;
      message?: string;
    };

    if (!message?.trim()) {
      return NextResponse.json(
        { error: 'Message is required' },
        { status: 400 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        { error: 'projectId is required' },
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
        { error: 'Project not found' },
        { status: 404 }
      );
    }

    // Get or create agent session
    const client = getPicoClawClient();
    const sessionKey = client.getSessionKey(user.id, projectId);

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
        // Create fresh session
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
          return NextResponse.json(
            { error: 'Failed to create agent session' },
            { status: 500 }
          );
        }
        sessionId = newSession.id;
      } else {
        sessionId = existingSession.id;
      }
    } else {
      sessionId = session.id;
    }

    // Build user-specific env overrides from MyVA onboarding config
    const { data: profile } = await supabase
      .from('profiles')
      .select('settings')
      .eq('id', user.id)
      .single();
    const myvaResult = await buildMyVAEnv(supabase, user.id, profile?.settings?.myva);
    if ('error' in myvaResult) {
      return NextResponse.json({ error: myvaResult.error }, { status: 400 });
    }

    const { providerOrder, env, myva } = myvaResult;
    const fallbackProviders = providerOrder.length
      ? providerOrder
      : [{ name: 'openrouter', primary: true, model: 'anthropic/claude-sonnet-4' }];

    let response: Awaited<ReturnType<typeof client.sendMessage>> | null = null;
    let lastError: unknown = null;
    for (const provider of fallbackProviders) {
      try {
        const attemptEnv = {
          ...env,
          PICOCLAW_AGENTS_DEFAULTS_PROVIDER: provider.name,
          PICOCLAW_AGENTS_DEFAULTS_MODEL:
            provider.model || myva.agents.defaults.model || 'anthropic/claude-sonnet-4',
        };
        response = await client.sendMessage(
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
      } catch (error) {
        lastError = error;
      }
    }

    if (!response) {
      return NextResponse.json(
        {
          error: 'All configured providers failed',
          details: lastError instanceof Error ? lastError.message : 'Unknown provider error',
        },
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
    });
  } catch (error) {
    console.error('[Agent Chat] Error:', error);

    if (error instanceof PicoClawError) {
      const status = error.code === 'TIMEOUT' ? 504 : 502;
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status }
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
