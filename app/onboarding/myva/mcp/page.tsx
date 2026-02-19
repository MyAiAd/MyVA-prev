"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMCPEnvAutoDetect, useWizard } from "../_components/wizard-context";

function MCPRow({
  server,
  index,
  onChange,
  onDelete,
  onTest,
  testing,
  testResult,
}: any) {
  const envVars = useMCPEnvAutoDetect(server);

  return (
    <div className="rounded-md border p-4 space-y-3">
      <div className="flex items-center justify-between">
        <Label>Server #{index + 1}</Label>
        <button type="button" className="text-red-600" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder="Name" value={server.name} onChange={(e) => onChange({ ...server, name: e.target.value })} />
        <Select value={server.transport} onValueChange={(value) => onChange({ ...server, transport: value })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="stdio">stdio</SelectItem>
            <SelectItem value="http">http</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {server.transport === "stdio" ? (
        <div className="grid gap-2">
          <Input
            placeholder="Command (e.g. npx)"
            value={server.command}
            onChange={(e) => onChange({ ...server, command: e.target.value })}
          />
          <Input
            placeholder="Args separated by spaces (e.g. -y @modelcontextprotocol/server-filesystem /tmp)"
            value={server.args.join(" ")}
            onChange={(e) => onChange({ ...server, args: e.target.value.split(" ").filter(Boolean) })}
          />
          <p className="text-xs text-muted-foreground">
            Use ${"{VAR_NAME}"} for secrets (e.g., --api-key=${"{API_KEY}"}).
          </p>
        </div>
      ) : (
        <Input placeholder="Server URL" value={server.url || ""} onChange={(e) => onChange({ ...server, url: e.target.value })} />
      )}
      <div className="flex items-center justify-between">
        <Label>Enabled</Label>
        <Switch checked={server.enabled} onCheckedChange={(checked) => onChange({ ...server, enabled: checked })} />
      </div>

      {envVars.length > 0 ? (
        <div className="space-y-2 rounded bg-muted/50 p-3">
          <p className="text-xs font-medium">Detected env vars: {envVars.join(", ")}</p>
          {envVars.map((envName) => (
            <Input
              key={envName}
              placeholder={`${envName} value`}
              type="password"
              value={server.env_values?.[envName] || ""}
              onChange={(e) =>
                onChange({
                  ...server,
                  env_vars: envVars,
                  env_values: { ...(server.env_values || {}), [envName]: e.target.value },
                })
              }
            />
          ))}
        </div>
      ) : null}

      <Button variant="secondary" onClick={onTest} disabled={testing}>
        {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Test Connection
      </Button>
      {testResult ? (
        <p className={`text-sm ${testResult.success ? "text-green-600" : "text-red-600"}`}>
          {testResult.success ? "✓" : "✗"} {testResult.message}
        </p>
      ) : null}
    </div>
  );
}

export default function MCPPage() {
  const router = useRouter();
  const { state, setState, runTest } = useWizard();
  const [testing, setTesting] = useState<string | null>(null);

  const addServer = () => {
    setState((prev) => ({
      ...prev,
      mcp: {
        servers: [
          ...prev.mcp.servers,
          {
            name: "",
            transport: "stdio",
            command: "",
            args: [],
            url: "",
            enabled: true,
            env_vars: [],
            env_values: {},
          },
        ],
      },
    }));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>MCP Servers</CardTitle>
        <CardDescription>
          Only add MCP servers from sources you trust. Configure env var placeholders for secrets.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border border-yellow-500 bg-yellow-500/10 p-3 text-sm">
          Only add MCP servers from sources you trust.
        </div>
        <Button variant="outline" onClick={addServer}>
          <Plus className="mr-2 h-4 w-4" />
          Add Server
        </Button>
        <div className="space-y-4">
          {state.mcp.servers.map((server, index) => (
            <MCPRow
              key={`${server.name}-${index}`}
              server={server}
              index={index}
              testing={testing === `${index}`}
              testResult={state.testResults[`mcp:${server.name || index}`]}
              onDelete={() =>
                setState((prev) => ({
                  ...prev,
                  mcp: { servers: prev.mcp.servers.filter((_, i) => i !== index) },
                }))
              }
              onChange={(next: any) =>
                setState((prev) => ({
                  ...prev,
                  mcp: {
                    servers: prev.mcp.servers.map((item, i) => (i === index ? next : item)),
                  },
                }))
              }
              onTest={async () => {
                setTesting(`${index}`);
                await runTest(`mcp:${server.name || index}`, "/api/onboarding/myva/test/mcp", {
                  name: server.name,
                  transport: server.transport,
                  command: server.command,
                  url: server.url,
                });
                setTesting(null);
              }}
            />
          ))}
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={() => router.push("/onboarding/myva/connections")}>Back</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => router.push("/onboarding/myva/review")}>Skip</Button>
            <Button onClick={() => router.push("/onboarding/myva/review")}>Continue</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
