"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWizard } from "../_components/wizard-context";

export default function QuickStartPage() {
  const router = useRouter();
  const { state, setState, runTest, save } = useWizard();
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  const provider = state.agents.providers.find((p) => p.name === "openrouter") || state.agents.providers[0];
  const key = provider?.api_key || "";

  const setKey = (value: string) => {
    setState((prev) => ({
      ...prev,
      quick_start: true,
      enabled_sections: { providers: true, web_tools: false, channels: false, mcp: false },
      agents: {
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
            api_key: value,
          },
        ],
      },
    }));
  };

  const testConnection = async () => {
    setTesting(true);
    await runTest("provider:openrouter", "/api/onboarding/myva/test/openrouter", { apiKey: key });
    setTesting(false);
  };

  const handleSave = async () => {
    setSaving(true);
    const result = await save();
    setSaving(false);
    if (result.success) {
      router.push("/dashboard?myvaReady=true");
    }
  };

  const testResult = state.testResults["provider:openrouter"];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick Start</CardTitle>
        <CardDescription>Enter your OpenRouter API key to get started.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="quick-openrouter-key">OpenRouter API Key</Label>
          <div className="relative">
            <Input
              id="quick-openrouter-key"
              type={showKey ? "text" : "password"}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-or-v1-..."
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <Link href="https://openrouter.ai/keys" target="_blank" className="text-sm text-primary underline">
            Get an API key at openrouter.ai
          </Link>
        </div>

        {testResult && (
          <div className={`rounded-md border p-3 text-sm ${testResult.success ? "border-green-500" : "border-red-500"}`}>
            {testResult.success ? "✓" : "✗"} {testResult.message}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => router.push("/onboarding/myva")}>
            Back
          </Button>
          <Button variant="secondary" onClick={testConnection} disabled={!key.trim() || testing}>
            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Test Connection
          </Button>
          <Button onClick={handleSave} disabled={!key.trim() || saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save & Finish
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
