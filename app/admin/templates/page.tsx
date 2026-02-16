'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle, Loader2, ShieldCheck } from 'lucide-react';

interface Template {
  id: string;
  title: string;
  description: string | null;
  categories: any;
  submitted_at: string;
  user: {
    id: string;
    display_name: string | null;
    email: string;
  } | null;
}

export default function AdminTemplatesPage() {
  const { profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    // Check admin role (super_admin)
    if (!authLoading && profile && profile.role !== 'super_admin') {
      router.push('/dashboard'); // Redirect non-admins
    }
  }, [profile, authLoading, router]);

  useEffect(() => {
    if (profile && profile.role === 'super_admin') {
      fetchTemplates();
    }
  }, [profile]);

  const fetchTemplates = async () => {
    setLoading(true);
    setMessage(null);

    try {
      const response = await fetch('/api/admin/templates');
      if (response.status === 403) {
        router.push('/dashboard'); // Not admin
        return;
      }

      if (response.ok) {
        const data = await response.json();
        setTemplates(data.templates || []);
      } else {
        setMessage({ type: 'error', text: 'Failed to load templates' });
      }
    } catch (error) {
      console.error('Error fetching templates:', error);
      setMessage({ type: 'error', text: 'Error loading templates' });
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (templateId: string) => {
    if (!confirm('Approve this template for the public library?')) return;

    setProcessingId(templateId);
    setMessage(null);

    try {
      const response = await fetch('/api/admin/templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, action: 'approve' }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({ type: 'success', text: data.message || 'Template approved' });
        fetchTemplates(); // Refresh list
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to approve template' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Error approving template' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (templateId: string) => {
    if (!confirm('Reject this template submission?')) return;

    setProcessingId(templateId);
    setMessage(null);

    try {
      const response = await fetch('/api/admin/templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, action: 'reject' }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({ type: 'success', text: data.message || 'Template rejected' });
        fetchTemplates(); // Refresh list
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to reject template' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Error rejecting template' });
    } finally {
      setProcessingId(null);
    }
  };

  if (authLoading || (profile && profile.role !== 'super_admin')) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck className="h-8 w-8 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">Admin: Template Moderation</h1>
          </div>
          <p className="text-muted-foreground">
            Review and approve community-submitted Life Wheel templates
          </p>
        </div>

        {/* Status Message */}
        {message && (
          <div
            className={`mb-6 p-4 rounded-lg border ${
              message.type === 'success'
                ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
            }`}
            role="status"
            aria-live="polite"
          >
            {message.text}
          </div>
        )}

        {/* Pending Templates */}
        {loading ? (
          <div className="text-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
            <p className="text-muted-foreground">Loading pending templates...</p>
          </div>
        ) : templates.length === 0 ? (
          <Card>
            <CardContent className="pt-8 pb-8 text-center">
              <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-foreground mb-2">
                All Caught Up!
              </h2>
              <p className="text-muted-foreground">
                No pending template submissions to review.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">
              Pending Submissions ({templates.length})
            </h2>
            {templates.map((template) => {
              const categories = template.categories || [];
              const categoryNames = Array.isArray(categories)
                ? categories.slice(0, 6).join(', ') + (categories.length > 6 ? `, +${categories.length - 6} more` : '')
                : 'No categories';

              return (
                <Card key={template.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle>{template.title}</CardTitle>
                        <CardDescription className="mt-1">
                          Submitted by: {template.user?.display_name || template.user?.email || 'Unknown'}
                          <br />
                          Submitted: {new Date(template.submitted_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </CardDescription>
                      </div>
                      <div className="px-3 py-1 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400 rounded-full text-xs font-medium">
                        Pending Review
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {/* Description */}
                      {template.description && (
                        <div>
                          <h4 className="text-sm font-medium text-foreground mb-1">Description</h4>
                          <p className="text-sm text-muted-foreground">{template.description}</p>
                        </div>
                      )}

                      {/* Categories */}
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-1">
                          Categories ({Array.isArray(categories) ? categories.length : 0})
                        </h4>
                        <p className="text-sm text-muted-foreground">{categoryNames}</p>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-2 pt-2">
                        <Button
                          onClick={() => handleApprove(template.id)}
                          disabled={processingId === template.id}
                          className="gap-2 bg-green-600 hover:bg-green-700"
                        >
                          {processingId === template.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle className="h-4 w-4" />
                          )}
                          Approve
                        </Button>
                        <Button
                          onClick={() => handleReject(template.id)}
                          disabled={processingId === template.id}
                          variant="destructive"
                          className="gap-2"
                        >
                          {processingId === template.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <XCircle className="h-4 w-4" />
                          )}
                          Reject
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
