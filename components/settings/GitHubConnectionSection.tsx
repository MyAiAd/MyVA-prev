/**
 * US-082: GitHub OAuth Integration
 * Component for connecting/disconnecting GitHub account
 */

'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Github, CheckCircle, AlertCircle } from 'lucide-react';

interface GitHubConnection {
  connected: boolean;
  username?: string;
  avatar_url?: string;
  connected_at?: string;
}

export function GitHubConnectionSection() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [connection, setConnection] = useState<GitHubConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Check for OAuth callback success
  useEffect(() => {
    const connected = searchParams.get('github_connected');
    if (connected === 'true') {
      setMessage({ type: 'success', text: 'GitHub connected successfully!' });
      // Clear query param
      router.replace('/dashboard/settings');
      // Reload connection status
      fetchConnection();
    }

    const error = searchParams.get('error');
    if (error) {
      setMessage({ type: 'error', text: `Connection failed: ${error}` });
      router.replace('/dashboard/settings');
    }
  }, [searchParams, router]);

  // Fetch connection status
  const fetchConnection = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/connections/github');
      if (response.ok) {
        const data = await response.json();
        setConnection(data);
      } else {
        setConnection({ connected: false });
      }
    } catch (error) {
      console.error('Error fetching GitHub connection:', error);
      setConnection({ connected: false });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConnection();
  }, []);

  const handleConnect = () => {
    // Redirect to GitHub OAuth
    const clientId = process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID;
    const redirectUri = `${window.location.origin}/api/auth/callback/github`;
    const scope = 'repo'; // Request repo access for pushing code
    
    const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&scope=${scope}&state=random_state`;
    
    window.location.href = githubAuthUrl;
  };

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect GitHub? This will remove access to push code to your repositories.')) {
      return;
    }

    try {
      setDisconnecting(true);
      const response = await fetch('/api/connections/github', {
        method: 'DELETE',
      });

      if (response.ok) {
        setConnection({ connected: false });
        setMessage({ type: 'success', text: 'GitHub disconnected successfully' });
      } else {
        throw new Error('Failed to disconnect');
      }
    } catch (error) {
      console.error('Error disconnecting GitHub:', error);
      setMessage({ type: 'error', text: 'Failed to disconnect GitHub' });
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-4 border border-border rounded-lg">
        <div className="flex items-center gap-3">
          <Github className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="font-medium">GitHub</p>
            <p className="text-sm text-muted-foreground">Loading...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message && (
        <div
          className={`p-3 rounded-lg flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-green-50 dark:bg-green-900/20 text-green-900 dark:text-green-100'
              : 'bg-red-50 dark:bg-red-900/20 text-red-900 dark:text-red-100'
          }`}
          role="status"
          aria-live="polite"
        >
          {message.type === 'success' ? (
            <CheckCircle className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          <span className="text-sm">{message.text}</span>
        </div>
      )}

      <div className="p-4 border border-border rounded-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Github className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="font-medium">GitHub</p>
              {connection?.connected ? (
                <div className="flex items-center gap-2">
                  <p className="text-sm text-muted-foreground">
                    Connected as <span className="font-medium">{connection.username}</span>
                  </p>
                  <CheckCircle className="h-4 w-4 text-green-600" />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Not connected</p>
              )}
            </div>
          </div>

          {connection?.connected ? (
            <Button
              variant="outline"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting ? 'Disconnecting...' : 'Disconnect'}
            </Button>
          ) : (
            <Button onClick={handleConnect}>
              <Github className="h-4 w-4 mr-2" />
              Connect GitHub
            </Button>
          )}
        </div>

        {connection?.connected && (
          <div className="mt-3 pt-3 border-t border-border">
            <p className="text-xs text-muted-foreground">
              When you queue a build, Ralphy can push the code directly to your GitHub repository.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
