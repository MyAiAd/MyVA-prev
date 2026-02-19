'use client';

/**
 * US-020: Connections Section
 * Shows all available service connections with Connect/Disconnect actions.
 * Groups: Productivity, AI Tools, Social Media
 */

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

interface ConnectionStatus {
  connected: boolean;
  display_name?: string;
  connected_at?: string;
  loading: boolean;
  error?: string;
}

type ServiceId =
  | 'google'
  | 'hubspot'
  | 'openai'
  | 'heygen'
  | 'tavily'
  | 'rentcast'
  | 'apex27'
  | 'street'
  | 'twitter'
  | 'linkedin'
  | 'instagram'
  | 'youtube';

type AuthMode = 'oauth' | 'apikey';

interface ServiceConfig {
  id: ServiceId;
  name: string;
  description: string;
  icon: string;
  mode: AuthMode;
  keyLabel?: string;
  keyPlaceholder?: string;
  keyLink?: string;
  keyLinkLabel?: string;
  apiPath: string;
  oauthPath?: string;
}

// ─────────────────────────────────────────────
// Service definitions
// ─────────────────────────────────────────────

const SERVICES: { category: string; services: ServiceConfig[] }[] = [
  {
    category: 'Productivity',
    services: [
      {
        id: 'google',
        name: 'Google Workspace',
        description: 'Gmail, Calendar, Drive, Docs, Sheets — covers email, calendar, documents, and YouTube.',
        icon: '🔵',
        mode: 'oauth',
        apiPath: '/api/connections/google',
        oauthPath: '/api/connections/google',
      },
      {
        id: 'hubspot',
        name: 'HubSpot CRM',
        description: 'Contacts, companies, deals, and lists.',
        icon: '🟠',
        mode: 'oauth',
        apiPath: '/api/connections/hubspot',
        oauthPath: '/api/connections/hubspot',
      },
    ],
  },
  {
    category: 'AI Tools',
    services: [
      {
        id: 'openai',
        name: 'OpenAI',
        description: 'AI image generation and editing (DALL·E).',
        icon: '🤖',
        mode: 'apikey',
        keyLabel: 'OpenAI API Key',
        keyPlaceholder: 'sk-...',
        keyLink: 'https://platform.openai.com/api-keys',
        keyLinkLabel: 'platform.openai.com',
        apiPath: '/api/connections/openai',
      },
      {
        id: 'heygen',
        name: 'HeyGen',
        description: 'AI avatar video creation with your likeness.',
        icon: '🎬',
        mode: 'apikey',
        keyLabel: 'HeyGen API Key',
        keyPlaceholder: 'Enter your HeyGen API key',
        keyLink: 'https://app.heygen.com/settings?nav=API',
        keyLinkLabel: 'app.heygen.com',
        apiPath: '/api/connections/heygen',
      },
      {
        id: 'tavily',
        name: 'Tavily',
        description: 'Web research and search for content creation.',
        icon: '🔍',
        mode: 'apikey',
        keyLabel: 'Tavily API Key',
        keyPlaceholder: 'tvly-...',
        keyLink: 'https://app.tavily.com/home',
        keyLinkLabel: 'app.tavily.com',
        apiPath: '/api/connections/tavily',
      },
    ],
  },
  {
    category: 'Property Data',
    services: [
      {
        id: 'rentcast',
        name: 'RentCast',
        description: 'US rental market data — rent estimates, market trends, and listings.',
        icon: '🏠',
        mode: 'apikey',
        keyLabel: 'RentCast API Key',
        keyPlaceholder: 'Enter your RentCast API key',
        keyLink: 'https://app.rentcast.io/app/api-access',
        keyLinkLabel: 'app.rentcast.io',
        apiPath: '/api/connections/rentcast',
      },
      {
        id: 'apex27',
        name: 'Apex27',
        description: 'UK estate/property listing data for agency and portfolio operations.',
        icon: '🏢',
        mode: 'apikey',
        keyLabel: 'Apex27 API Key',
        keyPlaceholder: 'Enter your Apex27 API key',
        keyLink: 'https://api.apex27.co.uk/',
        keyLinkLabel: 'api.apex27.co.uk',
        apiPath: '/api/connections/apex27',
      },
      {
        id: 'street',
        name: 'Street',
        description: 'UK lettings offers and listing pipeline data via Street open API.',
        icon: '🏘️',
        mode: 'apikey',
        keyLabel: 'Street API Key',
        keyPlaceholder: 'Enter your Street API key',
        keyLink: 'https://street.co.uk/open-api',
        keyLinkLabel: 'street.co.uk/open-api',
        apiPath: '/api/connections/street',
      },
    ],
  },
  {
    category: 'Social Media',
    services: [
      {
        id: 'youtube',
        name: 'YouTube',
        description: 'Upload videos. Shared with Google Workspace connection.',
        icon: '▶️',
        mode: 'oauth',
        apiPath: '/api/connections/google',
        oauthPath: '/api/connections/google',
      },
      {
        id: 'twitter',
        name: 'X / Twitter',
        description: 'Post tweets and threads.',
        icon: '🐦',
        mode: 'oauth',
        apiPath: '/api/connections/twitter',
        oauthPath: '/api/connections/twitter',
      },
      {
        id: 'linkedin',
        name: 'LinkedIn',
        description: 'Post updates and articles.',
        icon: '💼',
        mode: 'oauth',
        apiPath: '/api/connections/linkedin',
        oauthPath: '/api/connections/linkedin',
      },
      {
        id: 'instagram',
        name: 'Instagram',
        description: 'Post photos and videos via Facebook Graph API.',
        icon: '📸',
        mode: 'oauth',
        apiPath: '/api/connections/instagram',
        oauthPath: '/api/connections/instagram',
      },
    ],
  },
];

// ─────────────────────────────────────────────
// StatusBadge
// ─────────────────────────────────────────────

function StatusBadge({ status }: { status: ConnectionStatus }) {
  if (status.loading) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        Checking...
      </span>
    );
  }
  if (status.connected) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400 font-medium">
        <CheckCircle2 className="h-3 w-3" />
        Connected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <XCircle className="h-3 w-3" />
      Not connected
    </span>
  );
}

// ─────────────────────────────────────────────
// ApiKeyInput subcomponent
// ─────────────────────────────────────────────

function ApiKeyInput({
  service,
  status,
  onSaved,
  onRemoved,
  onToast,
}: {
  service: ServiceConfig;
  status: ConnectionStatus;
  onSaved: () => void;
  onRemoved: () => void;
  onToast: (toast: { type: 'success' | 'error'; text: string }) => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const handleSave = async () => {
    if (!apiKey.trim()) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(service.apiPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Failed to save API key');
      } else {
        setApiKey('');
        setEditing(false);
        onSaved();
        onToast({ type: 'success', text: `${service.name} key saved.` });
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!confirm(`Remove your ${service.name} API key?`)) return;
    setRemoving(true);
    try {
      const response = await fetch(service.apiPath, { method: 'DELETE' });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? `Failed to remove ${service.name} key`);
        return;
      }
      onRemoved();
      onToast({ type: 'success', text: `${service.name} disconnected.` });
    } catch {
      setError('Failed to remove key');
    } finally {
      setRemoving(false);
    }
  };

  if (status.connected && !editing) {
    return (
      <div className="flex items-center gap-2 mt-2">
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          Update Key
        </Button>
        <Button size="sm" variant="destructive" onClick={handleRemove} disabled={removing}>
          {removing ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Remove'}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <Label htmlFor={`key-${service.id}`} className="text-xs">
        {service.keyLabel}
      </Label>
      <div className="relative">
        <Input
          id={`key-${service.id}`}
          type={showKey ? 'text' : 'password'}
          placeholder={service.keyPlaceholder}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          className="font-mono text-xs pr-10"
          aria-label={service.keyLabel}
        />
        <button
          type="button"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          onClick={() => setShowKey((s) => !s)}
          aria-label={showKey ? 'Hide key' : 'Show key'}
        >
          {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" onClick={handleSave} disabled={!apiKey.trim() || saving}>
          {saving ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Saving...</> : 'Save Key'}
        </Button>
        {editing && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
        {service.keyLink && (
          <a
            href={service.keyLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <ExternalLink className="h-3 w-3" />
            Get key from {service.keyLinkLabel}
          </a>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// ServiceCard
// ─────────────────────────────────────────────

function ServiceCard({
  service,
  status,
  onRefresh,
  onToast,
  oauthReturnPath,
}: {
  service: ServiceConfig;
  status: ConnectionStatus;
  onRefresh: () => void;
  onToast: (toast: { type: 'success' | 'error'; text: string }) => void;
  oauthReturnPath: string;
}) {
  const [actionLoading, setActionLoading] = useState(false);

  const handleOAuthConnect = async () => {
    setActionLoading(true);
    try {
      const separator = service.oauthPath!.includes('?') ? '&' : '?';
      const response = await fetch(
        `${service.oauthPath}${separator}return_to=${encodeURIComponent(oauthReturnPath)}`,
        { method: 'POST' }
      );
      const data = await response.json() as { redirect_url?: string; error?: string };
      if (!response.ok) {
        onToast({ type: 'error', text: data.error ?? `Failed to start ${service.name} connection.` });
        return;
      }
      if (!data.redirect_url) {
        onToast({ type: 'error', text: `No redirect URL returned for ${service.name}.` });
        return;
      }
      window.location.href = data.redirect_url;
    } catch {
      onToast({ type: 'error', text: `Network error starting ${service.name} connection.` });
    } finally {
      setActionLoading(false);
    }
  };

  const handleOAuthDisconnect = async () => {
    if (!confirm(`Disconnect ${service.name}? This will revoke access and remove stored credentials.`)) return;
    setActionLoading(true);
    try {
      const response = await fetch(service.apiPath, { method: 'DELETE' });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        onToast({ type: 'error', text: data.error ?? `Failed to disconnect ${service.name}.` });
        return;
      }
      onRefresh();
      onToast({ type: 'success', text: `${service.name} disconnected.` });
    } catch {
      onToast({ type: 'error', text: `Network error disconnecting ${service.name}.` });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div
      className={`border rounded-lg p-4 space-y-2 transition-colors ${
        status.connected ? 'border-green-200 dark:border-green-800 bg-green-50/30 dark:bg-green-900/10' : 'border-border'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xl" aria-hidden>
            {service.icon}
          </span>
          <div>
            <p className="font-medium text-sm leading-tight">{service.name}</p>
            <StatusBadge status={status} />
          </div>
        </div>
      </div>

      {/* Description */}
      <p className="text-xs text-muted-foreground leading-relaxed">{service.description}</p>
      {status.error && <p className="text-xs text-destructive">{status.error}</p>}

      {/* Connected info */}
      {status.connected && status.display_name && (
        <p className="text-xs font-medium text-foreground/70">
          {status.display_name}
        </p>
      )}

      {/* Actions */}
      {service.mode === 'oauth' ? (
        <div className="pt-1">
          {status.connected ? (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={handleOAuthDisconnect}
              disabled={actionLoading}
            >
              {actionLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Disconnect'}
            </Button>
          ) : (
            <Button
              size="sm"
              className="w-full"
              onClick={handleOAuthConnect}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                `Connect ${service.name}`
              )}
            </Button>
          )}
        </div>
      ) : (
        <ApiKeyInput
          service={service}
          status={status}
          onSaved={onRefresh}
          onRemoved={onRefresh}
          onToast={onToast}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Main ConnectionsSection
// ─────────────────────────────────────────────

export function ConnectionsSection({
  oauthReturnPath = '/dashboard/settings?section=connections',
  postActionPath = '/dashboard/settings#connections',
}: {
  oauthReturnPath?: string;
  postActionPath?: string;
} = {}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [statuses, setStatuses] = useState<Record<ServiceId, ConnectionStatus>>(
    Object.fromEntries(
      SERVICES.flatMap((g) => g.services).map((s) => [
        s.id,
        { connected: false, loading: true },
      ])
    ) as Record<ServiceId, ConnectionStatus>
  );
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchStatus = useCallback(async (service: ServiceConfig) => {
    setStatuses((prev) => ({
      ...prev,
      [service.id]: {
        ...(prev[service.id] ?? { connected: false }),
        loading: true,
        error: undefined,
      },
    }));

    try {
      const response = await fetch(service.apiPath);
      if (response.ok) {
        const data = await response.json() as {
          connected?: boolean;
          display_name?: string;
          email?: string;
          username?: string;
          connected_at?: string;
        };
        setStatuses((prev) => ({
          ...prev,
          [service.id]: {
            connected: data.connected ?? false,
            display_name: data.display_name ?? data.email ?? data.username,
            connected_at: data.connected_at,
            loading: false,
            error: undefined,
          },
        }));
      } else {
        setStatuses((prev) => ({
          ...prev,
          [service.id]: { connected: false, loading: false, error: 'Unable to fetch status' },
        }));
      }
    } catch {
      setStatuses((prev) => ({
        ...prev,
        [service.id]: { connected: false, loading: false, error: 'Network error fetching status' },
      }));
    }
  }, []);

  const fetchAllStatuses = useCallback(() => {
    SERVICES.flatMap((g) => g.services).forEach((service) => {
      fetchStatus(service);
    });
  }, [fetchStatus]);

  // Handle OAuth callback query params
  useEffect(() => {
    const successParam = Array.from(searchParams.keys()).find((k) => k.endsWith('_connected'));
    const errorParam = searchParams.get('error');
    const section = searchParams.get('section');

    if (section === 'connections') {
      if (successParam) {
        const provider = successParam.replace('_connected', '');
        setToast({ type: 'success', text: `${provider.charAt(0).toUpperCase() + provider.slice(1)} connected successfully!` });
        fetchAllStatuses();
        router.replace(postActionPath, { scroll: false });
      }
      if (errorParam) {
        setToast({ type: 'error', text: `Connection failed: ${errorParam.replace(/_/g, ' ')}` });
        fetchAllStatuses();
        router.replace(postActionPath, { scroll: false });
      }
    }
  }, [searchParams, router, fetchAllStatuses, postActionPath]);

  useEffect(() => {
    fetchAllStatuses();
  }, [fetchAllStatuses]);

  return (
    <div className="space-y-6" id="connections">
      {/* Toast notification */}
      {toast && (
        <div
          className={`p-3 rounded-lg flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-green-50 dark:bg-green-900/20 text-green-900 dark:text-green-100 border border-green-200 dark:border-green-800'
              : 'bg-red-50 dark:bg-red-900/20 text-red-900 dark:text-red-100 border border-red-200 dark:border-red-800'
          }`}
          role="status"
          aria-live="polite"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 flex-shrink-0" />
          )}
          <span className="text-sm">{toast.text}</span>
          <button
            className="ml-auto text-current opacity-60 hover:opacity-100"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {SERVICES.map((group) => (
        <div key={group.category} className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
            {group.category}
          </h3>
          {/* Responsive grid: 1 col mobile, 2 col tablet, 3 col desktop */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {group.services.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                status={statuses[service.id] ?? { connected: false, loading: false }}
                onRefresh={() => fetchStatus(service)}
                onToast={setToast}
                oauthReturnPath={oauthReturnPath}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
