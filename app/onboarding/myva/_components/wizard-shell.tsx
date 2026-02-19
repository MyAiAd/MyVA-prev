"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { Loader2 } from "lucide-react";
import { WizardProvider, useWizard } from "./wizard-context";

const STEP_ORDER = [
  "/onboarding/myva",
  "/onboarding/myva/providers",
  "/onboarding/myva/web-tools",
  "/onboarding/myva/channels",
  "/onboarding/myva/connections",
  "/onboarding/myva/mcp",
  "/onboarding/myva/review",
];

function ShellBody({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { loading } = useWizard();

  useEffect(() => {
    if (!authLoading && !user) router.replace("/auth");
  }, [authLoading, user, router]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "Configuration not saved. Are you sure?";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const index = Math.max(0, STEP_ORDER.indexOf(pathname));
  const progress = Math.round(((index + 1) / STEP_ORDER.length) * 100);

  return (
    <div className="min-h-screen bg-background px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-foreground">MyVA Setup Wizard</h1>
          <p className="text-sm text-muted-foreground">
            Step {Math.min(index + 1, STEP_ORDER.length)} of {STEP_ORDER.length}
          </p>
          <div className="h-2 w-full rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function WizardShell({ children }: { children: React.ReactNode }) {
  return (
    <WizardProvider>
      <ShellBody>{children}</ShellBody>
    </WizardProvider>
  );
}
