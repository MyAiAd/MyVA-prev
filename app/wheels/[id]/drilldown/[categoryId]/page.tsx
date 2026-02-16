'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CategoryInput, Category } from '@/components/life-wheel/CategoryInput';
import { Button } from '@/components/ui/button';
import { ArrowRight, ArrowLeft } from 'lucide-react';

interface PageProps {
  params: {
    id: string;
    categoryId: string;
  };
}

/**
 * Drill-down Step 1: Sub-category creation
 * Break down a parent category into sub-categories
 */
export default function DrillDownPage({ params }: PageProps) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [parentCategoryName, setParentCategoryName] = useState('');
  const [loading, setLoading] = useState(true);
  const [voiceEnabled] = useState(true); // TODO: Check if user has API key configured

  useEffect(() => {
    // Fetch parent category name
    const fetchParentCategory = async () => {
      try {
        const response = await fetch(`/api/categories/${params.categoryId}`);
        if (response.ok) {
          const data = await response.json();
          setParentCategoryName(data.name);
        }
      } catch (error) {
        console.error('Error fetching parent category:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchParentCategory();
  }, [params.categoryId]);

  const handleNext = () => {
    // Store sub-categories in sessionStorage
    sessionStorage.setItem('drilldownCategories', JSON.stringify(categories));
    sessionStorage.setItem('parentWheelId', params.id);
    sessionStorage.setItem('parentCategoryId', params.categoryId);
    router.push(`/wheels/${params.id}/drilldown/${params.categoryId}/rate`);
  };

  const canProceed = categories.length >= 3 && categories.length <= 10;

  // Static reference examples based on common parent categories
  const getExamples = () => {
    const commonExamples: Record<string, string[]> = {
      health: ['Exercise', 'Nutrition', 'Sleep', 'Mental Health', 'Medical Care'],
      career: ['Skills Development', 'Work-Life Balance', 'Income', 'Career Growth', 'Job Satisfaction'],
      relationships: ['Family', 'Friends', 'Partner', 'Social Life', 'Communication'],
      finances: ['Income', 'Savings', 'Investments', 'Debt Management', 'Financial Planning'],
      default: ['Area 1', 'Area 2', 'Area 3', 'Area 4', 'Area 5'],
    };

    const key = parentCategoryName.toLowerCase();
    for (const [category, examples] of Object.entries(commonExamples)) {
      if (key.includes(category)) {
        return examples;
      }
    }
    return commonExamples.default;
  };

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
            Break Down "{parentCategoryName}"
          </h1>
          <p className="text-muted-foreground">
            Let's break down {parentCategoryName}. What are the parts that make up {parentCategoryName} for you?
          </p>
        </div>

        {/* Category Input Component */}
        <div className="mb-8">
          <CategoryInput
            categories={categories}
            onChange={setCategories}
            maxCategories={10}
            minCategories={3}
            showColorPicker={false}
            voiceInputEnabled={voiceEnabled}
          />
        </div>

        {/* Reference examples */}
        <div className="mb-8 p-4 bg-muted/50 rounded-lg border border-border">
          <p className="text-sm font-medium text-foreground mb-2">
            Common sub-categories for inspiration:
          </p>
          <div className="flex flex-wrap gap-2">
            {getExamples().map((example) => (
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
            onClick={() => router.push(`/wheels/${params.id}`)}
            className="gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <Button
            onClick={handleNext}
            disabled={!canProceed}
            className="gap-2"
          >
            Next: Rate Sub-Categories
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        {/* Help text */}
        {categories.length > 0 && !canProceed && (
          <p className="text-sm text-muted-foreground mt-4 text-center">
            {categories.length < 3
              ? `Add at least ${3 - categories.length} more ${3 - categories.length === 1 ? 'category' : 'categories'}`
              : `You can have maximum 10 sub-categories (currently ${categories.length})`}
          </p>
        )}
      </div>
    </div>
  );
}
