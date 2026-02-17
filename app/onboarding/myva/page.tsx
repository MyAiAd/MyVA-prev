"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useWizard } from "./_components/wizard-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { coerceMyVASettings } from "@/lib/myva-onboarding";
import * as XLSX from "xlsx";

const PROVIDER_MODELS: Record<string, string> = {
  openrouter: "anthropic/claude-sonnet-4",
  openai: "gpt-4",
  anthropic: "claude-sonnet-4",
  custom: "custom-model",
};

type ServiceTemplateRow = {
  service_name: string;
  api_key_or_token: string;
  key_setup_url: string;
};

const SERVICE_TEMPLATE_ROWS: ServiceTemplateRow[] = [
  { service_name: "openrouter", api_key_or_token: "", key_setup_url: "https://openrouter.ai/keys" },
  { service_name: "openai", api_key_or_token: "", key_setup_url: "https://platform.openai.com/api-keys" },
  { service_name: "anthropic", api_key_or_token: "", key_setup_url: "https://console.anthropic.com/settings/keys" },
  {
    service_name: "custom_provider",
    api_key_or_token: "",
    key_setup_url: "https://platform.openai.com/api-keys",
  },
  { service_name: "brave_search", api_key_or_token: "", key_setup_url: "https://api.search.brave.com/" },
  {
    service_name: "telegram",
    api_key_or_token: "",
    key_setup_url: "https://core.telegram.org/bots/tutorial#getting-ready",
  },
  {
    service_name: "discord",
    api_key_or_token: "",
    key_setup_url: "https://discord.com/developers/applications",
  },
  {
    service_name: "slack",
    api_key_or_token: "",
    key_setup_url: "https://api.slack.com/apps",
  },
  {
    service_name: "email_smtp_password",
    api_key_or_token: "",
    key_setup_url: "https://support.google.com/accounts/answer/185833",
  },
];

function parseBool(value: string): boolean | null {
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return null;
}

function buildEmptyConfig() {
  const myva: any = {
    enabled_sections: { providers: false, web_tools: false, channels: false, mcp: false },
    agents: { providers: [] },
    web_tools: {
      brave: { enabled: false, max_results: 10 },
      duckduckgo: { enabled: false, max_results: 10 },
    },
    channels: {
      telegram: { enabled: false, allow_from: [] as string[] },
      discord: { enabled: false, allow_from: [] as string[] },
      slack: { enabled: false, allow_from: [] as string[] },
      email: { enabled: false, allow_from: [] as string[] },
    },
    mcp: { servers: [] },
  };
  return myva;
}

function buildConfigFromFlatFields(fields: Record<string, string>) {
  const myva = buildEmptyConfig();
  const upsertProvider = (name: string) => {
    const existing = myva.agents.providers.find((provider: any) => provider.name === name);
    if (existing) return existing;
    const next = {
      name,
      primary: myva.agents.providers.length === 0,
      model: PROVIDER_MODELS[name] || PROVIDER_MODELS.custom,
      base_url: null,
      proxy: null,
      api_key: "",
    };
    myva.agents.providers.push(next);
    return next;
  };

  Object.entries(fields).forEach(([field, value]) => {
    if (!value.trim()) return;
    if (field.startsWith("provider.")) {
      const [, providerName, property] = field.split(".");
      if (!providerName || !property) return;
      const provider = upsertProvider(providerName);
      if (property === "api_key") provider.api_key = value;
      if (property === "base_url") provider.base_url = value;
      if (property === "model") provider.model = value;
      if (property === "primary") {
        const primary = parseBool(value);
        if (primary === true) {
          myva.agents.providers = myva.agents.providers.map((item: any) => ({
            ...item,
            primary: item.name === providerName,
          }));
        }
      }
      return;
    }

    if (field === "web_tools.brave.api_key") myva.web_tools.brave_api_key = value;
    if (field === "web_tools.brave.enabled") {
      const parsed = parseBool(value);
      if (parsed !== null) myva.web_tools.brave.enabled = parsed;
    }
    if (field === "channels.telegram.token") myva.channels.telegram_token = value;
    if (field === "channels.discord.token") myva.channels.discord_token = value;
    if (field === "channels.slack.bot_token") myva.channels.slack_bot_token = value;
    if (field === "channels.email.smtp_password") myva.channels.email_password = value;
  });

  return { myva };
}

function normalizeServiceName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_").replace(/-/g, "_");
}

function buildConfigFromServiceRows(rows: ServiceTemplateRow[]) {
  const myva = buildEmptyConfig();

  const upsertProvider = (name: string) => {
    const existing = myva.agents.providers.find((provider: any) => provider.name === name);
    if (existing) return existing;
    const next = {
      name,
      primary: myva.agents.providers.length === 0,
      model: PROVIDER_MODELS[name] || PROVIDER_MODELS.custom,
      base_url: null,
      proxy: null,
      api_key: "",
    };
    myva.agents.providers.push(next);
    return next;
  };

  rows.forEach((row) => {
    const service = normalizeServiceName(row.service_name);
    const secret = (row.api_key_or_token || "").trim();
    if (!service || !secret) return;

    if (service === "openrouter" || service === "openai" || service === "anthropic" || service === "custom_provider") {
      const providerName = service === "custom_provider" ? "custom" : service;
      const provider = upsertProvider(providerName);
      provider.api_key = secret;
      return;
    }
    if (service === "brave_search" || service === "brave") {
      myva.web_tools.brave_api_key = secret;
      return;
    }
    if (service === "telegram") {
      myva.channels.telegram_token = secret;
      return;
    }
    if (service === "discord") {
      myva.channels.discord_token = secret;
      return;
    }
    if (service === "slack") {
      myva.channels.slack_bot_token = secret;
      return;
    }
    if (service === "email_smtp_password" || service === "smtp_password") {
      myva.channels.email_password = secret;
    }
  });

  return { myva };
}

function parseCsvToRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "")));
}

function parseCsvTemplateToConfig(text: string) {
  const rows = parseCsvToRows(text);
  if (rows.length === 0) throw new Error("CSV file is empty.");

  const headers = rows[0].map((header) => normalizeServiceName(header));
  const serviceIdx = headers.indexOf("service_name");
  const secretIdx =
    headers.indexOf("api_key_or_token") >= 0
      ? headers.indexOf("api_key_or_token")
      : headers.indexOf("api_key") >= 0
        ? headers.indexOf("api_key")
        : headers.indexOf("token");

  if (serviceIdx >= 0 && secretIdx >= 0) {
    const templateRows: ServiceTemplateRow[] = rows.slice(1).map((cells) => ({
      service_name: cells[serviceIdx] || "",
      api_key_or_token: cells[secretIdx] || "",
      key_setup_url: cells[headers.indexOf("key_setup_url")] || "",
    }));
    return buildConfigFromServiceRows(templateRows);
  }

  const fields: Record<string, string> = {};
  rows.forEach((cells, rowIndex) => {
    if (rowIndex === 0 && normalizeServiceName(cells[0] || "") === "field") return;
    if (cells.length < 2) return;
    const field = cells[0];
    const value = cells[1];
    if (!field) return;
    fields[field] = value || "";
  });
  return buildConfigFromFlatFields(fields);
}

function getCellValue(row: Record<string, unknown>, keyOptions: string[]): string {
  const entries = Object.entries(row);
  for (const option of keyOptions) {
    const match = entries.find(([key]) => normalizeServiceName(key) === normalizeServiceName(option));
    if (match) return String(match[1] || "").trim();
  }
  return "";
}

function parseExcelTemplateToConfig(data: ArrayBuffer) {
  const workbook = XLSX.read(data, { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
  if (rows.length === 0) throw new Error("Spreadsheet is empty.");

  const templateRows: ServiceTemplateRow[] = rows.map((row) => ({
    service_name: getCellValue(row, ["service_name", "service"]),
    api_key_or_token: getCellValue(row, ["api_key_or_token", "api_key", "token"]),
    key_setup_url: getCellValue(row, ["key_setup_url", "setup_url", "url"]),
  }));
  return buildConfigFromServiceRows(templateRows);
}

function downloadTemplate(filename: string, body: string, mimeType: string) {
  const blob = new Blob([body], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadExcelTemplate() {
  const worksheet = XLSX.utils.json_to_sheet(SERVICE_TEMPLATE_ROWS);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "MyVA Onboarding");
  XLSX.writeFile(workbook, "myva-onboarding-template.xlsx");
}

const TEMPLATE_CSV = [
  "service_name,api_key_or_token,key_setup_url",
  ...SERVICE_TEMPLATE_ROWS.map((row) => `${row.service_name},${row.api_key_or_token},${row.key_setup_url}`),
].join("\n");

const TEMPLATE_JSON = JSON.stringify(
  {
    version: "1.0",
    myva: {
      enabled_sections: { providers: true, web_tools: false, channels: false, mcp: false },
      agents: {
        providers: [
          {
            name: "openrouter",
            primary: true,
            model: "anthropic/claude-sonnet-4",
            base_url: null,
            proxy: null,
            api_key: "",
          },
        ],
      },
      web_tools: {
        brave: { enabled: false, max_results: 10 },
        duckduckgo: { enabled: false, max_results: 10 },
        brave_api_key: "",
      },
      channels: {
        telegram: { enabled: false, allow_from: [] },
        discord: { enabled: false, allow_from: [] },
        slack: { enabled: false, allow_from: [] },
        email: { enabled: false, allow_from: [] },
        telegram_token: "",
        discord_token: "",
        slack_bot_token: "",
        email_password: "",
      },
      mcp: { servers: [] },
    },
  },
  null,
  2
);

export default function OnboardingStartPage() {
  const router = useRouter();
  const { state, setState } = useWizard();
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [importingTemplate, setImportingTemplate] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const syncWizardFromImportedSettings = (settings: unknown) => {
    const imported = coerceMyVASettings(settings);
    setState((prev) => ({
      ...prev,
      quick_start: imported.quick_start,
      enabled_sections: imported.enabled_sections,
      agents: {
        defaults: imported.agents.defaults,
        providers: imported.agents.providers.map((provider) => ({ ...provider, api_key: "" })),
      },
      web_tools: {
        brave: imported.web_tools.brave,
        duckduckgo: imported.web_tools.duckduckgo,
        brave_api_key: "",
      },
      channels: {
        ...prev.channels,
        telegram: imported.channels.telegram,
        discord: imported.channels.discord,
        slack: imported.channels.slack,
        email: imported.channels.email,
        telegram_token: "",
        discord_token: "",
        slack_bot_token: "",
        slack_app_token: "",
        email_password: "",
      },
      mcp: {
        servers: imported.mcp.servers.map((server) => ({
          ...server,
          env_values: Object.fromEntries((server.env_vars || []).map((envName) => [envName, ""])),
        })),
      },
    }));
  };

  const handleTemplateUpload = async (file?: File | null) => {
    if (!file) return;
    setImportingTemplate(true);
    setImportNotice(null);

    try {
      const lowerName = file.name.toLowerCase();
      let config: any;

      if (lowerName.endsWith(".csv")) {
        const text = await file.text();
        config = parseCsvTemplateToConfig(text);
      } else if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
        const data = await file.arrayBuffer();
        config = parseExcelTemplateToConfig(data);
      } else {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed?.myva) config = parsed;
        else if (parsed?.config?.myva) config = parsed.config;
        else if (parsed?.values && typeof parsed.values === "object") {
          config = buildConfigFromFlatFields(parsed.values);
        } else {
          throw new Error("Template must include a myva object or values map.");
        }
      }

      const previewResponse = await fetch("/api/onboarding/myva/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const previewData = await previewResponse.json();
      if (!previewResponse.ok) throw new Error(previewData.message || "Invalid template file");

      const confirmed = window.confirm(
        `Will update ${previewData.preview.providers} providers, ${previewData.preview.web_tools} web tools, ` +
          `${previewData.preview.channels} channels, ${previewData.preview.mcp_servers} MCP servers.\n\n` +
          "Apply this template now?"
      );
      if (!confirmed) return;

      const applyResponse = await fetch("/api/onboarding/myva/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, confirm: true }),
      });
      const applyData = await applyResponse.json();
      if (!applyResponse.ok) throw new Error(applyData.message || "Template import failed");

      syncWizardFromImportedSettings(applyData.settings || previewData.settings || config.myva);
      setImportNotice("Template imported. You can continue through the wizard or jump to review.");
      setTemplateModalOpen(false);
    } catch (error) {
      setImportNotice(error instanceof Error ? error.message : "Failed to import template");
    } finally {
      setImportingTemplate(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Quick Start</CardTitle>
          <CardDescription>Get started in 2 minutes with just your OpenRouter API key.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button className="w-full sm:w-auto" onClick={() => router.push("/onboarding/myva/quick-start")}>
            Start Quick Setup
          </Button>
          <p className="text-sm text-muted-foreground">
            or{" "}
            <button
              type="button"
              className="text-primary underline"
              onClick={() => setTemplateModalOpen(true)}
            >
              upload a template
            </button>
          </p>
          {importNotice ? <p className="text-sm text-muted-foreground">{importNotice}</p> : null}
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

      <Dialog open={templateModalOpen} onOpenChange={setTemplateModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Upload Onboarding Template</DialogTitle>
            <DialogDescription>
              Download a template, fill your tokens/API keys in Google Sheets or Excel, then upload as CSV or Excel.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-md border p-3 text-sm text-muted-foreground">
              Supported uploads: <code>.json</code>, <code>.csv</code>, <code>.xlsx</code>, or <code>.xls</code>.
              The spreadsheet template includes a key-page URL column for quick setup links.
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => downloadTemplate("myva-onboarding-template.json", TEMPLATE_JSON, "application/json")}
              >
                Download JSON Template
              </Button>
              <Button
                variant="outline"
                onClick={() => downloadTemplate("myva-onboarding-template.csv", TEMPLATE_CSV, "text/csv")}
              >
                Download CSV Template
              </Button>
              <Button variant="outline" onClick={downloadExcelTemplate}>
                Download Excel Template
              </Button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,.xlsx,.xls"
              aria-label="Upload onboarding template file"
              title="Upload onboarding template file"
              className="hidden"
              onChange={(event) => handleTemplateUpload(event.target.files?.[0])}
            />

            <div className="flex justify-end">
              <Button onClick={() => fileInputRef.current?.click()} disabled={importingTemplate}>
                {importingTemplate ? "Importing..." : "Upload Completed Template"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
