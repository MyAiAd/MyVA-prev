'use client';

import React, { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';

interface RatingSliderProps {
  categoryLabel: string;
  initialValue?: number;
  onRate: (rating: number) => void;
  showNumberInput?: boolean;
}

/**
 * RatingSlider - Rate a category from 1-10 with slider and optional number input
 * Static prompt: "How happy are you with [category]? Not how good you are at it — how happy you are with where it's at."
 */
export function RatingSlider({
  categoryLabel,
  initialValue = 5,
  onRate,
  showNumberInput = true,
}: RatingSliderProps) {
  const [rating, setRating] = useState(initialValue);

  const handleSliderChange = (values: number[]) => {
    const newRating = values[0];
    setRating(newRating);
    onRate(newRating);
  };

  const handleNumberInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value, 10);
    if (!isNaN(value) && value >= 1 && value <= 10) {
      setRating(value);
      onRate(value);
    }
  };

  return (
    <div className="space-y-4">
      {/* Static prompt - NEVER AI-generated */}
      <div className="space-y-2">
        <Label className="text-foreground font-medium">
          How happy are you with{' '}
          <span className="text-primary">{categoryLabel}</span>?
        </Label>
        <p className="text-sm text-muted-foreground italic">
          Not how good you are at it — how happy you are with where it's at.
        </p>
      </div>

      {/* Current value display */}
      <div className="flex items-center justify-center">
        <div className="flex items-baseline gap-2">
          <span className="text-5xl font-bold text-primary tabular-nums">
            {rating}
          </span>
          <span className="text-lg text-muted-foreground">/ 10</span>
        </div>
      </div>

      {/* Slider */}
      <div className="space-y-2">
        <Slider
          value={[rating]}
          onValueChange={handleSliderChange}
          min={1}
          max={10}
          step={1}
          className="w-full"
          aria-label={`Rate ${categoryLabel}`}
          aria-valuenow={rating}
          aria-valuemin={1}
          aria-valuemax={10}
          aria-valuetext={`${rating} out of 10`}
        />
        
        {/* Slider labels */}
        <div className="flex justify-between text-xs text-muted-foreground px-1">
          <span>1 (Low)</span>
          <span>5 (Medium)</span>
          <span>10 (High)</span>
        </div>
      </div>

      {/* Optional number input alternative */}
      {showNumberInput && (
        <div className="space-y-2">
          <Label htmlFor={`rating-input-${categoryLabel}`} className="text-sm text-muted-foreground">
            Or enter a number directly:
          </Label>
          <Input
            id={`rating-input-${categoryLabel}`}
            type="number"
            min={1}
            max={10}
            step={1}
            value={rating}
            onChange={handleNumberInputChange}
            className="w-32"
            aria-label={`Enter rating for ${categoryLabel} (1-10)`}
          />
        </div>
      )}

      {/* Rating scale guide */}
      <div className="p-3 bg-muted/50 rounded-lg border border-border">
        <p className="text-xs text-muted-foreground leading-relaxed">
          <strong>Rating guide:</strong> 1-3 = Struggling, 4-6 = Getting by, 7-9 = Doing well, 10 = Thriving
        </p>
      </div>
    </div>
  );
}
