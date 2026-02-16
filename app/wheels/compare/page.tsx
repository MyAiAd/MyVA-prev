'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { WheelVisualization } from '@/components/life-wheel/WheelVisualization';

interface WheelDetail {
  id: string;
  title: string;
  created_at: string;
  categories: {
    id: string;
    name: string;
    color: string;
    ratings: { rating: number; created_at: string }[];
  }[];
}

function CompareContent() {
  const searchParams = useSearchParams();
  const wheel1Id = searchParams.get('wheel1');
  const wheel2Id = searchParams.get('wheel2');

  const [wheel1, setWheel1] = useState<WheelDetail | null>(null);
  const [wheel2, setWheel2] = useState<WheelDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wheel1Id && wheel2Id) {
      fetchWheels();
    } else {
      setError('Two wheels must be selected for comparison');
      setIsLoading(false);
    }
  }, [wheel1Id, wheel2Id]);

  const fetchWheels = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const [response1, response2] = await Promise.all([
        fetch(`/api/wheels/${wheel1Id}`),
        fetch(`/api/wheels/${wheel2Id}`),
      ]);

      if (!response1.ok || !response2.ok) {
        throw new Error('Failed to fetch wheels');
      }

      const data1 = await response1.json();
      const data2 = await response2.json();

      setWheel1(data1.wheel);
      setWheel2(data2.wheel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  // Prepare visualization data
  const getWheelData = (wheel: WheelDetail | null) => {
    if (!wheel) return [];
    return wheel.categories.map((cat) => {
      const latestRating = cat.ratings.length > 0
        ? cat.ratings.sort((a, b) => 
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )[0].rating
        : 5;
      
      return {
        label: cat.name,
        rating: latestRating,
        color: cat.color,
      };
    });
  };

  // Generate comparison data
  const getComparisonData = () => {
    if (!wheel1 || !wheel2) return [];

    const allCategories = new Set<string>();
    wheel1.categories.forEach((cat) => allCategories.add(cat.name.toLowerCase()));
    wheel2.categories.forEach((cat) => allCategories.add(cat.name.toLowerCase()));

    const comparisons = Array.from(allCategories).map((categoryName) => {
      const cat1 = wheel1.categories.find((c) => c.name.toLowerCase() === categoryName);
      const cat2 = wheel2.categories.find((c) => c.name.toLowerCase() === categoryName);

      const rating1 = cat1?.ratings.length
        ? cat1.ratings.sort((a, b) => 
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )[0].rating
        : null;

      const rating2 = cat2?.ratings.length
        ? cat2.ratings.sort((a, b) => 
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )[0].rating
        : null;

      const delta = rating1 !== null && rating2 !== null ? rating2 - rating1 : null;

      return {
        category: categoryName,
        rating1,
        rating2,
        delta,
        inWheel1: !!cat1,
        inWheel2: !!cat2,
      };
    });

    return comparisons.sort((a, b) => a.category.localeCompare(b.category));
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-4 pb-24 md:pb-4 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading comparison...</p>
        </div>
      </div>
    );
  }

  if (error || !wheel1 || !wheel2) {
    return (
      <div className="min-h-screen bg-background p-4 pb-24 md:pb-4">
        <div className="max-w-6xl mx-auto">
          <Link
            href="/history"
            className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to History</span>
          </Link>
          <div className="bg-destructive/10 border border-destructive rounded-lg p-4 text-destructive">
            {error || 'Failed to load wheels'}
          </div>
        </div>
      </div>
    );
  }

  const wheel1Data = getWheelData(wheel1);
  const wheel2Data = getWheelData(wheel2);
  const comparisonData = getComparisonData();

  return (
    <div className="min-h-screen bg-background p-4 pb-24 md:pb-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/history"
            className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to History</span>
          </Link>
          <h1 className="text-4xl font-bold mb-2">Wheel Comparison</h1>
          <p className="text-muted-foreground">
            Comparing {wheel1.title} with {wheel2.title}
          </p>
        </div>

        {/* Wheel Visualizations */}
        <div className="grid md:grid-cols-2 gap-8 mb-12">
          {/* Wheel 1 */}
          <div className="bg-card border border-border rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-2">{wheel1.title}</h2>
            <p className="text-sm text-muted-foreground mb-4">
              {new Date(wheel1.created_at).toLocaleDateString()}
            </p>
            <div className="flex justify-center">
              <WheelVisualization
                categories={wheel1Data}
                animate={false}
                showDetailCard={false}
              />
            </div>
          </div>

          {/* Wheel 2 */}
          <div className="bg-card border border-border rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-2">{wheel2.title}</h2>
            <p className="text-sm text-muted-foreground mb-4">
              {new Date(wheel2.created_at).toLocaleDateString()}
            </p>
            <div className="flex justify-center">
              <WheelVisualization
                categories={wheel2Data}
                animate={false}
                showDetailCard={false}
              />
            </div>
          </div>
        </div>

        {/* Comparison Table */}
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="p-6 border-b border-border">
            <h2 className="text-2xl font-semibold">Category Comparison</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-muted">
                <tr>
                  <th className="px-6 py-3 text-left text-sm font-medium text-foreground">
                    Category
                  </th>
                  <th className="px-6 py-3 text-center text-sm font-medium text-foreground">
                    {wheel1.title}
                  </th>
                  <th className="px-6 py-3 text-center text-sm font-medium text-foreground">
                    {wheel2.title}
                  </th>
                  <th className="px-6 py-3 text-center text-sm font-medium text-foreground">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {comparisonData.map((item) => (
                  <tr key={item.category} className="hover:bg-muted/50">
                    <td className="px-6 py-4 text-sm capitalize">
                      {item.category}
                      {!item.inWheel1 && (
                        <span className="ml-2 text-xs text-muted-foreground">(new)</span>
                      )}
                      {!item.inWheel2 && (
                        <span className="ml-2 text-xs text-muted-foreground">(removed)</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center text-sm">
                      {item.rating1 !== null ? (
                        <span className="font-medium">{item.rating1}/10</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center text-sm">
                      {item.rating2 !== null ? (
                        <span className="font-medium">{item.rating2}/10</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center text-sm">
                      {item.delta !== null ? (
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                            item.delta > 0
                              ? 'bg-green-500/10 text-green-600'
                              : item.delta < 0
                              ? 'bg-red-500/10 text-red-600'
                              : 'bg-gray-500/10 text-gray-600'
                          }`}
                        >
                          {item.delta > 0 ? (
                            <TrendingUp className="w-4 h-4" />
                          ) : item.delta < 0 ? (
                            <TrendingDown className="w-4 h-4" />
                          ) : (
                            <Minus className="w-4 h-4" />
                          )}
                          <span>
                            {item.delta > 0 ? '+' : ''}
                            {item.delta}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading comparison...</p>
        </div>
      </div>
    }>
      <CompareContent />
    </Suspense>
  );
}
