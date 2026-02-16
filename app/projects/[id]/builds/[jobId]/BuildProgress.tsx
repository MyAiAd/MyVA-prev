'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Loader2,
  CheckCircle,
  XCircle,
  Clock,
  Github,
  Download,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

interface BuildJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  current_story: string | null;
  total_stories: number | null;
  completed_stories: number;
  github_repo_url: string | null;
  zip_download_url: string | null;
  error_log: string | null;
  queued_at: string;
  started_at: string | null;
  completed_at: string | null;
}

interface BuildProgressProps {
  projectId: string;
  jobId: string;
  initialJob: BuildJob;
}

export default function BuildProgress({ projectId, jobId, initialJob }: BuildProgressProps) {
  const [job, setJob] = useState<BuildJob>(initialJob);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState<string>('build.zip');

  // Auto-refresh every 5 seconds if running or queued
  useEffect(() => {
    if (job.status === 'running' || job.status === 'queued') {
      const interval = setInterval(async () => {
        await refreshJob();
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [job.status]);

  // Fetch download URL when job is completed
  useEffect(() => {
    if (job.status === 'completed' && !downloadUrl) {
      fetchDownloadUrl();
    }
  }, [job.status]);

  async function refreshJob() {
    try {
      const response = await fetch(`/api/projects/${projectId}/builds/${jobId}`);
      if (response.ok) {
        const data = await response.json();
        setJob(data.job);
      }
    } catch (error) {
      console.error('Error refreshing job:', error);
    }
  }

  async function fetchDownloadUrl() {
    try {
      const response = await fetch(`/api/projects/${projectId}/builds/${jobId}/download`);
      if (response.ok) {
        const data = await response.json();
        setDownloadUrl(data.downloadUrl);
        setDownloadFilename(data.filename);
      }
    } catch (error) {
      console.error('Error fetching download URL:', error);
    }
  }

  async function handleManualRefresh() {
    setRefreshing(true);
    await refreshJob();
    setRefreshing(false);
  }

  const progress =
    job.total_stories && job.total_stories > 0
      ? (job.completed_stories / job.total_stories) * 100
      : 0;

  const statusConfig = {
    queued: {
      icon: Clock,
      color: 'text-gray-600',
      bg: 'bg-gray-100',
      label: 'Queued',
    },
    running: {
      icon: Loader2,
      color: 'text-blue-600',
      bg: 'bg-blue-100',
      label: 'Running',
      spin: true,
    },
    completed: {
      icon: CheckCircle,
      color: 'text-green-600',
      bg: 'bg-green-100',
      label: 'Completed',
    },
    failed: {
      icon: XCircle,
      color: 'text-red-600',
      bg: 'bg-red-100',
      label: 'Failed',
    },
    cancelled: {
      icon: XCircle,
      color: 'text-gray-600',
      bg: 'bg-gray-100',
      label: 'Cancelled',
    },
  };

  const config = statusConfig[job.status];
  const StatusIcon = config.icon;
  const shouldSpin = 'spin' in config && config.spin;

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      {/* Back Button */}
      <Link
        href={`/projects/${projectId}`}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Project
      </Link>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-3xl font-bold">Build Job Progress</h1>
          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-2 rounded-md hover:bg-gray-100 transition-colors disabled:opacity-50"
            aria-label="Refresh"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Status Badge */}
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-md ${config.bg} ${config.color}`}>
            <StatusIcon className={`w-5 h-5 ${shouldSpin ? 'animate-spin' : ''}`} />
            <span className="font-medium">{config.label}</span>
          </span>
          {job.status === 'queued' && (
            <span className="text-sm text-muted-foreground">
              Waiting for available worker...
            </span>
          )}
        </div>
      </div>

      {/* Progress Section */}
      {job.status === 'running' && (
        <div className="mb-8 p-6 border rounded-lg">
          <h2 className="text-xl font-semibold mb-4">Progress</h2>

          {/* Current Story */}
          {job.current_story && (
            <p className="text-sm mb-4">
              <span className="font-medium">Current:</span> {job.current_story}
            </p>
          )}

          {/* Progress Bar */}
          {job.total_stories && job.total_stories > 0 && (
            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <span>
                  {job.completed_stories}/{job.total_stories} stories completed
                </span>
                <span className="font-medium">{Math.round(progress)}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-3">
                <div
                  className="bg-primary h-3 rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground mt-4">
            Auto-refreshing every 5 seconds...
          </p>
        </div>
      )}

      {/* Completed Section */}
      {job.status === 'completed' && (
        <div className="mb-8 p-6 border rounded-lg bg-green-50">
          <div className="flex items-start gap-3 mb-4">
            <CheckCircle className="w-6 h-6 text-green-600 flex-shrink-0 mt-1" />
            <div className="flex-1">
              <h2 className="text-xl font-semibold mb-2">Build Complete!</h2>
              <p className="text-sm text-muted-foreground">
                Your app has been built successfully.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {job.github_repo_url && (
              <a
                href={job.github_repo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-md hover:bg-gray-800 transition-colors"
              >
                <Github className="w-4 h-4" />
                View on GitHub
              </a>
            )}
            {downloadUrl ? (
              <a
                href={downloadUrl}
                download={downloadFilename}
                className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download Zip
              </a>
            ) : (
              <button
                onClick={fetchDownloadUrl}
                className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                Prepare Download
              </button>
            )}
          </div>
        </div>
      )}

      {/* Failed Section */}
      {job.status === 'failed' && (
        <div className="mb-8 p-6 border rounded-lg bg-red-50">
          <div className="flex items-start gap-3 mb-4">
            <XCircle className="w-6 h-6 text-red-600 flex-shrink-0 mt-1" />
            <div className="flex-1">
              <h2 className="text-xl font-semibold mb-2">Build Failed</h2>
              <p className="text-sm text-muted-foreground mb-4">
                The build encountered an error and could not complete.
              </p>

              {job.error_log && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-medium mb-2">
                    Error Details
                  </summary>
                  <pre className="text-xs bg-white p-4 rounded border overflow-x-auto">
                    {job.error_log}
                  </pre>
                </details>
              )}
            </div>
          </div>

          <button
            onClick={() => {
              /* TODO: Implement retry */
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Retry Build
          </button>
        </div>
      )}

      {/* Queued Info */}
      {job.status === 'queued' && (
        <div className="mb-8 p-6 border rounded-lg">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-gray-600 flex-shrink-0 mt-1" />
            <div className="flex-1">
              <h2 className="text-xl font-semibold mb-2">Waiting in Queue</h2>
              <p className="text-sm text-muted-foreground">
                Your build has been queued and will start as soon as a worker becomes
                available. This page will auto-refresh.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Metadata */}
      <div className="border rounded-lg p-6">
        <h2 className="text-xl font-semibold mb-4">Build Information</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Job ID</dt>
            <dd className="font-mono text-xs">{job.id}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Queued At</dt>
            <dd>{new Date(job.queued_at).toLocaleString()}</dd>
          </div>
          {job.started_at && (
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Started At</dt>
              <dd>{new Date(job.started_at).toLocaleString()}</dd>
            </div>
          )}
          {job.completed_at && (
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Completed At</dt>
              <dd>{new Date(job.completed_at).toLocaleString()}</dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}
