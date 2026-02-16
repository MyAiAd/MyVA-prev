'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { CategoryInput, Category } from '@/components/life-wheel/CategoryInput';
import { Button } from '@/components/ui/button';
import { ArrowRight, AlertCircle } from 'lucide-react';

/**
 * US-055: Re-assessment flow
 * Pre-populates categories from the most recent wheel
 * Users can add/remove/rename categories before rating
 */
function ReassessWheelContent() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previousWheelTitle, setPreviousWheelTitle] = useState<string>('');

  // Fetch previous wheel and pre-populate categories
  useEffect(() => {
    const fetchPreviousWheel = async () => {
      const sourceWheelId = sessionStorage.getItem('reassessmentSourceWheelId');
      
      if (!sourceWheelId) {
        setError('No previous wheel found for re-assessment');
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(`/api/wheels/${sourceWheelId}`);
        if (!response.ok) {
          throw new Error('Failed to fetch previous wheel');
        }

        const data = await response.json();
        setPreviousWheelTitle(data.wheel.title);

        // Pre-populate categories with previous names
        const prePop: Category[] = data.wheel.categories.map((cat: any, index: number) => ({
          id: `${Date.now()}-${index}`,
          label: cat.name,
          color: cat.color || undefined,
        }));

        setCategories(prePop);

        // Store previous ratings for reference (lowercase names for case-insensitive lookup)
        const prevRatings: { [name: string]: number } = {};
        data.wheel.categories.forEach((cat: any) => {
          if (cat.rating) {
            prevRatings[cat.name.toLowerCase()] = cat.rating;
          }
        });
        sessionStorage.setItem('wheelPreviousRatings', JSON.stringify(prevRatings));
      } catch (err) {
        console.error('Error fetching previous wheel:', err);
        setError('Could not load previous wheel');
      } finally {
        setLoading(false);
      }
    };

    fetchPreviousWheel();
  }, []);

  const handleNext = () => {
    // Store categories in sessionStorage for multi-step flow
    sessionStorage.setItem('wheelCategories', JSON.stringify(categories));
    sessionStorage.setItem('isReassessment', 'true');
    sessionStorage.removeItem('reassessmentSourceWheelId'); // Clean up
    router.push('/wheels/new/rate');
  };

  const canProceed = categories.length >= 3;

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading your previous wheel...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center max-w-md mx-auto px-4">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">
            Could Not Load Previous Wheel
          </h2>
          <p className="text-muted-foreground mb-6">{error}</p>
          <Button onClick={() => router.push('/wheels/new')}>
            Start Fresh Wheel Instead
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-primary">Re-assessment</span>
            <span className="text-sm text-muted-foreground">Step 1 of 3</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: '33%' }} />
          </div>
        </div>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Re-assess Your Life Wheel
          </h1>
          <p className="text-muted-foreground mb-4">
            We've pre-loaded the categories from your last wheel: <span className="font-medium text-foreground">&ldquo;{previousWheelTitle}&rdquo;</span>
          </p>
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
            <p className="text-sm text-blue-900 dark:text-blue-100">
              💡 <strong>Feel free to adjust:</strong> Add new categories, remove ones that no longer matter, or rename anything. This is a fresh snapshot — your previous wheels stay exactly as they were.
            </p>
          </div>
        </div>

        {/* Category Input Component */}
        <div className="mb-8">
          <CategoryInput
            categories={categories}
            onChange={setCategories}
            maxCategories={12}
            minCategories={3}
            showColorPicker={false}
          />
        </div>

        {/* Reference examples */}
        <div className="mb-8 p-4 bg-muted/50 rounded-lg border border-border">
          <p className="text-sm font-medium text-foreground mb-2">
            Need more ideas? Common life categories:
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
        </div>

        {/* Navigation */}
        <div className="flex justify-between items-center">
          <Button
            variant="outline"
            onClick={() => router.push('/dashboard')}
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

export default function ReassessWheelPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    }>
      <ReassessWheelContent />
    </Suspense>
  );
}
