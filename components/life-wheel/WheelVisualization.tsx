'use client';

import React, { useMemo, useEffect, useState } from 'react';

export interface WheelCategory {
  label: string;
  rating: number; // 1-10
  color: string;
}

interface WheelVisualizationProps {
  categories: WheelCategory[];
  width?: number;
  height?: number;
  animate?: boolean;
  onSliceClick?: (category: WheelCategory, index: number) => void;
  onSliceLongPress?: (category: WheelCategory, index: number) => void;
  selectedIndex?: number | null;
  showDetailCard?: boolean;
}

/**
 * WheelVisualization - Core rendering of Life Wheel as radial chart
 * Renders categories as equal slices filled proportionally to ratings (1-10)
 * Includes concentric reference rings, labels, and rating numbers
 * Features smoothness polygon connecting all rating points with fill animation
 */
export function WheelVisualization({
  categories,
  width = 600,
  height = 600,
  animate = true,
  onSliceClick,
  onSliceLongPress,
  selectedIndex = null,
  showDetailCard = true,
}: WheelVisualizationProps) {
  // Animation state
  const [mounted, setMounted] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [longPressTimer, setLongPressTimer] = useState<NodeJS.Timeout | null>(null);
  const [localSelectedIndex, setLocalSelectedIndex] = useState<number | null>(null);

  // Use controlled selectedIndex if provided, otherwise use local state
  const currentSelectedIndex = selectedIndex !== undefined ? selectedIndex : localSelectedIndex;

  useEffect(() => {
    // Check for prefers-reduced-motion
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    // Trigger mount animation
    setMounted(true);

    // Listen for changes to motion preference
    const handleChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };
    mediaQuery.addEventListener('change', handleChange);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
      // Clean up long press timer on unmount
      if (longPressTimer) {
        clearTimeout(longPressTimer);
      }
    };
  }, [longPressTimer]);

  const shouldAnimate = animate && !prefersReducedMotion;

  // Handle slice click
  const handleSliceClick = (index: number) => {
    if (currentSelectedIndex === index) {
      // Deselect if clicking the same slice
      setLocalSelectedIndex(null);
      if (onSliceClick) {
        onSliceClick(categories[index], -1); // -1 signals deselect
      }
    } else {
      setLocalSelectedIndex(index);
      if (onSliceClick) {
        onSliceClick(categories[index], index);
      }
    }
  };

  // Handle long press for drill-down
  const handlePointerDown = (index: number) => {
    const timer = setTimeout(() => {
      if (onSliceLongPress) {
        onSliceLongPress(categories[index], index);
      }
    }, 500); // 500ms for long press
    setLongPressTimer(timer);
  };

  const handlePointerUp = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  // Handle click outside to deselect
  const handleBackgroundClick = () => {
    setLocalSelectedIndex(null);
  };

  // Generate screen reader summary
  const screenReaderSummary = useMemo(() => {
    if (categories.length === 0) return '';

    const sorted = [...categories].sort((a, b) => b.rating - a.rating);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];

    return `Your wheel has ${categories.length} categories. Highest: ${highest.label} at ${highest.rating} out of 10. Lowest: ${lowest.label} at ${lowest.rating} out of 10.`;
  }, [categories]);
  // Calculate dimensions
  const centerX = width / 2;
  const centerY = height / 2;
  const maxRadius = Math.min(width, height) / 2 - 80; // Leave space for labels
  const innerRadius = 0; // Start from center

  // Calculate slice angle
  const sliceAngle = (2 * Math.PI) / categories.length;

  // Generate color palette with good contrast
  const colors = useMemo(() => {
    return categories.map((cat, index) => {
      if (cat.color) return cat.color;
      // Generate distinct colors around the color wheel
      const hue = (index * 360) / categories.length;
      return `hsl(${hue}, 70%, 60%)`;
    });
  }, [categories]);

  // Generate paths for each category slice
  const slicePaths = useMemo(() => {
    return categories.map((category, index) => {
      const startAngle = index * sliceAngle - Math.PI / 2; // Start from top
      const endAngle = startAngle + sliceAngle;
      
      // Calculate radius based on rating (1-10 scale)
      const ratingRadius = (category.rating / 10) * maxRadius;

      // Calculate arc path
      const x1 = centerX + innerRadius * Math.cos(startAngle);
      const y1 = centerY + innerRadius * Math.sin(startAngle);
      const x2 = centerX + ratingRadius * Math.cos(startAngle);
      const y2 = centerY + ratingRadius * Math.sin(startAngle);
      const x3 = centerX + ratingRadius * Math.cos(endAngle);
      const y3 = centerY + ratingRadius * Math.sin(endAngle);
      const x4 = centerX + innerRadius * Math.cos(endAngle);
      const y4 = centerY + innerRadius * Math.sin(endAngle);

      const largeArcFlag = sliceAngle > Math.PI ? 1 : 0;

      const pathData = [
        `M ${x1} ${y1}`, // Move to start point
        `L ${x2} ${y2}`, // Line to outer radius start
        `A ${ratingRadius} ${ratingRadius} 0 ${largeArcFlag} 1 ${x3} ${y3}`, // Arc
        `L ${x4} ${y4}`, // Line back to inner radius
        `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${x1} ${y1}`, // Arc back to start
        'Z', // Close path
      ].join(' ');

      // Calculate label position (outside the wheel)
      const labelAngle = startAngle + sliceAngle / 2;
      const labelRadius = maxRadius + 30;
      const labelX = centerX + labelRadius * Math.cos(labelAngle);
      const labelY = centerY + labelRadius * Math.sin(labelAngle);

      // Calculate text anchor based on angle
      let textAnchor: 'start' | 'middle' | 'end' = 'middle';
      if (labelAngle > -Math.PI / 2 && labelAngle < Math.PI / 2) {
        textAnchor = 'start';
      } else if (labelAngle > Math.PI / 2 || labelAngle < -Math.PI / 2) {
        textAnchor = 'end';
      }

      // Calculate rating number position (on the slice, 2/3 out)
      const ratingRadius2 = (category.rating / 10) * maxRadius * 0.67;
      const ratingX = centerX + ratingRadius2 * Math.cos(labelAngle);
      const ratingY = centerY + ratingRadius2 * Math.sin(labelAngle);

      return {
        pathData,
        color: colors[index],
        labelX,
        labelY,
        textAnchor,
        ratingX,
        ratingY,
        label: category.label,
        rating: category.rating,
      };
    });
  }, [categories, colors, sliceAngle, centerX, centerY, maxRadius, innerRadius]);

  // Generate concentric reference rings (1-10)
  const referenceRings = useMemo(() => {
    return Array.from({ length: 10 }, (_, i) => {
      const rating = i + 1;
      const radius = (rating / 10) * maxRadius;
      return {
        rating,
        radius,
        cx: centerX,
        cy: centerY,
      };
    });
  }, [maxRadius, centerX, centerY]);

  // Generate smoothness polygon path (connects all rating points)
  const smoothnessPolygonPath = useMemo(() => {
    if (categories.length === 0) return '';

    const points = categories.map((category, index) => {
      const angle = index * sliceAngle - Math.PI / 2; // Start from top
      const radius = (category.rating / 10) * maxRadius;
      const x = centerX + radius * Math.cos(angle);
      const y = centerY + radius * Math.sin(angle);
      return { x, y };
    });

    // Create closed polygon path
    const pathData = points
      .map((point, index) => {
        if (index === 0) {
          return `M ${point.x} ${point.y}`;
        }
        return `L ${point.x} ${point.y}`;
      })
      .join(' ') + ' Z'; // Close the path

    return pathData;
  }, [categories, sliceAngle, maxRadius, centerX, centerY]);

  return (
    <div className="relative">
      {/* Screen reader summary */}
      <div className="sr-only" aria-live="polite">
        {screenReaderSummary}
      </div>

      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="wheel-visualization"
        role="img"
        aria-label={`Life wheel with ${categories.length} categories`}
        style={{ maxWidth: '100%', height: 'auto' }}
      >
        {/* Background - clickable to deselect */}
        <rect 
          width={width} 
          height={height} 
          fill="transparent"
          onClick={handleBackgroundClick}
          style={{ cursor: 'pointer' }}
        />

        {/* Reference rings */}
        <g className="reference-rings" aria-hidden="true">
          {referenceRings.map((ring) => (
            <circle
              key={ring.rating}
              cx={ring.cx}
              cy={ring.cy}
              r={ring.radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={ring.rating === 5 ? 1.5 : 0.5}
              opacity={ring.rating === 5 ? 0.3 : 0.15}
              className="text-muted-foreground"
            />
          ))}
        </g>

        {/* Category slices - now interactive */}
        <g className="category-slices">
          {slicePaths.map((slice, index) => (
            <path
              key={index}
              d={slice.pathData}
              fill={slice.color}
              stroke="currentColor"
              strokeWidth={currentSelectedIndex === index ? 4 : 2}
              opacity={currentSelectedIndex === null ? 0.85 : currentSelectedIndex === index ? 1 : 0.5}
              className="text-background transition-all cursor-pointer hover:opacity-100"
              aria-label={`${slice.label}: ${slice.rating} out of 10. Click to view details, long press for drill-down.`}
              onClick={(e) => {
                e.stopPropagation();
                handleSliceClick(index);
              }}
              onPointerDown={() => handlePointerDown(index)}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSliceClick(index);
                }
              }}
              style={{
                outline: currentSelectedIndex === index ? '2px solid currentColor' : 'none',
                outlineOffset: '2px',
              }}
            />
          ))}
        </g>

      {/* Smoothness polygon - connecting line between all rating points */}
      {smoothnessPolygonPath && (
        <g className="smoothness-polygon">
          {/* Fill with animation */}
          <path
            d={smoothnessPolygonPath}
            fill="currentColor"
            fillOpacity={0.15}
            className="text-primary"
            style={{
              opacity: shouldAnimate ? (mounted ? 1 : 0) : 1,
              transition: shouldAnimate ? 'opacity 800ms ease-out' : 'none',
            }}
            aria-hidden="true"
          />
          {/* Stroke (visible line) */}
          <path
            d={smoothnessPolygonPath}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinejoin="round"
            className="text-primary"
            style={{
              opacity: shouldAnimate ? (mounted ? 1 : 0) : 1,
              transition: shouldAnimate ? 'opacity 800ms ease-out' : 'none',
            }}
            aria-hidden="true"
          />
        </g>
      )}

      {/* Rating numbers on slices */}
      <g className="rating-numbers">
        {slicePaths.map((slice, index) => (
          <text
            key={index}
            x={slice.ratingX}
            y={slice.ratingY}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-background font-bold text-lg"
            style={{
              fontSize: '16px',
              textShadow: '0 0 3px rgba(0,0,0,0.5)',
            }}
            aria-hidden="true"
          >
            {slice.rating}
          </text>
        ))}
      </g>

      {/* Category labels outside wheel */}
      <g className="category-labels">
        {slicePaths.map((slice, index) => (
          <text
            key={index}
            x={slice.labelX}
            y={slice.labelY}
            textAnchor={slice.textAnchor}
            dominantBaseline="middle"
            className="fill-foreground font-medium text-sm"
            style={{ fontSize: '14px' }}
          >
            {slice.label}
          </text>
        ))}
      </g>

      {/* Center point */}
      <circle
        cx={centerX}
        cy={centerY}
        r={4}
        fill="currentColor"
        className="text-muted-foreground"
        aria-hidden="true"
      />
    </svg>

    {/* Detail card for selected slice */}
    {showDetailCard && currentSelectedIndex !== null && currentSelectedIndex < categories.length && (
      <div 
        className="absolute top-4 right-4 bg-card border border-border rounded-lg shadow-lg p-4 max-w-xs z-10"
        role="region"
        aria-label="Category details"
        aria-live="polite"
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-semibold text-lg text-foreground">
                {categories[currentSelectedIndex].label}
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                Rating: {categories[currentSelectedIndex].rating} / 10
              </p>
            </div>
            <button
              onClick={handleBackgroundClick}
              className="text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Close detail card"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          {onSliceLongPress && (
            <button
              onClick={() => onSliceLongPress(categories[currentSelectedIndex], currentSelectedIndex)}
              className="w-full px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors text-sm font-medium"
            >
              Drill Down
            </button>
          )}
          <p className="text-xs text-muted-foreground italic">
            Tip: Long-press on the slice to drill down directly
          </p>
        </div>
      </div>
    )}
  </div>
  );
}
