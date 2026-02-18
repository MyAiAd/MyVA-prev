"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWizard } from "../_components/wizard-context";

const AVAILABLE = ["openrouter", "openai", "anthropic", "custom"] as const;

const MODEL_OPTIONS: Record<string, string[]> = {
  openrouter: [
    "openai/gpt-4o",
    "openai/gpt-4.1",
    "openai/gpt-4.1-mini",
    "anthropic/claude-3.7-sonnet",
    "google/gemini-2.0-flash-001",
  ],
  openai: ["gpt-4o", "gpt-4.1", "gpt-4.1-mini"],
  anthropic: ["claude-3-7-sonnet-20250219", "claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022"],
  custom: ["custom-model"],
};

export default function ProvidersPage() {
  const router = useRouter();
  const { state, setState, runTest, estimateProviderMonthly } = useWizard();
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState<Record<string, boolean>>({});

  const selected = useMemo(() => new Set(state.agents.providers.map((p) => p.name)), [state.agents.providers]);

  const toggleProvider = (name: string) => {
    setState((prev) => {
      const exists = prev.agents.providers.find((p) => p.name === name);
      if (exists) {
        const next = prev.agents.providers.filter((p) => p.name !== name);
        if (next.length > 0 && !next.some((p) => p.primary)) next[0].primary = true;
        return { ...prev, agents: { ...prev.agents, providers: next } };
      }
      return {
        ...prev,
        agents: {
          ...prev.agents,
          providers: [
            ...prev.agents.providers,
            {
              name,
              primary: prev.agents.providers.length === 0,
              model: MODEL_OPTIONS[name][0],
              base_url: null,
              proxy: null,
              api_key: "",
            },
          ],
        },
      };
    });
  };

  const updateProvider = (name: string, patch: Record<string, unknown>) => {
    setState((prev) => ({
      ...prev,
      agents: {
        ...prev.agents,
        providers: prev.agents.providers.map((provider) =>
          provider.name === name ? { ...provider, ...patch } : provider
        ),
      },
    }));
  };

  const setPrimary = (name: string) => {
    setState((prev) => ({
      ...prev,
      agents: {
        ...prev.agents,
        defaults: {
          ...prev.agents.defaults,
          provider: name,
          model: prev.agents.providers.find((p) => p.name === name)?.model || prev.agents.defaults.model,
        },
        providers: prev.agents.providers.map((provider) => ({ ...provider, primary: provider.name === name })),
      },
    }));
  };

  const runProviderTest = async (provider: any) => {
    setTestingKey(provider.name);
    const endpoint = provider.name === "custom" ? "openai" : provider.name;
    await runTest(`provider:${provider.name}`, `/api/onboarding/myva/test/${endpoint}`, {
      apiKey: provider.api_key,
      baseUrl: provider.base_url || undefined,
    });
    setTestingKey(null);
  };

  const canContinue = state.agents.providers.length > 0 && state.agents.providers.every((p) => (p.api_key || "").trim().length > 0);

  const nextStep = state.enabled_sections.web_tools
    ? "/onboarding/myva/web-tools"
    : state.enabled_sections.channels
      ? "/onboarding/myva/channels"
      : state.enabled_sections.mcp
        ? "/onboarding/myva/mcp"
        : "/onboarding/myva/review";

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI Providers</CardTitle>
        <CardDescription>Select one or more providers and choose a primary fallback order.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-2">
          {AVAILABLE.map((provider) => (
            <label key={provider} className="flex items-center gap-2 rounded border p-3">
              <input type="checkbox" checked={selected.has(provider)} onChange={() => toggleProvider(provider)} />
              <span className="capitalize">{provider === "openrouter" ? "OpenRouter (recommended)" : provider}</span>
            </label>
          ))}
        </div>

        <div className="space-y-4">
          {state.agents.providers.map((provider) => {
            const testResult = state.testResults[`provider:${provider.name}`];
            const monthly = estimateProviderMonthly(provider.name, provider.model);
            return (
              <div key={provider.name} className="rounded-md border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium capitalize">{provider.name}</h3>
                  <label className="text-sm flex items-center gap-2">
                    <input
                      type="radio"
                      checked={provider.primary}
                      onChange={() => setPrimary(provider.name)}
                      name="primary-provider"
                    />
                    Primary
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>API Key</Label>
                    <div className="relative">
                      <Input
                        type={showSecret[provider.name] ? "text" : "password"}
                        value={provider.api_key || ""}
                        onChange={(e) => updateProvider(provider.name, { api_key: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((prev) => ({ ...prev, [provider.name]: !prev[provider.name] }))}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                      >
                        {showSecret[provider.name] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Model</Label>
                    <Select value={provider.model} onValueChange={(value) => updateProvider(provider.name, { model: value })}>
                      <SelectTrigger><SelectValue placeholder="Select model" /></SelectTrigger>
                      <SelectContent>
                        {(MODEL_OPTIONS[provider.name] || MODEL_OPTIONS.custom).map((model) => (
                          <SelectItem value={model} key={model}>{model}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Base URL (optional)</Label>
                    <Input
                      value={provider.base_url || ""}
                      onChange={(e) => updateProvider(provider.name, { base_url: e.target.value || null })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Proxy (optional)</Label>
                    <Input
                      value={provider.proxy || ""}
                      onChange={(e) => updateProvider(provider.name, { proxy: e.target.value || null })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Temperature</Label>
                    <Input
                      type="number"
                      min={0}
                      max={1}
                      step={0.1}
                      value={state.agents.defaults.temperature}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          agents: {
                            ...prev.agents,
                            defaults: { ...prev.agents.defaults, temperature: Number(e.target.value) || 0 },
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Max Tokens</Label>
                    <Input
                      type="number"
                      min={1}
                      value={state.agents.defaults.max_tokens}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          agents: {
                            ...prev.agents,
                            defaults: { ...prev.agents.defaults, max_tokens: Number(e.target.value) || 1 },
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-muted-foreground">
                    {monthly !== null ? (
                      <>
                        ${monthly.toFixed(2)} / month estimate
                        {" • "}
                        <span className="underline" title="Based on average usage assumptions. Actual costs vary.">
                          How calculated
                        </span>
                      </>
                    ) : (
                      "Pricing estimate unavailable for this model."
                    )}
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => runProviderTest(provider)}
                    disabled={testingKey === provider.name || !(provider.api_key || "").trim()}
                  >
                    {testingKey === provider.name ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Test Connection
                  </Button>
                </div>
                {testResult ? (
                  <p className={`text-sm ${testResult.success ? "text-green-600" : "text-red-600"}`}>
                    {testResult.success ? "✓" : "✗"} {testResult.message}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push("/onboarding/myva")}>Back</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => router.push(nextStep)}>Skip</Button>
            <Button disabled={!canContinue} onClick={() => router.push(nextStep)}>Continue</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
