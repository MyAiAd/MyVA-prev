'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Edit,
  Check,
  X,
  Github,
  FileText,
  CircleDot,
  Loader2,
  TrendingUp,
  Calendar,
  Bot,
} from 'lucide-react';
import { ProjectDetail } from '@/app/actions/getProjectDetail';

const STATUS_BADGES: Record<ProjectDetail['status'], { label: string; className: string }> = {
  planning: { label: 'Planning', className: 'bg-gray-100 text-gray-800' },
  building: { label: 'Building', className: 'bg-blue-100 text-blue-800' },
  delivered: { label: 'Delivered', className: 'bg-green-100 text-green-800' },
  archived: { label: 'Archived', className: 'bg-gray-100 text-gray-500' },
};

interface Wheel {
  id: string;
  title: string;
  created_at: string;
  averageRating: number;
  categoryCount: number;
}

interface BuildJob {
  id: string;
  status: string;
  current_story: string | null;
  total_stories: number | null;
  completed_stories: number;
  queued_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export default function ProjectDetailClient({ project: initialProject }: { project: ProjectDetail }) {
  const router = useRouter();
  const [project, setProject] = useState(initialProject);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(project.name);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editedDescription, setEditedDescription] = useState(project.description || '');
  const [saving, setSaving] = useState(false);

  // Fetch associated wheels and build jobs
  const [wheels, setWheels] = useState<Wheel[]>([]);
  const [buildJobs, setBuildJobs] = useState<BuildJob[]>([]);
  const [loadingWheels, setLoadingWheels] = useState(true);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const statusBadge = STATUS_BADGES[project.status];

  useEffect(() => {
    async function fetchWheels() {
      try {
        const response = await fetch(`/api/projects/${project.id}/wheels`);
        if (response.ok) {
          const data = await response.json();
          setWheels(data.wheels || []);
        }
      } catch (error) {
        console.error('Error fetching wheels:', error);
      } finally {
        setLoadingWheels(false);
      }
    }

    async function fetchBuildJobs() {
      try {
        const response = await fetch(`/api/projects/${project.id}/build-jobs`);
        if (response.ok) {
          const data = await response.json();
          setBuildJobs(data.jobs || []);
        }
      } catch (error) {
        console.error('Error fetching build jobs:', error);
      } finally {
        setLoadingJobs(false);
      }
    }

    fetchWheels();
    fetchBuildJobs();
  }, [project.id]);

  async function handleSaveName() {
    if (!editedName.trim() || editedName === project.name) {
      setIsEditingName(false);
      setEditedName(project.name);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editedName.trim() }),
      });

      if (response.ok) {
        const { project: updatedProject } = await response.json();
        setProject(updatedProject);
        setIsEditingName(false);
      }
    } catch (error) {
      console.error('Error saving name:', error);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDescription() {
    if (editedDescription === (project.description || '')) {
      setIsEditingDescription(false);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: editedDescription.trim() || null }),
      });

      if (response.ok) {
        const { project: updatedProject } = await response.json();
        setProject(updatedProject);
        setIsEditingDescription(false);
      }
    } catch (error) {
      console.error('Error saving description:', error);
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent, saveHandler: () => void) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveHandler();
    } else if (e.key === 'Escape') {
      setIsEditingName(false);
      setIsEditingDescription(false);
      setEditedName(project.name);
      setEditedDescription(project.description || '');
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl">
      {/* Back Button */}
      <Link
        href="/projects"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Projects
      </Link>

      {/* Header */}
      <div className="mb-8">
        {/* Name */}
        <div className="flex items-center gap-4 mb-4">
          {isEditingName ? (
            <div className="flex items-center gap-2 flex-1">
              <input
                type="text"
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, handleSaveName)}
                className="flex-1 text-3xl font-bold border-b-2 border-primary focus:outline-none"
                autoFocus
                maxLength={200}
              />
              <button
                onClick={handleSaveName}
                disabled={saving || !editedName.trim()}
                className="p-2 rounded-md hover:bg-gray-100 disabled:opacity-50"
                aria-label="Save name"
              >
                {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5 text-green-600" />}
              </button>
              <button
                onClick={() => {
                  setIsEditingName(false);
                  setEditedName(project.name);
                }}
                className="p-2 rounded-md hover:bg-gray-100"
                aria-label="Cancel"
              >
                <X className="w-5 h-5 text-red-600" />
              </button>
            </div>
          ) : (
            <>
              <h1 className="text-3xl font-bold">{project.name}</h1>
              <button
                onClick={() => setIsEditingName(true)}
                className="p-2 rounded-md hover:bg-gray-100 transition-colors"
                aria-label="Edit name"
              >
                <Edit className="w-5 h-5 text-muted-foreground" />
              </button>
            </>
          )}
        </div>

        {/* Status & Meta */}
        <div className="flex items-center gap-4 mb-4">
          <span className={`px-3 py-1 text-sm font-medium rounded ${statusBadge.className}`}>
            {statusBadge.label}
          </span>
          <span className="text-sm text-muted-foreground flex items-center gap-1">
            <Calendar className="w-4 h-4" />
            Created {new Date(project.created_at).toLocaleDateString()}
          </span>
          {project.github_repo_url && (
            <a
              href={project.github_repo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary hover:underline flex items-center gap-1"
            >
              <Github className="w-4 h-4" />
              View on GitHub
            </a>
          )}
        </div>

        {/* Description */}
        <div>
          {isEditingDescription ? (
            <div className="flex flex-col gap-2">
              <textarea
                value={editedDescription}
                onChange={(e) => setEditedDescription(e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, handleSaveDescription)}
                className="w-full px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                rows={4}
                maxLength={1000}
                placeholder="Add a description..."
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveDescription}
                  disabled={saving}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => {
                    setIsEditingDescription(false);
                    setEditedDescription(project.description || '');
                  }}
                  className="px-4 py-2 border rounded-md hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              {project.description ? (
                <p className="text-muted-foreground">{project.description}</p>
              ) : (
                <p className="text-muted-foreground italic">No description</p>
              )}
              <button
                onClick={() => setIsEditingDescription(true)}
                className="p-1 rounded-md hover:bg-gray-100 transition-colors"
                aria-label="Edit description"
              >
                <Edit className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* PRD & Agent Buttons */}
      <div className="mb-8 flex items-center gap-3">
        <Link
          href={`/projects/${project.id}/prd`}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
        >
          <FileText className="w-4 h-4" />
          {project.prd_content ? 'Edit PRD' : 'Create PRD'}
        </Link>
        <Link
          href={`/projects/${project.id}/agent`}
          className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          <Bot className="w-4 h-4" />
          Agent Chat
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Decision Engine Section */}
        <div className="border rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">Decision Engine</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Life Wheel wheels created in this project context
          </p>

          {loadingWheels ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : wheels.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed rounded-lg">
              <CircleDot className="w-12 h-12 mx-auto mb-2 text-gray-400" />
              <p className="text-sm text-muted-foreground mb-4">No wheels yet</p>
              <Link
                href={`/wheels/new?project_id=${project.id}`}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 text-sm"
              >
                <CircleDot className="w-4 h-4" />
                Create Wheel for this Project
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-3 mb-4">
                {wheels.map((wheel) => (
                  <Link
                    key={wheel.id}
                    href={`/wheels/${wheel.id}`}
                    className="block p-4 border rounded-md hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="font-medium mb-1">{wheel.title}</h3>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(wheel.created_at).toLocaleDateString()}
                          </span>
                          <span className="flex items-center gap-1">
                            <CircleDot className="w-3 h-3" />
                            {wheel.categoryCount} categories
                          </span>
                          <span className="flex items-center gap-1">
                            <TrendingUp className="w-3 h-3" />
                            {wheel.averageRating.toFixed(1)}/10
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
              <Link
                href={`/wheels/new?project_id=${project.id}`}
                className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 text-sm"
              >
                <CircleDot className="w-4 h-4" />
                Create Another Wheel
              </Link>
            </>
          )}
        </div>

        {/* Build Jobs Section */}
        <div className="border rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">Build Jobs</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Ralphy build jobs for this project
          </p>

          {loadingJobs ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : buildJobs.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed rounded-lg">
              <FileText className="w-12 h-12 mx-auto mb-2 text-gray-400" />
              <p className="text-sm text-muted-foreground">No build jobs yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Create a PRD and send it to the builder
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {buildJobs.map((job) => {
                const progress =
                  job.total_stories && job.total_stories > 0
                    ? (job.completed_stories / job.total_stories) * 100
                    : 0;

                return (
                  <Link
                    key={job.id}
                    href={`/projects/${project.id}/builds/${job.id}`}
                    className="block p-4 border rounded-md hover:shadow-md transition-shadow"
                  >
                    <div className="mb-2">
                      <span
                        className={`px-2 py-1 text-xs font-medium rounded ${
                          job.status === 'completed'
                            ? 'bg-green-100 text-green-800'
                            : job.status === 'running'
                            ? 'bg-blue-100 text-blue-800'
                            : job.status === 'failed'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {job.status.charAt(0).toUpperCase() + job.status.slice(1)}
                      </span>
                    </div>
                    {job.status === 'running' && job.current_story && (
                      <p className="text-sm mb-2">Current: {job.current_story}</p>
                    )}
                    {job.total_stories && job.total_stories > 0 && (
                      <div className="mb-2">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span>
                            {job.completed_stories}/{job.total_stories} stories
                          </span>
                          <span>{Math.round(progress)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-primary h-2 rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Queued {new Date(job.queued_at).toLocaleDateString()}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
