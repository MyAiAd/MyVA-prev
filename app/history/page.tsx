'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { Calendar, TrendingUp, CircleDot, ArrowLeft } from 'lucide-react';

interface WheelSummary {
  id: string;
  title: string;
  created_at: string;
  averageRating: number;
  categoryCount: number;
}

export default function HistoryPage() {
  const { profile } = useAuth();
  const [wheels, setWheels] = useState<WheelSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [selectedWheels, setSelectedWheels] = useState<string[]>([]);

  useEffect(() => {
    if (profile) {
      fetchWheels();
    }
  }, [profile]);

  const fetchWheels = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      let url = '/api/wheels';
      const params = new URLSearchParams();
      if (startDate) params.append('start_date', startDate);
      if (endDate) params.append('end_date', endDate);
      if (params.toString()) url += `?${params.toString()}`;

      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch wheels');
      
      const data = await response.json();
      setWheels(data.wheels || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFilterChange = () => {
    fetchWheels();
  };

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setTimeout(() => fetchWheels(), 100);
  };

  const toggleWheelSelection = (wheelId: string) => {
    setSelectedWheels((prev) => {
      if (prev.includes(wheelId)) {
        return prev.filter((id) => id !== wheelId);
      } else if (prev.length < 2) {
        return [...prev, wheelId];
      } else {
        // Replace first selection if already 2 selected
        return [prev[1], wheelId];
      }
    });
  };

  const handleCompare = () => {
    if (selectedWheels.length === 2) {
      window.location.href = `/wheels/compare?wheel1=${selectedWheels[0]}&wheel2=${selectedWheels[1]}`;
    }
  };

  return (
    <div className="min-h-screen bg-background p-4 pb-24 md:pb-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <h1 className="text-4xl font-bold">Wheel History</h1>
          <p className="text-muted-foreground mt-2">
            View all your past Life Wheel assessments
          </p>
        </div>

        {/* Compare Mode Toggle */}
        <div className="mb-6 flex items-center justify-between">
          <button
            onClick={() => {
              setCompareMode(!compareMode);
              setSelectedWheels([]);
            }}
            className={`px-4 py-2 rounded-md border transition-colors ${
              compareMode
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-background border-border hover:bg-muted'
            }`}
          >
            {compareMode ? 'Exit Compare Mode' : 'Compare Wheels'}
          </button>
          {compareMode && (
            <button
              onClick={handleCompare}
              disabled={selectedWheels.length !== 2}
              className={`px-4 py-2 rounded-md ${
                selectedWheels.length === 2
                  ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'bg-muted text-muted-foreground cursor-not-allowed'
              }`}
            >
              Compare {selectedWheels.length}/2 wheels
            </button>
          )}
        </div>

        {/* Date Range Filter */}
        <div className="bg-card border border-border rounded-lg p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label htmlFor="start-date" className="block text-sm font-medium mb-2">
                From
              </label>
              <input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-input rounded-md"
              />
            </div>
            <div className="flex-1">
              <label htmlFor="end-date" className="block text-sm font-medium mb-2">
                To
              </label>
              <input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 bg-background border border-input rounded-md"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                onClick={handleFilterChange}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
              >
                Apply Filters
              </button>
              {(startDate || endDate) && (
                <button
                  onClick={clearFilters}
                  className="px-4 py-2 bg-muted text-muted-foreground rounded-md hover:bg-muted/80"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-48 bg-card border border-border rounded-lg animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="bg-destructive/10 border border-destructive rounded-lg p-4 text-destructive">
            {error}
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && wheels.length === 0 && (
          <div className="text-center py-16">
            <CircleDot className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-2xl font-semibold mb-2">No wheels found</h2>
            <p className="text-muted-foreground mb-6">
              {startDate || endDate
                ? 'Try adjusting your date range filters.'
                : 'Create your first wheel to start tracking your life balance.'}
            </p>
            <Link
              href="/wheels/new"
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
            >
              Create Your First Wheel
            </Link>
          </div>
        )}

        {/* Wheels Grid */}
        {!isLoading && !error && wheels.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {wheels.map((wheel) => {
              const isSelected = selectedWheels.includes(wheel.id);
              const WrapperComponent = compareMode ? 'div' : Link;
              const wrapperProps = compareMode
                ? {
                    onClick: () => toggleWheelSelection(wheel.id),
                    className: `block bg-card border rounded-lg p-6 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-primary ring-2 ring-primary shadow-lg'
                        : 'border-border hover:shadow-lg'
                    }`,
                  }
                : {
                    href: `/wheels/${wheel.id}`,
                    className: 'block bg-card border border-border rounded-lg p-6 hover:shadow-lg transition-shadow',
                  };

              return (
                <WrapperComponent key={wheel.id} {...wrapperProps as any}>
                {/* Mini Wheel Thumbnail Placeholder */}
                <div className="w-full h-32 bg-gradient-to-br from-primary/20 to-accent/20 rounded-lg mb-4 flex items-center justify-center">
                  <CircleDot className="w-12 h-12 text-primary" />
                </div>

                {/* Title */}
                <h3 className="text-lg font-semibold mb-2 line-clamp-2">
                  {wheel.title}
                </h3>

                {/* Date */}
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                  <Calendar className="w-4 h-4" />
                  <time>{new Date(wheel.created_at).toLocaleDateString()}</time>
                </div>

                {/* Stats */}
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <CircleDot className="w-4 h-4" />
                    <span>{wheel.categoryCount} categories</span>
                  </div>
                  <div className="flex items-center gap-2 text-primary font-medium">
                    <TrendingUp className="w-4 h-4" />
                    <span>{wheel.averageRating.toFixed(1)}/10</span>
                  </div>
                </div>

                {/* Selection Indicator */}
                {compareMode && (
                  <div className="mt-4 pt-4 border-t border-border">
                    <div
                      className={`text-center text-sm font-medium ${
                        isSelected ? 'text-primary' : 'text-muted-foreground'
                      }`}
                    >
                      {isSelected ? '✓ Selected for comparison' : 'Click to select'}
                    </div>
                  </div>
                )}
              </WrapperComponent>
            );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
