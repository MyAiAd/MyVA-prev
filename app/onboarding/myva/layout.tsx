import React from "react";
import { WizardShell } from "./_components/wizard-shell";

export default function MyVAOnboardingLayout({ children }: { children: React.ReactNode }) {
  return <WizardShell>{children}</WizardShell>;
}
