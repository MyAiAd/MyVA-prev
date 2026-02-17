'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { WheelVisualization, WheelCategory } from '@/components/life-wheel/WheelVisualization';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowLeft, Save, Loader2 } from 'lucide-react';
import { saveWheel } from '@/app/actions/saveWheel';
import { createClient } from '@/lib/database';

interface CategoryWithRating {
  id: string;
  name: string;
  color?: string;
  rating: number;
}

/**
 * Wheel Creation - Step 3: Review and Save
 * Preview wheel visualization and save to database
 */
export default function NewWheelStep3Page() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryWithRating[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Retrieve data from sessionStorage
    const storedCategories = sessionStorage.getItem('wheelCategories');
    const storedRatings = sessionStorage.getItem('wheelRatings');

    if (!storedCategories || !storedRatings) {
      // Redirect back if missing data
      router.push('/wheels/new');
      return;
    }

    const parsedCategories = JSON.parse(storedCategories);
    const parsedRatings = JSON.parse(storedRatings);

    setCategories(parsedCategories);
    setRatings(parsedRatings);

    // Generate default title with current date
    const today = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    setTitle(`My Wheel — ${today}`);
  }, [router]);

  const handleBack = () => {
    router.push('/wheels/new/rate');
  };

  const handleEditCategories = () => {
    router.push('/wheels/new');
  };

  const handleEditRatings = () => {
    router.push('/wheels/new/rate');
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);

    try {
      // Retrieve project_id if it exists
      const projectId = sessionStorage.getItem('wheelProjectId');

      // Prepare categories with ratings
      const categoriesWithRatings = categories.map((cat) => ({
        name: cat.name,
        rating: ratings[cat.id],
        color: cat.color,
      }));

      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const result = await saveWheel({
        title: title.trim() || `My Wheel — ${new Date().toLocaleDateString()}`,
        categories: categoriesWithRatings,
        projectId: projectId || undefined,
        accessToken: session?.access_token,
      });

      if (result.success && result.wheelId) {
        // Clear sessionStorage
        sessionStorage.removeItem('wheelCategories');
        sessionStorage.removeItem('wheelRatings');
        sessionStorage.removeItem('wheelProjectId');

        // Redirect to wheel detail page
        router.push(`/wheels/${result.wheelId}`);
      } else {
        setError(result.error || 'Failed to save wheel');
        setIsSaving(false);
      }
    } catch (err) {
      console.error('Error saving wheel:', err);
      setError('An unexpected error occurred');
      setIsSaving(false);
    }
  };

  // Prepare wheel data for visualization
  const wheelCategories: WheelCategory[] = categories.map((cat) => ({
    label: cat.name,
    rating: ratings[cat.id] || 5,
    color: cat.color || '#3b82f6',
  }));

  if (categories.length === 0) {
    return null; // Will redirect in useEffect
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-primary">Step 3 of 3</span>
            <span className="text-sm text-muted-foreground">Review & Save</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: '100%' }} />
          </div>
        </div>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Review Your Wheel
          </h1>
          <p className="text-muted-foreground">
            Here's your Life Wheel. Give it a title and save it!
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-8 mb-8">
          {/* Wheel visualization */}
          <div className="order-2 md:order-1">
            <div className="bg-card border border-border rounded-lg p-6">
              <WheelVisualization
                categories={wheelCategories}
                width={500}
                height={500}
                animate={true}
                showDetailCard={false}
              />
            </div>
          </div>

          {/* Title and controls */}
          <div className="order-1 md:order-2 space-y-6">
            {/* Title input */}
            <div className="space-y-2">
              <Label htmlFor="wheel-title">Wheel Title</Label>
              <Input
                id="wheel-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="My Wheel — Jan 1, 2024"
                maxLength={100}
              />
              <p className="text-xs text-muted-foreground">
                Give your wheel a memorable name
              </p>
            </div>

            {/* Summary stats */}
            <div className="p-4 bg-muted/50 rounded-lg border border-border space-y-3">
              <h3 className="font-medium text-foreground">Summary</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Categories:</span>
                  <span className="font-medium text-foreground">{categories.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Average rating:</span>
                  <span className="font-medium text-foreground">
                    {(
                      Object.values(ratings).reduce((a, b) => a + b, 0) / categories.length
                    ).toFixed(1)} / 10
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Highest:</span>
                  <span className="font-medium text-foreground">
                    {Math.max(...Object.values(ratings))} / 10
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Lowest:</span>
                  <span className="font-medium text-foreground">
                    {Math.min(...Object.values(ratings))} / 10
                  </span>
                </div>
              </div>
            </div>

            {/* Edit links */}
            <div className="space-y-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleEditCategories}
                className="w-full"
              >
                Edit Categories
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleEditRatings}
                className="w-full"
              >
                Edit Ratings
              </Button>
            </div>

            {/* Error message */}
            {error && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex justify-between items-center">
          <Button
            variant="outline"
            onClick={handleBack}
            disabled={isSaving}
            className="gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="gap-2"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save Wheel
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
