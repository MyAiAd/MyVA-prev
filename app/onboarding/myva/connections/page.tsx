"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConnectionsSection } from "@/components/settings/ConnectionsSection";
import { useWizard } from "../_components/wizard-context";

export default function ConnectionsPage() {
  const router = useRouter();
  const { state } = useWizard();

  const previousStep = state.enabled_sections.channels
    ? "/onboarding/myva/channels"
    : state.enabled_sections.web_tools
      ? "/onboarding/myva/web-tools"
      : state.enabled_sections.providers
        ? "/onboarding/myva/providers"
        : "/onboarding/myva";

  const nextStep = state.enabled_sections.mcp ? "/onboarding/myva/mcp" : "/onboarding/myva/review";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Service Connections</CardTitle>
        <CardDescription>
          Connect productivity, social, and property services so MyVA can execute automations for this user.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-md border p-3 text-sm text-muted-foreground">
          You can revisit these connections later in Settings. OAuth redirects return to this step automatically.
        </div>

        <ConnectionsSection
          oauthReturnPath="/onboarding/myva/connections?section=connections"
          postActionPath="/onboarding/myva/connections"
        />

        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push(previousStep)}>
            Back
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => router.push(nextStep)}>
              Skip
            </Button>
            <Button onClick={() => router.push(nextStep)}>Continue</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

