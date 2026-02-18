export type MyVAProviderName = "openrouter" | "openai" | "anthropic" | "custom";

export interface MyVAProviderConfig {
  name: MyVAProviderName | string;
  primary: boolean;
  model: string;
  base_url: string | null;
  proxy: string | null;
}

export interface MyVAAgentDefaults {
  provider: string;
  model: string;
  max_tokens: number;
  temperature: number;
  max_tool_iterations: number;
  restrict_to_workspace: boolean;
  auto_escalation: boolean;
}

export interface MyVAWebToolsConfig {
  brave: { enabled: boolean; max_results: number };
  duckduckgo: { enabled: boolean; max_results: number };
}

export interface MyVAChannelConfig {
  enabled: boolean;
  allow_from: string[];
}

export interface MyVAChannelsConfig {
  telegram: MyVAChannelConfig;
  discord: MyVAChannelConfig;
  slack: MyVAChannelConfig;
  email: {
    enabled: boolean;
    allow_from: string[];
    smtp_host?: string | null;
    smtp_port?: number | null;
    smtp_username?: string | null;
  };
}

export interface MyVAMCPServer {
  name: string;
  transport: "stdio" | "http";
  command: string;
  args: string[];
  url?: string | null;
  enabled: boolean;
  env_vars: string[];
}

export interface MyVASettings {
  onboarded_at: string | null;
  quick_start: boolean;
  enabled_sections: {
    providers: boolean;
    web_tools: boolean;
    channels: boolean;
    mcp: boolean;
  };
  agents: {
    defaults: MyVAAgentDefaults;
    providers: MyVAProviderConfig[];
  };
  web_tools: MyVAWebToolsConfig;
  channels: MyVAChannelsConfig;
  mcp: {
    servers: MyVAMCPServer[];
  };
}

export interface MyVAOnboardingPayload {
  quick_start: boolean;
  enabled_sections: MyVASettings["enabled_sections"];
  agents: {
    defaults: MyVAAgentDefaults;
    providers: (MyVAProviderConfig & { api_key?: string })[];
  };
  web_tools: MyVASettings["web_tools"] & {
    brave_api_key?: string;
  };
  channels: MyVASettings["channels"] & {
    telegram_token?: string;
    discord_token?: string;
    slack_bot_token?: string;
    slack_app_token?: string;
    email_password?: string;
  };
  mcp: {
    servers: (MyVAMCPServer & { env_values?: Record<string, string> })[];
  };
}

export const DEFAULT_AGENTS: MyVASettings["agents"] = {
  defaults: {
    provider: "openrouter",
    model: "openai/gpt-4o",
    max_tokens: 4096,
    temperature: 0.7,
    max_tool_iterations: 10,
    restrict_to_workspace: true,
    auto_escalation: false,
  },
  providers: [
    {
      name: "openrouter",
      primary: true,
      model: "openai/gpt-4o",
      base_url: null,
      proxy: null,
    },
  ],
};

export const DEFAULT_MYVA_SETTINGS: MyVASettings = {
  onboarded_at: null,
  quick_start: false,
  enabled_sections: {
    providers: true,
    web_tools: false,
    channels: false,
    mcp: false,
  },
  agents: DEFAULT_AGENTS,
  web_tools: {
    brave: { enabled: false, max_results: 10 },
    duckduckgo: { enabled: false, max_results: 10 },
  },
  channels: {
    telegram: { enabled: false, allow_from: [] },
    discord: { enabled: false, allow_from: [] },
    slack: { enabled: false, allow_from: [] },
    email: { enabled: false, allow_from: [] },
  },
  mcp: { servers: [] },
};

export const PROVIDER_PRICING: Record<
  string,
  Record<string, { input: number; output: number }>
> = {
  openrouter: {},
  openai: {
    "gpt-4.1": { input: 0.002, output: 0.008 },
    "gpt-4o": { input: 0.005, output: 0.015 },
    "gpt-4.1-mini": { input: 0.0004, output: 0.0016 },
  },
  anthropic: {
    "claude-3-7-sonnet-20250219": { input: 0.003, output: 0.015 },
    "claude-3-5-sonnet-20241022": { input: 0.003, output: 0.015 },
    "claude-3-5-haiku-20241022": { input: 0.0008, output: 0.004 },
  },
};

export function sanitizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
}

export function detectEnvVars(command: string, args: string[]): string[] {
  const pattern = /\$\{([A-Z_]+)\}/g;
  const allText = [command].concat(args).join(" ");
  const dedupe: Record<string, boolean> = {};
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(allText)) !== null) {
    dedupe[match[1]] = true;
  }
  return Object.keys(dedupe);
}

export function providerKey(name: string): string {
  return `myva_provider_${sanitizeName(name)}_api_key`;
}

export function toolKey(name: string): string {
  return `myva_tool_${sanitizeName(name)}_api_key`;
}

export function channelKey(name: string): string {
  return `myva_channel_${sanitizeName(name)}_token`;
}

export function mcpEnvKey(server: string, envVar: string): string {
  return `myva_mcp_${sanitizeName(server)}_${sanitizeName(envVar)}`;
}

export function estimateMonthlyCost(inputCost: number, outputCost: number): number {
  // 1000 messages/month, avg 500 in + 500 out tokens => 500k tokens each side.
  // Pricing is per 1k tokens.
  const tokenUnits = 500;
  return (inputCost + outputCost) * tokenUnits;
}

export function coerceMyVASettings(settings: unknown): MyVASettings {
  const source = (settings as Partial<MyVASettings>) || {};
  return {
    ...DEFAULT_MYVA_SETTINGS,
    ...source,
    enabled_sections: {
      ...DEFAULT_MYVA_SETTINGS.enabled_sections,
      ...(source.enabled_sections || {}),
    },
    agents: {
      defaults: {
        ...DEFAULT_MYVA_SETTINGS.agents.defaults,
        ...(source.agents?.defaults || {}),
      },
      providers:
        source.agents?.providers && source.agents.providers.length > 0
          ? source.agents.providers
          : DEFAULT_MYVA_SETTINGS.agents.providers,
    },
    web_tools: {
      brave: {
        ...DEFAULT_MYVA_SETTINGS.web_tools.brave,
        ...(source.web_tools?.brave || {}),
      },
      duckduckgo: {
        ...DEFAULT_MYVA_SETTINGS.web_tools.duckduckgo,
        ...(source.web_tools?.duckduckgo || {}),
      },
    },
    channels: {
      telegram: {
        ...DEFAULT_MYVA_SETTINGS.channels.telegram,
        ...(source.channels?.telegram || {}),
      },
      discord: {
        ...DEFAULT_MYVA_SETTINGS.channels.discord,
        ...(source.channels?.discord || {}),
      },
      slack: {
        ...DEFAULT_MYVA_SETTINGS.channels.slack,
        ...(source.channels?.slack || {}),
      },
      email: {
        ...DEFAULT_MYVA_SETTINGS.channels.email,
        ...(source.channels?.email || {}),
      },
    },
    mcp: {
      servers: source.mcp?.servers || [],
    },
  };
}
