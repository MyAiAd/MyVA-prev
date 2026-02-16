'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RatingSlider } from '@/components/life-wheel/RatingSlider';
import { Button } from '@/components/ui/button';
import { ArrowRight, ArrowLeft } from 'lucide-react';

interface CategoryWithRating {
  id: string;
  name: string;
  color?: string;
  rating?: number;
}

/**
 * Wheel Creation - Step 2: Rate Categories
 * Users rate each category on happiness scale 1-10
 */
export default function NewWheelStep2Page() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryWithRating[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [previousRatings, setPreviousRatings] = useState<{ [name: string]: number }>({});

  useEffect(() => {
    // Retrieve categories from sessionStorage
    const storedCategories = sessionStorage.getItem('wheelCategories');
    if (!storedCategories) {
      // Redirect back to step 1 if no categories
      router.push('/wheels/new');
      return;
    }

    const parsedCategories = JSON.parse(storedCategories);
    setCategories(parsedCategories);

    // Check for previous ratings (from re-assessment)
    const storedPreviousRatings = sessionStorage.getItem('wheelPreviousRatings');
    if (storedPreviousRatings) {
      setPreviousRatings(JSON.parse(storedPreviousRatings));
    }

    // Initialize ratings (check if we have stored ratings from previous visit)
    const storedRatings = sessionStorage.getItem('wheelRatings');
    if (storedRatings) {
      setRatings(JSON.parse(storedRatings));
    } else {
      // Initialize with default rating of 5
      const initialRatings: Record<string, number> = {};
      parsedCategories.forEach((cat: CategoryWithRating) => {
        initialRatings[cat.id] = 5;
      });
      setRatings(initialRatings);
    }
  }, [router]);

  const handleRating = (categoryId: string, rating: number) => {
    const newRatings = { ...ratings, [categoryId]: rating };
    setRatings(newRatings);
    // Save incrementally to sessionStorage
    sessionStorage.setItem('wheelRatings', JSON.stringify(newRatings));
  };

  const handleBack = () => {
    router.push('/wheels/new');
  };

  const handleNext = () => {
    // Save ratings and proceed to step 3
    sessionStorage.setItem('wheelRatings', JSON.stringify(ratings));
    router.push('/wheels/new/review');
  };

  const allRated = categories.every((cat) => ratings[cat.id] !== undefined);

  if (categories.length === 0) {
    return null; // Will redirect in useEffect
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-primary">Step 2 of 3</span>
            <span className="text-sm text-muted-foreground">Rate Categories</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all" style={{ width: '66%' }} />
          </div>
        </div>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Rate Your Categories
          </h1>
          <p className="text-muted-foreground">
            For each category, rate how happy you are with where it's at right now.
          </p>
        </div>

        {/* Rating sliders for each category */}
        <div className="space-y-8 mb-8">
          {categories.map((category, index) => {
            const previousRating = previousRatings[category.name.toLowerCase()];
            
            return (
              <div key={category.id} className="p-6 bg-card border border-border rounded-lg">
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className="w-4 h-4 rounded-full flex-shrink-0"
                    style={{ backgroundColor: category.color }}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-muted-foreground">
                    {index + 1} of {categories.length}
                  </span>
                  {previousRating && (
                    <span className="ml-auto text-sm text-muted-foreground bg-muted px-2 py-1 rounded">
                      Last time: {previousRating}/10
                    </span>
                  )}
                </div>
                <RatingSlider
                  categoryLabel={category.name}
                  initialValue={ratings[category.id] || 5}
                  onRate={(rating) => handleRating(category.id, rating)}
                  showNumberInput={true}
                />
              </div>
            );
          })}
        </div>

        {/* Navigation */}
        <div className="flex justify-between items-center">
          <Button
            variant="outline"
            onClick={handleBack}
            className="gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <Button
            onClick={handleNext}
            disabled={!allRated}
            className="gap-2"
          >
            Next: Review & Save
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
