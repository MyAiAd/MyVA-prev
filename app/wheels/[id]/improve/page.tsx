'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';

interface PageProps {
  params: {
    wheelId: string;
  };
}

interface Category {
  id: string;
  name: string;
  rating: number;
  color: string;
}

/**
 * +1 Improvement Selection
 * User picks one sub-category to improve by 1 point
 */
export default function ImprovementSelectionPage({ params }: PageProps) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Fetch wheel categories
    const fetchCategories = async () => {
      try {
        const response = await fetch(`/api/wheels/${params.wheelId}/categories`);
        if (response.ok) {
          const data = await response.json();
          setCategories(data.categories);
        }
      } catch (error) {
        console.error('Error fetching categories:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchCategories();
  }, [params.wheelId]);

  const handleNext = () => {
    if (!selectedCategoryId) return;

    // Store selected category for action plan creation
    sessionStorage.setItem('improvementCategoryId', selectedCategoryId);
    sessionStorage.setItem('improvementWheelId', params.wheelId);
    
    router.push(`/wheels/${params.wheelId}/improve/action`);
  };

  const selectedCategory = categories.find(cat => cat.id === selectedCategoryId);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Choose One to Improve
          </h1>
          <p className="text-muted-foreground mb-4">
            Which of these would you like to improve by 1 point? Just one.
          </p>
          <div className="p-4 bg-muted/50 rounded-lg border border-border">
            <p className="text-sm text-muted-foreground">
              💡 Improving this sub-category will help improve your overall parent category too.
            </p>
          </div>
        </div>

        {/* Category selection */}
        <div className="space-y-3 mb-8">
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => setSelectedCategoryId(category.id)}
              className={`w-full p-6 border rounded-lg transition-all text-left ${
                selectedCategoryId === category.id
                  ? 'border-primary bg-primary/5 shadow-md'
                  : 'border-border bg-card hover:border-primary/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 flex-1">
                  <div
                    className="w-6 h-6 rounded-full flex-shrink-0"
                    style={{ backgroundColor: category.color }}
                    aria-hidden="true"
                  />
                  <div className="flex-1">
                    <h3 className="font-semibold text-lg text-foreground mb-1">
                      {category.name}
                    </h3>
                    <div className="flex items-center gap-4 text-sm">
                      <span className="text-muted-foreground">
                        Current: {category.rating}/10
                      </span>
                      <span className="text-primary font-medium">
                        → Target: {category.rating + 1}/10
                      </span>
                    </div>
                  </div>
                </div>
                {selectedCategoryId === category.id && (
                  <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary flex items-center justify-center">
                    <svg
                      className="w-4 h-4 text-primary-foreground"
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path d="M5 13l4 4L19 7"></path>
                    </svg>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Navigation */}
        <div className="flex justify-end">
          <Button
            onClick={handleNext}
            disabled={!selectedCategoryId}
            className="gap-2"
          >
            Next: Create Action Plan
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
