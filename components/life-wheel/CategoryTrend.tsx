'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { X, TrendingUp } from 'lucide-react';

interface TrendDataPoint {
  date: string;
  rating: number;
  wheelId: string;
  wheelTitle: string;
}

interface CategoryTrendProps {
  categoryName: string;
  onClose: () => void;
}

export default function CategoryTrend({ categoryName, onClose }: CategoryTrendProps) {
  const { profile } = useAuth();
  const [trendData, setTrendData] = useState<TrendDataPoint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile && categoryName) {
      fetchTrendData();
    }
  }, [profile, categoryName]);

  const fetchTrendData = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch(
        `/api/trends/category?name=${encodeURIComponent(categoryName)}`
      );

      if (!response.ok) throw new Error('Failed to fetch trend data');

      const data = await response.json();
      setTrendData(data.trendData || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  // Calculate chart dimensions and scales
  const chartWidth = 800;
  const chartHeight = 400;
  const padding = { top: 40, right: 40, bottom: 60, left: 60 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;

  const minRating = 1;
  const maxRating = 10;

  // Generate path for line chart
  const getChartPath = () => {
    if (trendData.length === 0) return '';

    const points = trendData.map((point, index) => {
      const x = padding.left + (index / (trendData.length - 1 || 1)) * innerWidth;
      const y =
        padding.top +
        innerHeight -
        ((point.rating - minRating) / (maxRating - minRating)) * innerHeight;
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
    });

    return points.join(' ');
  };

  // Generate data points for interaction
  const getDataPoints = () => {
    return trendData.map((point, index) => {
      const x = padding.left + (index / (trendData.length - 1 || 1)) * innerWidth;
      const y =
        padding.top +
        innerHeight -
        ((point.rating - minRating) / (maxRating - minRating)) * innerHeight;
      return { x, y, ...point };
    });
  };

  const handlePointClick = (wheelId: string) => {
    window.location.href = `/wheels/${wheelId}`;
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-lg w-full max-w-4xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-card border-b border-border p-6 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-primary" />
              {categoryName} Trend
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              How this category has changed over time
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-muted rounded-md transition-colors"
            aria-label="Close trend view"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {isLoading && (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
              <p className="text-muted-foreground">Loading trend data...</p>
            </div>
          )}

          {error && (
            <div className="bg-destructive/10 border border-destructive rounded-lg p-4 text-destructive">
              {error}
            </div>
          )}

          {!isLoading && !error && trendData.length === 0 && (
            <div className="text-center py-12">
              <TrendingUp className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-xl font-semibold mb-2">No trend data available</h3>
              <p className="text-muted-foreground">
                This category needs to appear in multiple wheels to show a trend.
              </p>
            </div>
          )}

          {!isLoading && !error && trendData.length > 0 && (
            <>
              {/* Chart */}
              <div className="mb-8 overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-auto"
                  role="img"
                  aria-label={`Line chart showing rating trend for ${categoryName} category`}
                >
                  {/* Grid lines */}
                  {Array.from({ length: 10 }, (_, i) => {
                    const y =
                      padding.top +
                      innerHeight -
                      (i / 9) * innerHeight;
                    return (
                      <g key={i}>
                        <line
                          x1={padding.left}
                          y1={y}
                          x2={chartWidth - padding.right}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity={0.1}
                          strokeWidth={1}
                        />
                        <text
                          x={padding.left - 10}
                          y={y + 4}
                          textAnchor="end"
                          fontSize={12}
                          fill="currentColor"
                          className="text-muted-foreground"
                        >
                          {minRating + i}
                        </text>
                      </g>
                    );
                  })}

                  {/* Y-axis label */}
                  <text
                    x={20}
                    y={chartHeight / 2}
                    textAnchor="middle"
                    fontSize={14}
                    fontWeight="bold"
                    fill="currentColor"
                    transform={`rotate(-90, 20, ${chartHeight / 2})`}
                  >
                    Rating (1-10)
                  </text>

                  {/* X-axis labels */}
                  {getDataPoints().map((point, index) => (
                    <text
                      key={index}
                      x={point.x}
                      y={chartHeight - padding.bottom + 20}
                      textAnchor="middle"
                      fontSize={10}
                      fill="currentColor"
                      className="text-muted-foreground"
                    >
                      {new Date(point.date).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </text>
                  ))}

                  {/* X-axis label */}
                  <text
                    x={chartWidth / 2}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    fontSize={14}
                    fontWeight="bold"
                    fill="currentColor"
                  >
                    Date
                  </text>

                  {/* Line */}
                  <path
                    d={getChartPath()}
                    fill="none"
                    stroke="hsl(var(--primary))"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Data points */}
                  {getDataPoints().map((point, index) => (
                    <g key={index}>
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={8}
                        fill="hsl(var(--primary))"
                        stroke="hsl(var(--card))"
                        strokeWidth={3}
                        className="cursor-pointer hover:r-10 transition-all"
                        onClick={() => handlePointClick(point.wheelId)}
                        aria-label={`Rating ${point.rating} on ${new Date(
                          point.date
                        ).toLocaleDateString()}, click to view wheel`}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            handlePointClick(point.wheelId);
                          }
                        }}
                      />
                    </g>
                  ))}
                </svg>
              </div>

              {/* Data Table */}
              <div className="bg-muted rounded-lg p-4">
                <h3 className="font-semibold mb-4">Historical Data</h3>
                <div className="space-y-2">
                  {trendData.map((point, index) => (
                    <button
                      key={index}
                      onClick={() => handlePointClick(point.wheelId)}
                      className="w-full flex items-center justify-between p-3 bg-card rounded-md hover:bg-card/80 transition-colors text-left"
                    >
                      <div>
                        <div className="font-medium">{point.wheelTitle}</div>
                        <div className="text-sm text-muted-foreground">
                          {new Date(point.date).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="text-2xl font-bold text-primary">
                        {point.rating}/10
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Alternative for Screen Readers */}
              <div className="sr-only" aria-live="polite">
                Trend data for {categoryName}: {trendData.length} data points. Ratings range
                from {Math.min(...trendData.map((d) => d.rating))} to{' '}
                {Math.max(...trendData.map((d) => d.rating))}.
                {trendData.length > 1 &&
                  ` Latest rating is ${trendData[trendData.length - 1].rating} on ${new Date(
                    trendData[trendData.length - 1].date
                  ).toLocaleDateString()}.`}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
