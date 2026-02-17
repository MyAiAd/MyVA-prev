"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  coerceMyVASettings,
  DEFAULT_MYVA_SETTINGS,
  detectEnvVars,
  estimateMonthlyCost,
  MyVAOnboardingPayload,
  PROVIDER_PRICING,
} from "@/lib/myva-onboarding";

type TestResult = { success: boolean; message: string };

interface WizardState extends MyVAOnboardingPayload {
  testResults: Record<string, TestResult>;
  acknowledgedFailures: boolean;
}

interface WizardContextValue {
  state: WizardState;
  loading: boolean;
  setState: React.Dispatch<React.SetStateAction<WizardState>>;
  setTestResult: (key: string, result: TestResult) => void;
  runTest: (key: string, endpoint: string, payload: Record<string, unknown>) => Promise<TestResult>;
  runTestAll: () => Promise<{ total: number; passed: number; failed: number; details: Record<string, TestResult> }>;
  save: () => Promise<{ success: boolean; message: string }>;
  estimateProviderMonthly: (provider: string, model: string) => number | null;
}

const defaultState: WizardState = {
  quick_start: false,
  enabled_sections: DEFAULT_MYVA_SETTINGS.enabled_sections,
  agents: {
    defaults: DEFAULT_MYVA_SETTINGS.agents.defaults,
    providers: DEFAULT_MYVA_SETTINGS.agents.providers.map((provider) => ({ ...provider, api_key: "" })),
  },
  web_tools: {
    brave: DEFAULT_MYVA_SETTINGS.web_tools.brave,
    duckduckgo: DEFAULT_MYVA_SETTINGS.web_tools.duckduckgo,
    brave_api_key: "",
  },
  channels: {
    telegram: DEFAULT_MYVA_SETTINGS.channels.telegram,
    discord: DEFAULT_MYVA_SETTINGS.channels.discord,
    slack: DEFAULT_MYVA_SETTINGS.channels.slack,
    email: DEFAULT_MYVA_SETTINGS.channels.email,
    telegram_token: "",
    discord_token: "",
    slack_bot_token: "",
    slack_app_token: "",
    email_password: "",
  },
  mcp: {
    servers: [],
  },
  testResults: {},
  acknowledgedFailures: false,
};

const WizardContext = createContext<WizardContextValue | null>(null);
const SESSION_KEY = "myva_onboarding_wizard_v1";

export function WizardProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<WizardState>(defaultState);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const fromSession = sessionStorage.getItem(SESSION_KEY);
        if (fromSession && mounted) {
          setState((prev) => ({ ...prev, ...(JSON.parse(fromSession) as Partial<WizardState>) }));
        }

        const response = await fetch("/api/onboarding/myva/status");
        if (!response.ok) return;
        const data = await response.json();
        if (!mounted || !data?.settings) return;

        const existing = coerceMyVASettings(data.settings);
        setState((prev) => ({
          ...prev,
          quick_start: existing.quick_start,
          enabled_sections: existing.enabled_sections,
          agents: {
            defaults: existing.agents.defaults,
            providers: existing.agents.providers.map((provider) => ({ ...provider, api_key: "" })),
          },
          web_tools: {
            brave: existing.web_tools.brave,
            duckduckgo: existing.web_tools.duckduckgo,
            brave_api_key: "",
          },
          channels: {
            ...prev.channels,
            telegram: existing.channels.telegram,
            discord: existing.channels.discord,
            slack: existing.channels.slack,
            email: existing.channels.email,
          },
          mcp: {
            servers: existing.mcp.servers.map((server) => ({
              ...server,
              env_values: Object.fromEntries((server.env_vars || []).map((envName) => [envName, ""])),
            })),
          },
        }));
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
  }, [state, loading]);

  const setTestResult = (key: string, result: TestResult) => {
    setState((prev) => ({
      ...prev,
      testResults: { ...prev.testResults, [key]: result },
    }));
  };

  const runTest = async (key: string, endpoint: string, payload: Record<string, unknown>) => {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as TestResult;
      setTestResult(key, result);
      return result;
    } catch (error) {
      const fallback = {
        success: false,
        message: error instanceof Error ? error.message : "Test failed",
      };
      setTestResult(key, fallback);
      return fallback;
    }
  };

  const runTestAll = async () => {
    const jobs: Array<{ key: string; endpoint: string; payload: Record<string, unknown> }> = [];

    for (const provider of state.agents.providers) {
      if (!provider.api_key?.trim()) continue;
      jobs.push({
        key: `provider:${provider.name}`,
        endpoint: `/api/onboarding/myva/test/${provider.name === "custom" ? "openai" : provider.name}`,
        payload:
          provider.name === "openai" || provider.name === "custom"
            ? { apiKey: provider.api_key, baseUrl: provider.base_url || undefined }
            : { apiKey: provider.api_key },
      });
    }

    if (state.web_tools.brave.enabled && state.web_tools.brave_api_key?.trim()) {
      jobs.push({
        key: "tool:brave",
        endpoint: "/api/onboarding/myva/test/brave",
        payload: { apiKey: state.web_tools.brave_api_key },
      });
    }
    if (state.channels.telegram.enabled && state.channels.telegram_token?.trim()) {
      jobs.push({
        key: "channel:telegram",
        endpoint: "/api/onboarding/myva/test/telegram",
        payload: { token: state.channels.telegram_token },
      });
    }
    if (state.channels.discord.enabled && state.channels.discord_token?.trim()) {
      jobs.push({
        key: "channel:discord",
        endpoint: "/api/onboarding/myva/test/discord",
        payload: { token: state.channels.discord_token },
      });
    }
    if (state.channels.slack.enabled && state.channels.slack_bot_token?.trim()) {
      jobs.push({
        key: "channel:slack",
        endpoint: "/api/onboarding/myva/test/slack",
        payload: { token: state.channels.slack_bot_token },
      });
    }

    for (const server of state.mcp.servers) {
      jobs.push({
        key: `mcp:${server.name}`,
        endpoint: "/api/onboarding/myva/test/mcp",
        payload: {
          name: server.name,
          transport: server.transport,
          command: server.command,
          url: server.url,
        },
      });
    }

    const details: Record<string, TestResult> = {};
    const settled = await Promise.allSettled(jobs.map((job) => runTest(job.key, job.endpoint, job.payload)));
    settled.forEach((result, i) => {
      if (result.status === "fulfilled") details[jobs[i].key] = result.value;
      else details[jobs[i].key] = { success: false, message: "Test failed" };
    });

    const total = jobs.length;
    const passed = Object.values(details).filter((x) => x.success).length;
    const failed = total - passed;
    return { total, passed, failed, details };
  };

  const save = async () => {
    const response = await fetch("/api/onboarding/myva", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    const data = await response.json();
    return { success: response.ok && data.success, message: data.message || "Save failed" };
  };

  const estimateProviderMonthly = (provider: string, model: string) => {
    const table = PROVIDER_PRICING[provider];
    if (!table) return null;
    const pricing = table[model];
    if (!pricing) return null;
    return estimateMonthlyCost(pricing.input, pricing.output);
  };

  const value = useMemo<WizardContextValue>(
    () => ({
      state,
      loading,
      setState,
      setTestResult,
      runTest,
      runTestAll,
      save,
      estimateProviderMonthly,
    }),
    [state, loading]
  );

  return <WizardContext.Provider value={value}>{children}</WizardContext.Provider>;
}

export function useWizard() {
  const context = useContext(WizardContext);
  if (!context) throw new Error("useWizard must be used inside WizardProvider");
  return context;
}

export function useMCPEnvAutoDetect(server: { command: string; args: string[] }) {
  return detectEnvVars(server.command, server.args);
}
