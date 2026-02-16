'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CategoryInput, Category } from '@/components/life-wheel/CategoryInput';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ArrowRight } from 'lucide-react';

/**
 * Wheel Creation - Step 1: Add Categories
 * Users add 3-12 categories for their Life Wheel
 * Accepts optional ?project_id query param for MyVA integration
 */
function NewWheelStep1Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('project_id');

  const [categories, setCategories] = useState<Category[]>([]);
  const [voiceEnabled] = useState(true); // TODO: Check if user has API key configured
  const [showDescriptionInput, setShowDescriptionInput] = useState(false);
  const [description, setDescription] = useState('');
  const [loadingFromDescription, setLoadingFromDescription] = useState(false);

  const handleNext = () => {
    // Store categories in sessionStorage for multi-step flow
    sessionStorage.setItem('wheelCategories', JSON.stringify(categories));
    if (projectId) {
      sessionStorage.setItem('wheelProjectId', projectId);
    }
    router.push('/wheels/new/rate');
  };

  // US-065: Generate categories from description
  const handleGenerateFromDescription = async () => {
    if (!description.trim()) return;

    setLoadingFromDescription(true);
    try {
      const response = await fetch('/api/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'top-level',
          description: description.trim(),
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate categories');
      }

      const data = await response.json();
      const suggestedCategories: Category[] = (data.suggestions || []).map((name: string) => ({
        id: `cat-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        name,
        color: `hsl(${Math.random() * 360}, 70%, 60%)`,
      }));

      setCategories(suggestedCategories);
      setShowDescriptionInput(false);
      setDescription('');
    } catch (error) {
      console.error('Error generating categories:', error);
      alert('Failed to generate categories. Please try again.');
    } finally {
      setLoadingFromDescription(false);
    }
  };

  const canProceed = categories.length >= 3;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-primary">Step 1 of 3</span>
            <span className="text-sm text-muted-foreground">Add Categories</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: '33%' }} />
          </div>
        </div>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Create Your Life Wheel
          </h1>
          <p className="text-muted-foreground">
            Let's start by identifying the key areas of your life. What categories matter most to you?
          </p>
        </div>

        {/* US-065: Create from Description */}
        {voiceEnabled && (
          <div className="mb-8">
            {!showDescriptionInput ? (
              <Button
                variant="outline"
                onClick={() => setShowDescriptionInput(true)}
                className="w-full sm:w-auto"
              >
                💬 Describe Your Situation
              </Button>
            ) : (
              <div className="space-y-3 p-4 bg-muted/50 rounded-lg border border-border">
                <p className="text-sm font-medium text-foreground">
                  Describe your current situation or goals:
                </p>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., I'm a freelance designer juggling multiple clients, trying to stay healthy, and maintain relationships..."
                  rows={4}
                  className="w-full"
                />
                <div className="flex gap-2">
                  <Button
                    onClick={handleGenerateFromDescription}
                    disabled={!description.trim() || loadingFromDescription}
                  >
                    {loadingFromDescription ? 'Generating...' : 'Generate Categories'}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowDescriptionInput(false);
                      setDescription('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground italic">
                  AI will suggest relevant categories based on your description. You can edit them after.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Category Input Component */}
        <div className="mb-8">
          <CategoryInput
            categories={categories}
            onChange={setCategories}
            maxCategories={12}
            minCategories={3}
            showColorPicker={false}
            voiceInputEnabled={voiceEnabled}
            aiSuggestionsEnabled={voiceEnabled}
          />
        </div>

        {/* Reference examples */}
        <div className="mb-8 p-4 bg-muted/50 rounded-lg border border-border">
          <p className="text-sm font-medium text-foreground mb-2">
            Common life categories for inspiration:
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              'Health & Fitness',
              'Career & Work',
              'Finances',
              'Relationships',
              'Family',
              'Personal Growth',
              'Recreation & Fun',
              'Physical Environment',
              'Contribution & Giving',
              'Spirituality',
              'Mental Well-being',
              'Creativity',
            ].map((example) => (
              <span
                key={example}
                className="px-3 py-1 bg-card border border-border rounded-full text-xs text-muted-foreground"
              >
                {example}
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-3 italic">
            These are just suggestions — use categories that resonate with you.
          </p>
        </div>

        {/* Navigation */}
        <div className="flex justify-between items-center">
          <Button
            variant="outline"
            onClick={() => router.back()}
          >
            Cancel
          </Button>
          <Button
            onClick={handleNext}
            disabled={!canProceed}
            className="gap-2"
          >
            Next: Rate Categories
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        {/* Help text */}
        {!canProceed && categories.length > 0 && (
          <p className="text-sm text-muted-foreground mt-4 text-center">
            Add at least {3 - categories.length} more {3 - categories.length === 1 ? 'category' : 'categories'} to continue
          </p>
        )}
      </div>
    </div>
  );
}

export default function NewWheelStep1Page() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    }>
      <NewWheelStep1Content />
    </Suspense>
  );
}
