'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Save,
  Eye,
  FileText,
  Loader2,
  AlertCircle,
  Sparkles,
  Zap,
  Send,
} from 'lucide-react';
import { generatePrdFromActionPlans } from '@/app/actions/generatePrdFromActionPlans';

interface PrdEditorProps {
  projectId: string;
  initialContent: string | null;
}

export default function PrdEditor({ projectId, initialContent }: PrdEditorProps) {
  const router = useRouter();
  const [content, setContent] = useState(initialContent || '');
  const [originalContent, setOriginalContent] = useState(initialContent || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [showTemplatePicker, setShowTemplatePicker] = useState(!initialContent);
  const [generating, setGenerating] = useState(false);
  const [sendingToBuild, setSendingToBuild] = useState(false);

  const hasUnsavedChanges = content !== originalContent;

  async function handleSave() {
    setSaving(true);
    setSaveError('');

    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prd_content: content }),
      });

      if (!response.ok) {
        throw new Error('Failed to save PRD');
      }

      setOriginalContent(content);
      router.refresh();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateFromActionPlans() {
    setGenerating(true);
    setSaveError('');

    try {
      const result = await generatePrdFromActionPlans(projectId);

      if (!result.success) {
        setSaveError(result.error || 'Failed to generate PRD');
        return;
      }

      setContent(result.prd || '');
      setShowTemplatePicker(false);
    } catch (error) {
      setSaveError('Failed to generate PRD from action plans');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSendToBuilder() {
    if (!content.trim()) {
      setSaveError('PRD is empty. Write your PRD first.');
      return;
    }

    // Save first if there are unsaved changes
    if (hasUnsavedChanges) {
      await handleSave();
    }

    setSendingToBuild(true);
    setSaveError('');

    try {
      const response = await fetch(`/api/projects/${projectId}/queue-build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to queue build');
      }

      const { jobId } = await response.json();
      router.push(`/projects/${projectId}/builds/${jobId}`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to send to builder');
    } finally {
      setSendingToBuild(false);
    }
  }

  function applyTemplate(template: string) {
    setContent(template);
    setShowTemplatePicker(false);
  }

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Link
            href={`/projects/${projectId}`}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Project
          </Link>
          <h1 className="text-2xl font-bold">PRD Editor</h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Generate from Action Plans */}
          {!content && (
            <button
              onClick={handleGenerateFromActionPlans}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Zap className="w-4 h-4" />
              )}
              {generating ? 'Generating...' : 'Generate PRD'}
            </button>
          )}

          {/* Mode Toggle */}
          <div className="flex items-center border rounded-md">
            <button
              onClick={() => setMode('edit')}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-gray-100'
              }`}
            >
              <FileText className="w-4 h-4 inline mr-2" />
              Edit
            </button>
            <button
              onClick={() => setMode('preview')}
              className={`px-4 py-2 text-sm font-medium transition-colors ${
                mode === 'preview'
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-gray-100'
              }`}
            >
              <Eye className="w-4 h-4 inline mr-2" />
              Preview
            </button>
          </div>

          {/* Template Button */}
          {!content && (
            <button
              onClick={() => setShowTemplatePicker(true)}
              className="inline-flex items-center gap-2 px-4 py-2 border rounded-md hover:bg-gray-50 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              Use Template
            </button>
          )}

          {/* Save Button */}
          <button
            onClick={handleSave}
            disabled={saving || !hasUnsavedChanges}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving ? 'Saving...' : hasUnsavedChanges ? 'Save' : 'Saved'}
          </button>

          {/* Send to Builder Button */}
          {content.trim() && (
            <button
              onClick={handleSendToBuilder}
              disabled={sendingToBuild || !content.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors"
            >
              {sendingToBuild ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {sendingToBuild ? 'Queueing...' : 'Send to Builder'}
            </button>
          )}
        </div>
      </div>

      {/* Save Error */}
      {saveError && (
        <div
          className="mb-4 p-3 bg-red-50 border border-red-200 text-red-800 rounded-md flex items-center gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4" />
          {saveError}
        </div>
      )}

      {/* Unsaved Changes Indicator */}
      {hasUnsavedChanges && (
        <div
          className="mb-4 p-3 bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-md text-sm"
          role="status"
        >
          You have unsaved changes
        </div>
      )}

      {/* Template Picker Modal */}
      {showTemplatePicker && <TemplatePicker onSelect={applyTemplate} onClose={() => setShowTemplatePicker(false)} />}

      {/* Editor/Preview */}
      <div className="border rounded-lg overflow-hidden">
        {mode === 'edit' ? (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Start writing your PRD here...

## Introduction
What is this project?

## Goals
What are you trying to achieve?

## User Stories
Who will use this? What will they do?

## Functional Requirements
What features do you need?

## Non-Goals
What is explicitly out of scope?"
            className="w-full h-[70vh] p-6 focus:outline-none resize-none font-mono text-sm"
          />
        ) : (
          <div
            className="p-6 prose max-w-none h-[70vh] overflow-y-auto"
            dangerouslySetInnerHTML={{
              __html: content ? markdownToHtml(content) : '<p class="text-gray-400">Nothing to preview yet</p>',
            }}
          />
        )}
      </div>
    </div>
  );
}

// Template Picker Component
function TemplatePicker({
  onSelect,
  onClose,
}: {
  onSelect: (template: string) => void;
  onClose: () => void;
}) {
  const templates = [
    {
      name: 'SaaS Application',
      content: `# SaaS Application PRD

## Introduction
[Brief description of your SaaS product]

## Problem Statement
What problem does this solve?

## Target Users
- Primary persona: [who are they?]
- Use case: [what do they need?]

## Goals
- Goal 1
- Goal 2
- Goal 3

## Features
### Core Features
- Feature 1
- Feature 2
- Feature 3

### Future Enhancements
- Enhancement 1
- Enhancement 2

## User Stories
- As a [user type], I want to [action] so that [benefit]

## Technical Requirements
- Authentication
- Database
- API endpoints
- Frontend framework

## Non-Goals
- What is explicitly out of scope
`,
    },
    {
      name: 'PWA (Progressive Web App)',
      content: `# Progressive Web App PRD

## Introduction
[What is this app?]

## Goals
- Installable on mobile devices
- Offline-capable
- Fast loading

## User Experience
- Home screen installation
- Native app feel
- Push notifications (optional)

## Technical Requirements
- Service worker for offline support
- Web app manifest
- HTTPS deployment
- Responsive design (320px to 1440px)

## Features
- Feature 1
- Feature 2
- Feature 3

## Browser Support
- Chrome, Safari, Firefox, Edge

## Performance Targets
- First load < 3s
- Lighthouse PWA score > 90

## Non-Goals
- Native app features requiring device APIs
`,
    },
    {
      name: 'Landing Page',
      content: `# Landing Page PRD

## Introduction
Marketing page for [product/service]

## Goals
- Drive conversions
- Explain value proposition
- Capture leads

## Sections
1. Hero: headline, subheadline, CTA
2. Features: 3-5 key benefits
3. Social proof: testimonials, logos
4. Pricing (optional)
5. FAQ
6. Footer: links, contact

## Call-to-Action
- Primary CTA: [e.g., Sign up, Get started]
- Secondary CTA: [e.g., Learn more]

## Technical Requirements
- Fast loading (< 2s)
- Mobile responsive
- SEO optimized
- Analytics tracking

## Design Style
- [Modern, minimalist, bold, etc.]
- [Color scheme]
- [Typography]

## Non-Goals
- E-commerce checkout
- User accounts
`,
    },
    {
      name: 'API Service',
      content: `# API Service PRD

## Introduction
[What does this API do?]

## Goals
- Provide reliable data/functionality
- Easy integration for developers
- Secure and performant

## Endpoints
### POST /resource
- Purpose: [what it does]
- Input: [request body schema]
- Output: [response schema]

### GET /resource/:id
- Purpose: [what it does]
- Input: [path params, query params]
- Output: [response schema]

## Authentication
- Method: [API key, OAuth, JWT]
- Rate limiting: [requests per minute]

## Technical Requirements
- REST/GraphQL
- Database: [PostgreSQL, MongoDB, etc.]
- Caching: [Redis, etc.]
- Logging and monitoring

## Error Handling
- Standard HTTP status codes
- Descriptive error messages

## Documentation
- OpenAPI/Swagger spec
- Code examples
- Postman collection

## Non-Goals
- Frontend UI
- Real-time WebSocket features
`,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
        <h2 className="text-2xl font-bold mb-4">Choose a Template</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Start with a template or skip to begin from scratch
        </p>

        <div className="space-y-3 mb-6">
          {templates.map((template) => (
            <button
              key={template.name}
              onClick={() => onSelect(template.content)}
              className="w-full p-4 text-left border rounded-md hover:shadow-md transition-shadow"
            >
              <h3 className="font-semibold mb-1">{template.name}</h3>
              <p className="text-sm text-muted-foreground">
                Pre-filled template for {template.name.toLowerCase()}
              </p>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border rounded-md hover:bg-gray-50 transition-colors"
          >
            Skip — Start Blank
          </button>
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// Simple markdown to HTML (basic support)
function markdownToHtml(markdown: string): string {
  let html = markdown;

  // Headers
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

  // Bold
  html = html.replace(/\*\*(.*?)\*\*/gim, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*(.*?)\*/gim, '<em>$1</em>');

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/gim, '<a href="$2" class="text-primary hover:underline">$1</a>');

  // Lists
  html = html.replace(/^\- (.*$)/gim, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/g, '<ul>$1</ul>');

  // Paragraphs
  html = html.replace(/\n\n/g, '</p><p>');
  html = '<p>' + html + '</p>';

  return html;
}
