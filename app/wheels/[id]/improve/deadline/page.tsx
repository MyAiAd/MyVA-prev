'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowLeft, Calendar, Loader2 } from 'lucide-react';

interface PageProps {
  params: {
    wheelId: string;
  };
}

/**
 * Action Plan - Deadline and Confirmation
 * User sets deadline and confirms action plan
 */
export default function ActionPlanDeadlinePage({ params }: PageProps) {
  const router = useRouter();
  const [deadline, setDeadline] = useState('');
  const [action, setAction] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [currentRating, setCurrentRating] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    // Retrieve data from sessionStorage
    const storedAction = sessionStorage.getItem('actionPlan');
    const storedCategoryId = sessionStorage.getItem('improvementCategoryId');

    if (!storedAction) {
      router.push(`/wheels/${params.wheelId}/improve`);
      return;
    }

    setAction(storedAction);

    // Fetch category details
    if (storedCategoryId) {
      fetchCategoryDetails(storedCategoryId);
    }

    // Set minimum date to tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setDeadline(tomorrow.toISOString().split('T')[0]);
  }, [router, params.wheelId]);

  const fetchCategoryDetails = async (categoryId: string) => {
    try {
      const response = await fetch(`/api/categories/${categoryId}`);
      if (response.ok) {
        const data = await response.json();
        setCategoryName(data.name);
        setCurrentRating(data.rating);
      }
    } catch (error) {
      console.error('Error fetching category details:', error);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);

    try {
      const categoryId = sessionStorage.getItem('improvementCategoryId');
      const whatItTakes = sessionStorage.getItem('actionWhatItTakes');

      const response = await fetch('/api/action-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryId,
          wheelId: params.wheelId,
          action,
          whatItTakes,
          currentRating,
          targetRating: currentRating + 1,
          deadline,
        }),
      });

      if (response.ok) {
        // Clear sessionStorage
        sessionStorage.removeItem('actionPlan');
        sessionStorage.removeItem('actionWhatItTakes');
        sessionStorage.removeItem('improvementCategoryId');
        sessionStorage.removeItem('improvementWheelId');

        // Redirect to dashboard
        router.push('/dashboard?actionCreated=true');
      } else {
        alert('Failed to create action plan');
        setIsSaving(false);
      }
    } catch (error) {
      console.error('Error creating action plan:', error);
      alert('An unexpected error occurred');
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    router.push(`/wheels/${params.wheelId}/improve/action`);
  };

  const formatDate = (dateString: string): string => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const targetRating = currentRating + 1;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            When Will This Be Done?
          </h1>
          <p className="text-muted-foreground">
            Set a deadline for your action plan
          </p>
        </div>

        {/* Deadline picker */}
        <div className="mb-8">
          <Label htmlFor="deadline" className="text-lg font-medium">
            Deadline
          </Label>
          <div className="relative mt-2">
            <Input
              id="deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              min={new Date(Date.now() + 86400000).toISOString().split('T')[0]} // Tomorrow
              className="pl-10"
            />
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          </div>
        </div>

        {/* Confirmation summary */}
        <div className="mb-8 p-6 bg-card border border-border rounded-lg">
          <h3 className="text-lg font-semibold text-foreground mb-4">
            Confirmation
          </h3>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              By <span className="font-semibold text-foreground">{formatDate(deadline)}</span>, you will:
            </p>
            <p className="text-lg font-medium text-foreground pl-4 border-l-4 border-primary">
              {action}
            </p>
            <p className="text-muted-foreground pt-2">
              This will move <span className="font-semibold text-foreground">{categoryName}</span> from{' '}
              <span className="font-semibold text-foreground">{currentRating}/10</span> to{' '}
              <span className="font-semibold text-primary">{targetRating}/10</span>.
            </p>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex justify-between">
          <Button
            variant="outline"
            onClick={handleBack}
            disabled={isSaving}
            className="gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Edit
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || !deadline}
            className="gap-2"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              'Confirm Action Plan'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
