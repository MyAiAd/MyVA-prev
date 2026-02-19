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

function ChannelBlock({
  title,
  enabled,
  onEnabled,
  token,
  onToken,
  allowFrom,
  onAllowFrom,
  onTest,
  testing,
  result,
}: {
  title: string;
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  token: string;
  onToken: (value: string) => void;
  allowFrom: string[];
  onAllowFrom: (value: string[]) => void;
  onTest: () => void;
  testing: boolean;
  result?: { success: boolean; message: string };
}) {
  return (
    <div className="rounded-md border p-4 space-y-3">
      <div className="flex items-center justify-between">
        <Label>{title}</Label>
        <Switch checked={enabled} onCheckedChange={onEnabled} />
      </div>
      <Input type="password" value={token} onChange={(e) => onToken(e.target.value)} placeholder={`${title} token`} />
      <Input
        value={allowFrom.join(",")}
        onChange={(e) => onAllowFrom(e.target.value.split(",").map((x) => x.trim()).filter(Boolean))}
        placeholder="Allow-from list (comma separated)"
      />
      <Button variant="secondary" onClick={onTest} disabled={!enabled || !token.trim() || testing}>
        {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Test Connection
      </Button>
      {result ? (
        <p className={`text-sm ${result.success ? "text-green-600" : "text-red-600"}`}>
          {result.success ? "✓" : "✗"} {result.message}
        </p>
      ) : null}
    </div>
  );
}

export default function ChannelsPage() {
  const router = useRouter();
  const { state, setState, runTest } = useWizard();
  const [testing, setTesting] = useState<string | null>(null);

  const testChannel = async (name: "telegram" | "discord" | "slack", token: string) => {
    setTesting(name);
    await runTest(`channel:${name}`, `/api/onboarding/myva/test/${name}`, { token });
    setTesting(null);
  };

  const nextStep = "/onboarding/myva/connections";
  const previousStep = state.enabled_sections.web_tools
    ? "/onboarding/myva/web-tools"
    : "/onboarding/myva/providers";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Communication Channels</CardTitle>
        <CardDescription>Enable and validate channels where MyVA can interact.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ChannelBlock
          title="Telegram"
          enabled={state.channels.telegram.enabled}
          onEnabled={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, telegram: { ...prev.channels.telegram, enabled: value } },
            }))
          }
          token={state.channels.telegram_token || ""}
          onToken={(value) => setState((prev) => ({ ...prev, channels: { ...prev.channels, telegram_token: value } }))}
          allowFrom={state.channels.telegram.allow_from}
          onAllowFrom={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, telegram: { ...prev.channels.telegram, allow_from: value } },
            }))
          }
          onTest={() => testChannel("telegram", state.channels.telegram_token || "")}
          testing={testing === "telegram"}
          result={state.testResults["channel:telegram"]}
        />

        <ChannelBlock
          title="Discord"
          enabled={state.channels.discord.enabled}
          onEnabled={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, discord: { ...prev.channels.discord, enabled: value } },
            }))
          }
          token={state.channels.discord_token || ""}
          onToken={(value) => setState((prev) => ({ ...prev, channels: { ...prev.channels, discord_token: value } }))}
          allowFrom={state.channels.discord.allow_from}
          onAllowFrom={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, discord: { ...prev.channels.discord, allow_from: value } },
            }))
          }
          onTest={() => testChannel("discord", state.channels.discord_token || "")}
          testing={testing === "discord"}
          result={state.testResults["channel:discord"]}
        />

        <ChannelBlock
          title="Slack"
          enabled={state.channels.slack.enabled}
          onEnabled={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, slack: { ...prev.channels.slack, enabled: value } },
            }))
          }
          token={state.channels.slack_bot_token || ""}
          onToken={(value) => setState((prev) => ({ ...prev, channels: { ...prev.channels, slack_bot_token: value } }))}
          allowFrom={state.channels.slack.allow_from}
          onAllowFrom={(value) =>
            setState((prev) => ({
              ...prev,
              channels: { ...prev.channels, slack: { ...prev.channels.slack, allow_from: value } },
            }))
          }
          onTest={() => testChannel("slack", state.channels.slack_bot_token || "")}
          testing={testing === "slack"}
          result={state.testResults["channel:slack"]}
        />

        <div className="rounded-md border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <Label>Email (SMTP)</Label>
            <Switch
              checked={state.channels.email.enabled}
              onCheckedChange={(value) =>
                setState((prev) => ({
                  ...prev,
                  channels: {
                    ...prev.channels,
                    email: { ...prev.channels.email, enabled: value },
                  },
                }))
              }
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              placeholder="SMTP Host"
              value={state.channels.email.smtp_host || ""}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  channels: { ...prev.channels, email: { ...prev.channels.email, smtp_host: e.target.value } },
                }))
              }
            />
            <Input
              type="number"
              placeholder="SMTP Port"
              value={state.channels.email.smtp_port || ""}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  channels: {
                    ...prev.channels,
                    email: { ...prev.channels.email, smtp_port: Number(e.target.value) || null },
                  },
                }))
              }
            />
            <Input
              placeholder="SMTP Username"
              value={state.channels.email.smtp_username || ""}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  channels: {
                    ...prev.channels,
                    email: { ...prev.channels.email, smtp_username: e.target.value },
                  },
                }))
              }
            />
            <Input
              type="password"
              placeholder="SMTP Password"
              value={state.channels.email_password || ""}
              onChange={(e) =>
                setState((prev) => ({ ...prev, channels: { ...prev.channels, email_password: e.target.value } }))
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push(previousStep)}>Back</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => router.push(nextStep)}>Skip</Button>
            <Button onClick={() => router.push(nextStep)}>Continue</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
