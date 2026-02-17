"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useWizard } from "../_components/wizard-context";

export default function WebToolsPage() {
  const router = useRouter();
  const { state, setState, runTest } = useWizard();
  const [testing, setTesting] = useState(false);

  const handleBraveTest = async () => {
    setTesting(true);
    await runTest("tool:brave", "/api/onboarding/myva/test/brave", {
      apiKey: state.web_tools.brave_api_key,
    });
    setTesting(false);
  };

  const nextStep = state.enabled_sections.channels
    ? "/onboarding/myva/channels"
    : state.enabled_sections.mcp
      ? "/onboarding/myva/mcp"
      : "/onboarding/myva/review";

  const braveResult = state.testResults["tool:brave"];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Web Tools</CardTitle>
        <CardDescription>Configure search tools for web-enabled agent tasks.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="rounded-md border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="brave-enabled">Brave Search</Label>
            <Switch
              id="brave-enabled"
              checked={state.web_tools.brave.enabled}
              onCheckedChange={(checked) =>
                setState((prev) => ({
                  ...prev,
                  web_tools: { ...prev.web_tools, brave: { ...prev.web_tools.brave, enabled: checked } },
                }))
              }
            />
          </div>
          <Input
            type="password"
            value={state.web_tools.brave_api_key || ""}
            onChange={(e) =>
              setState((prev) => ({ ...prev, web_tools: { ...prev.web_tools, brave_api_key: e.target.value } }))
            }
            placeholder="Brave API key"
          />
          <div className="space-y-1">
            <Label>Max Results</Label>
            <Input
              type="number"
              min={1}
              value={state.web_tools.brave.max_results}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  web_tools: {
                    ...prev.web_tools,
                    brave: { ...prev.web_tools.brave, max_results: Number(e.target.value) || 1 },
                  },
                }))
              }
            />
          </div>
          <Button onClick={handleBraveTest} disabled={testing || !state.web_tools.brave_api_key?.trim()}>
            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Test Connection
          </Button>
          {braveResult ? (
            <p className={`text-sm ${braveResult.success ? "text-green-600" : "text-red-600"}`}>
              {braveResult.success ? "✓" : "✗"} {braveResult.message}
            </p>
          ) : null}
        </div>

        <div className="rounded-md border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="duck-enabled">DuckDuckGo</Label>
            <Switch
              id="duck-enabled"
              checked={state.web_tools.duckduckgo.enabled}
              onCheckedChange={(checked) =>
                setState((prev) => ({
                  ...prev,
                  web_tools: { ...prev.web_tools, duckduckgo: { ...prev.web_tools.duckduckgo, enabled: checked } },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label>Max Results</Label>
            <Input
              type="number"
              min={1}
              value={state.web_tools.duckduckgo.max_results}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  web_tools: {
                    ...prev.web_tools,
                    duckduckgo: { ...prev.web_tools.duckduckgo, max_results: Number(e.target.value) || 1 },
                  },
                }))
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push("/onboarding/myva/providers")}>Back</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => router.push(nextStep)}>Skip</Button>
            <Button onClick={() => router.push(nextStep)}>Continue</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
