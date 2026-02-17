'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RatingSlider } from '@/components/life-wheel/RatingSlider';
import { WheelVisualization, WheelCategory } from '@/components/life-wheel/WheelVisualization';
import { Button } from '@/components/ui/button';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { saveWheel } from '@/app/actions/saveWheel';
import { createClient } from '@/lib/database';

interface CategoryWithRating {
  id: string;
  name: string;
  color?: string;
  rating: number;
}

interface PageProps {
  params: {
    id: string;
    categoryId: string;
  };
}

/**
 * Drill-down Step 2: Rate sub-categories and save mini-wheel
 */
export default function DrillDownRatePage({ params }: PageProps) {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryWithRating[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    // Retrieve categories from sessionStorage
    const storedCategories = sessionStorage.getItem('drilldownCategories');
    if (!storedCategories) {
      router.push(`/wheels/${params.id}`);
      return;
    }

    const parsedCategories = JSON.parse(storedCategories);
    const categoriesWithRatings = parsedCategories.map((cat: any) => ({
      ...cat,
      rating: 5, // Default rating
    }));
    
    setCategories(categoriesWithRatings);

    // Initialize ratings
    const initialRatings: Record<string, number> = {};
    categoriesWithRatings.forEach((cat: CategoryWithRating) => {
      initialRatings[cat.id] = 5;
    });
    setRatings(initialRatings);
  }, [router, params.id]);

  const handleRating = (rating: number) => {
    const currentCat = categories[currentIndex];
    const newRatings = { ...ratings, [currentCat.id]: rating };
    setRatings(newRatings);
  };

  const handleNext = () => {
    if (currentIndex < categories.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      setShowPreview(true);
    }
  };

  const handleBack = () => {
    if (showPreview) {
      setShowPreview(false);
    } else if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    } else {
      router.push(`/wheels/${params.id}/drilldown/${params.categoryId}`);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);

    try {
      const parentWheelId = sessionStorage.getItem('parentWheelId');
      const parentCategoryId = sessionStorage.getItem('parentCategoryId');

      const categoriesWithRatings = categories.map((cat) => ({
        name: cat.name,
        rating: ratings[cat.id],
        color: cat.color,
      }));

      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      const result = await saveWheel({
        title: `${categories[0]?.name} Mini-Wheel`,
        categories: categoriesWithRatings,
        parentWheelId: parentWheelId || undefined,
        parentCategoryId: parentCategoryId || undefined,
        accessToken: session?.access_token,
      });

      if (result.success && result.wheelId) {
        // Clear sessionStorage
        sessionStorage.removeItem('drilldownCategories');
        sessionStorage.removeItem('parentWheelId');
        sessionStorage.removeItem('parentCategoryId');

        // Redirect to +1 improvement selection
        router.push(`/wheels/${result.wheelId}/improve`);
      } else {
        alert(result.error || 'Failed to save mini-wheel');
        setIsSaving(false);
      }
    } catch (err) {
      console.error('Error saving mini-wheel:', err);
      alert('An unexpected error occurred');
      setIsSaving(false);
    }
  };

  if (categories.length === 0) {
    return null;
  }

  if (showPreview) {
    const wheelCategories: WheelCategory[] = categories.map((cat) => ({
      label: cat.name,
      rating: ratings[cat.id],
      color: cat.color || '#3b82f6',
    }));

    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground mb-2">
              Preview Your Mini-Wheel
            </h1>
            <p className="text-muted-foreground">
              Here's how your sub-categories look. Ready to save?
            </p>
          </div>

          <div className="flex justify-center mb-8">
            <WheelVisualization
              categories={wheelCategories}
              width={600}
              height={600}
              animate={true}
              showDetailCard={false}
            />
          </div>

          <div className="flex justify-between">
            <Button variant="outline" onClick={handleBack} disabled={isSaving}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save & Continue'}
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const currentCategory = categories[currentIndex];

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Progress */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-primary">
              {currentIndex + 1} of {categories.length}
            </span>
            <span className="text-sm text-muted-foreground">Rate Sub-Categories</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div
              className="bg-primary h-2 rounded-full transition-all"
              style={{ width: `${((currentIndex + 1) / categories.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Rating UI */}
        <div className="p-6 bg-card border border-border rounded-lg mb-8">
          <RatingSlider
            categoryLabel={currentCategory.name}
            initialValue={ratings[currentCategory.id]}
            onRate={handleRating}
            showNumberInput={true}
          />
        </div>

        {/* Navigation */}
        <div className="flex justify-between">
          <Button variant="outline" onClick={handleBack} className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <Button onClick={handleNext} className="gap-2">
            {currentIndex === categories.length - 1 ? 'Preview' : 'Next'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
