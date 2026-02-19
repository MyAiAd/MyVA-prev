"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWizard } from "../_components/wizard-context";

export default function ReviewPage() {
  const router = useRouter();
  const { state, setState, runTestAll, save, estimateProviderMonthly } = useWizard();
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ total: number; passed: number; failed: number } | null>(null);

  const totalCost = useMemo(() => {
    return state.agents.providers.reduce((sum, provider) => {
      const estimated = estimateProviderMonthly(provider.name, provider.model);
      return sum + (estimated || 0);
    }, 0);
  }, [state.agents.providers, estimateProviderMonthly]);

  const hasProvider = state.agents.providers.length > 0;

  const handleTestAll = async () => {
    setTesting(true);
    const result = await runTestAll();
    setSummary({ total: result.total, passed: result.passed, failed: result.failed });
    setState((prev) => ({ ...prev, acknowledgedFailures: result.failed === 0 }));
    setTesting(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    const result = await save();
    setSaving(false);
    if (result.success) {
      router.push("/dashboard?myvaReady=true");
    } else {
      setSaveError(result.message || "Save failed. Please try again.");
    }
  };

  const saveEnabled = hasProvider && (!!summary || state.acknowledgedFailures);
  const previousStep = state.enabled_sections.mcp
    ? "/onboarding/myva/mcp"
    : "/onboarding/myva/connections";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Review & Save</CardTitle>
        <CardDescription>Review your setup, run tests, and finish onboarding.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!hasProvider ? (
          <div className="rounded-md border border-red-500 bg-red-500/10 p-3 text-sm text-red-600">
            At least one AI provider is required for MyVA to run.
          </div>
        ) : null}

        <div className="rounded-md border p-4 space-y-2">
          <h3 className="font-medium">Providers ({state.agents.providers.length})</h3>
          {state.agents.providers.map((provider) => (
            <div className="text-sm" key={provider.name}>
              - {provider.name} {provider.primary ? "(primary)" : "(fallback)"} | model: {provider.model} | api key: configured
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Estimated monthly total: ${totalCost.toFixed(2)} (based on average usage assumptions).
          </p>
        </div>

        <div className="rounded-md border p-4 space-y-2">
          <h3 className="font-medium">Web Tools</h3>
          <div className="text-sm">Brave: {state.web_tools.brave.enabled ? "enabled" : "disabled"} (key: configured if set)</div>
          <div className="text-sm">DuckDuckGo: {state.web_tools.duckduckgo.enabled ? "enabled" : "disabled"}</div>
        </div>

        <div className="rounded-md border p-4 space-y-2">
          <h3 className="font-medium">Channels</h3>
          <div className="text-sm">Telegram: {state.channels.telegram.enabled ? "enabled" : "disabled"}</div>
          <div className="text-sm">Discord: {state.channels.discord.enabled ? "enabled" : "disabled"}</div>
          <div className="text-sm">Slack: {state.channels.slack.enabled ? "enabled" : "disabled"}</div>
          <div className="text-sm">Email: {state.channels.email?.enabled ? "enabled" : "disabled"}</div>
        </div>

        <div className="rounded-md border p-4 space-y-2">
          <h3 className="font-medium">MCP Servers</h3>
          <div className="text-sm">{state.mcp.servers.length} configured</div>
        </div>

        <div className="space-y-2 rounded-md border p-4">
          <Button onClick={handleTestAll} disabled={testing}>
            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Test All Configurations
          </Button>
          {summary ? (
            <div className="text-sm">
              {summary.passed} of {summary.total} tests passed.
              {summary.failed > 0 ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setState((prev) => ({ ...prev, acknowledgedFailures: true }))}
                  >
                    Acknowledge failures and continue
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          <div className="space-y-1">
            {Object.entries(state.testResults).map(([key, result]) => (
              <p key={key} className={`text-sm ${result.success ? "text-green-600" : "text-red-600"}`}>
                {result.success ? "✓" : "✗"} {key}: {result.message}
              </p>
            ))}
          </div>
        </div>

        {saveError ? (
          <div className="rounded-md border border-red-500 bg-red-500/10 p-3 text-sm text-red-600">
            {saveError}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push(previousStep)}>Back</Button>
          <Button onClick={handleSave} disabled={!saveEnabled || saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save & Finish
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
