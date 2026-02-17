"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useWizard } from "./_components/wizard-context";

export default function OnboardingStartPage() {
  const router = useRouter();
  const { state, setState } = useWizard();

  const goCustom = () => {
    const next = state.enabled_sections.providers
      ? "/onboarding/myva/providers"
      : state.enabled_sections.web_tools
        ? "/onboarding/myva/web-tools"
        : state.enabled_sections.channels
          ? "/onboarding/myva/channels"
          : state.enabled_sections.mcp
            ? "/onboarding/myva/mcp"
            : "/onboarding/myva/review";
    router.push(next);
  };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Quick Start</CardTitle>
          <CardDescription>Get started in 2 minutes with just your OpenRouter API key.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button className="w-full sm:w-auto" onClick={() => router.push("/onboarding/myva/quick-start")}>
            Start Quick Setup
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Custom Setup</CardTitle>
          <CardDescription>Configure all settings and integrations.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border p-3">
            <p className="text-sm text-muted-foreground">
              AI Providers are strongly recommended for autonomous agent functionality.
            </p>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="section-providers">AI Providers</Label>
              <Switch
                id="section-providers"
                checked={state.enabled_sections.providers}
                onCheckedChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    quick_start: false,
                    enabled_sections: { ...prev.enabled_sections, providers: checked },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="section-web-tools">Web Tools</Label>
              <Switch
                id="section-web-tools"
                checked={state.enabled_sections.web_tools}
                onCheckedChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    enabled_sections: { ...prev.enabled_sections, web_tools: checked },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="section-channels">Communication Channels</Label>
              <Switch
                id="section-channels"
                checked={state.enabled_sections.channels}
                onCheckedChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    enabled_sections: { ...prev.enabled_sections, channels: checked },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label htmlFor="section-mcp">MCP Servers</Label>
              <Switch
                id="section-mcp"
                checked={state.enabled_sections.mcp}
                onCheckedChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    enabled_sections: { ...prev.enabled_sections, mcp: checked },
                  }))
                }
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={goCustom}>Continue</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
