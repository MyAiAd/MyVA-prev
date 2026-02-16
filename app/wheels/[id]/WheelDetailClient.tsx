'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WheelVisualization, WheelCategory } from '@/components/life-wheel/WheelVisualization';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Calendar, Edit, Trash2, TrendingUp, Loader2, X, LineChart, Download, Share2 } from 'lucide-react';
import type { WheelDetail } from '@/app/actions/getWheelDetail';
import { updateWheelTitle, deleteWheel } from '@/app/actions/wheelActions';
import CategoryTrend from '@/components/life-wheel/CategoryTrend';

interface WheelDetailClientProps {
  wheel: WheelDetail;
}

export default function WheelDetailClient({ wheel }: WheelDetailClientProps) {
  const router = useRouter();
  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState<number | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState(wheel.title);
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [trendCategoryName, setTrendCategoryName] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleSliceClick = (category: WheelCategory, index: number) => {
    if (index === -1) {
      setSelectedCategoryIndex(null);
    } else {
      setSelectedCategoryIndex(index);
    }
  };

  const handleDrillDown = (category: WheelCategory, index: number) => {
    const categoryId = wheel.categories[index].id;
    router.push(`/wheels/${wheel.id}/drilldown/${categoryId}`);
  };

  const handleRenameClick = () => {
    setIsRenaming(true);
    setNewTitle(wheel.title);
  };

  const handleSaveTitle = async () => {
    if (newTitle.trim() === wheel.title) {
      setIsRenaming(false);
      return;
    }

    setIsSavingTitle(true);
    const result = await updateWheelTitle({ wheelId: wheel.id, title: newTitle });
    setIsSavingTitle(false);

    if (result.success) {
      setIsRenaming(false);
      router.refresh(); // Refresh to get updated data
    } else {
      alert(result.error || 'Failed to update title');
    }
  };

  const handleCancelRename = () => {
    setIsRenaming(false);
    setNewTitle(wheel.title);
  };

  const handleDeleteClick = () => {
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    const result = await deleteWheel({ wheelId: wheel.id });
    
    if (result.success) {
      router.push('/dashboard');
    } else {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
      alert(result.error || 'Failed to delete wheel');
    }
  };

  const handleTrendClick = (categoryName: string) => {
    setTrendCategoryName(categoryName);
  };

  const handleExportPNG = async () => {
    setIsExporting(true);
    setExportError(null);

    try {
      // Create a temporary canvas to render the wheel
      const svg = document.querySelector('#wheel-visualization-export svg');
      if (!svg) {
        throw new Error('Wheel visualization not found');
      }

      // Clone the SVG to avoid modifying the original
      const svgClone = svg.cloneNode(true) as SVGElement;
      
      // Create a canvas
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas context not available');
      }

      // Set canvas size
      canvas.width = 800;
      canvas.height = 900;

      // Fill white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Render title
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 32px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(wheel.title, canvas.width / 2, 60);

      // Render date
      ctx.fillStyle = '#6b7280';
      ctx.font = '16px system-ui';
      ctx.fillText(
        new Date(wheel.created_at).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        canvas.width / 2,
        90
      );

      // Convert SVG to image and draw on canvas
      const svgData = new XMLSerializer().serializeToString(svgClone);
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });

      // Draw SVG image on canvas
      ctx.drawImage(img, 50, 120, 700, 700);

      // Clean up
      URL.revokeObjectURL(url);

      // Convert canvas to blob
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png');
      });

      if (!blob) {
        throw new Error('Failed to generate PNG');
      }

      // Try Web Share API first
      if (navigator.share && navigator.canShare) {
        const file = new File([blob], `${wheel.title.replace(/[^a-z0-9]/gi, '_')}.png`, {
          type: 'image/png',
        });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: wheel.title,
            text: `My Life Wheel: ${wheel.title}`,
          });
          setIsExporting(false);
          return;
        }
      }

      // Fallback: download
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${wheel.title.replace(/[^a-z0-9]/gi, '_')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      setIsExporting(false);
    } catch (error) {
      console.error('Export error:', error);
      setExportError(error instanceof Error ? error.message : 'Failed to export wheel');
      setIsExporting(false);
    }
  };

  const formatDate = (dateString: string): string => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Prepare wheel data for visualization
  const wheelCategories: WheelCategory[] = wheel.categories.map((cat) => ({
    label: cat.name,
    rating: cat.currentRating,
    color: cat.color,
  }));

  // Calculate average rating
  const averageRating =
    wheel.categories.reduce((sum, cat) => sum + cat.currentRating, 0) / wheel.categories.length;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <Button
            variant="ghost"
            onClick={() => router.push('/dashboard')}
            className="mb-4 gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to My Wheels
          </Button>

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex-1">
              {isRenaming ? (
                <div className="space-y-2">
                  <Input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveTitle();
                      if (e.key === 'Escape') handleCancelRename();
                    }}
                    maxLength={100}
                    autoFocus
                    className="text-2xl font-bold"
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveTitle}
                      disabled={isSavingTitle || !newTitle.trim()}
                    >
                      {isSavingTitle ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleCancelRename}
                      disabled={isSavingTitle}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <h1 className="text-3xl font-bold text-foreground mb-2">
                    {wheel.title}
                  </h1>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      <span>{formatDate(wheel.created_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4" />
                      <span>Average: {averageRating.toFixed(1)}/10</span>
                    </div>
                  </div>
                  {wheel.description && (
                    <p className="text-muted-foreground mt-2">{wheel.description}</p>
                  )}
                </>
              )}
            </div>

            {!isRenaming && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={handleExportPNG}
                  disabled={isExporting}
                  className="gap-2"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Exporting...
                    </>
                  ) : typeof navigator !== 'undefined' && 'share' in navigator ? (
                    <>
                      <Share2 className="h-4 w-4" />
                      Share
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      Export
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRenameClick}
                  className="gap-2"
                >
                  <Edit className="h-4 w-4" />
                  Rename
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDeleteClick}
                  className="gap-2 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Wheel visualization */}
        {exportError && (
          <div className="mb-4 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
            {exportError}
          </div>
        )}
        <div className="flex justify-center">
          <div id="wheel-visualization-export" className="w-full max-w-3xl">
            <WheelVisualization
              categories={wheelCategories}
              width={700}
              height={700}
              animate={true}
              selectedIndex={selectedCategoryIndex}
              onSliceClick={handleSliceClick}
              onSliceLongPress={handleDrillDown}
              showDetailCard={true}
            />
          </div>
        </div>

        {/* Categories list with drill-down indicators */}
        <div className="mt-8">
          <h2 className="text-xl font-semibold text-foreground mb-4">
            Categories
          </h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {wheel.categories.map((category, index) => (
              <div
                key={category.id}
                className="p-4 bg-card border border-border rounded-lg hover:shadow-md transition-shadow"
              >
                  <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    <div
                      className="w-4 h-4 rounded-full flex-shrink-0"
                      style={{ backgroundColor: category.color }}
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-foreground truncate">
                        {category.name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {category.currentRating}/10
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setTrendCategoryName(category.name)}
                      className="p-2 hover:bg-muted rounded-md transition-colors"
                      aria-label={`View trend for ${category.name}`}
                      title="View Trend"
                    >
                      <LineChart className="w-4 h-4 text-primary" />
                    </button>
                    {category.hasChildren && (
                      <div className="flex-shrink-0 px-2 py-1 bg-primary/10 text-primary text-xs font-medium rounded">
                        Drill-down
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Delete confirmation dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg shadow-lg max-w-md w-full p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-foreground">Delete Wheel?</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  This action cannot be undone. This will permanently delete the wheel and all associated data.
                </p>
              </div>
              {!isDeleting && (
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Close dialog"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="gap-2"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Delete Wheel
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Category Trend Modal */}
      {trendCategoryName && (
        <CategoryTrend
          categoryName={trendCategoryName}
          onClose={() => setTrendCategoryName(null)}
        />
      )}
    </div>
  );
}
