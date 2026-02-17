'use client';

import React, { useEffect, useState } from 'react';
import { GripVertical, Plus, Trash2, ChevronUp, ChevronDown, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MicrophoneButton } from '@/components/MicrophoneButton';

export interface Category {
  id: string;
  name: string;
  color?: string;
}

interface CategoryInputProps {
  categories: Category[];
  onChange: (categories: Category[]) => void;
  maxCategories?: number;
  minCategories?: number;
  maxLabelLength?: number;
  showColorPicker?: boolean;
  voiceInputEnabled?: boolean; // Show microphone button when true
  aiSuggestionsEnabled?: boolean; // Show AI suggestions button (US-064)
  parentCategory?: string; // For sub-category suggestions
  prefillValue?: string; // Prefill input from parent UI hints/chips
}

/**
 * CategoryInput - Reusable component for adding, removing, and reordering categories
 * Used in wheel creation and drill-down flows
 */
export function CategoryInput({
  categories,
  onChange,
  maxCategories = 12,
  minCategories = 3,
  maxLabelLength = 30,
  showColorPicker = false,
  voiceInputEnabled = false,
  aiSuggestionsEnabled = false,
  parentCategory,
  prefillValue,
}: CategoryInputProps) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  useEffect(() => {
    if (typeof prefillValue === 'string') {
      setNewCategoryName(prefillValue.slice(0, maxLabelLength));
    }
  }, [prefillValue, maxLabelLength]);

  const addCategory = () => {
    const trimmed = newCategoryName.trim();
    
    if (!trimmed) return;

    // Check for duplicate names (case-insensitive)
    const isDuplicate = categories.some(
      cat => cat.name.toLowerCase() === trimmed.toLowerCase()
    );

    if (isDuplicate) {
      setDuplicateWarning(true);
      setTimeout(() => setDuplicateWarning(false), 3000);
      return;
    }

    // Check max categories
    if (categories.length >= maxCategories) {
      return;
    }

    const newCategory: Category = {
      id: `cat-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: trimmed,
      color: `hsl(${Math.random() * 360}, 70%, 60%)`, // Random color
    };

    onChange([...categories, newCategory]);
    setNewCategoryName('');
    setDuplicateWarning(false);
  };

  const removeCategory = (id: string) => {
    onChange(categories.filter(cat => cat.id !== id));
  };

  const moveCategory = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    
    if (newIndex < 0 || newIndex >= categories.length) return;

    const newCategories = [...categories];
    [newCategories[index], newCategories[newIndex]] = [newCategories[newIndex], newCategories[index]];
    onChange(newCategories);
  };

  // Drag and drop handlers
  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    
    if (draggedIndex === null || draggedIndex === index) return;

    const newCategories = [...categories];
    const draggedItem = newCategories[draggedIndex];
    
    // Remove from old position
    newCategories.splice(draggedIndex, 1);
    // Insert at new position
    newCategories.splice(index, 0, draggedItem);
    
    onChange(newCategories);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCategory();
    }
  };

  // US-064: Fetch AI suggestions
  const fetchSuggestions = async () => {
    setLoadingSuggestions(true);
    try {
      const response = await fetch('/api/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: parentCategory ? 'sub-categories' : 'top-level',
          parentCategory,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch suggestions');
      }

      const data = await response.json();
      setSuggestions(data.suggestions || []);
    } catch (error) {
      console.error('Error fetching suggestions:', error);
      setSuggestions([]);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  // Add suggestion as category
  const addSuggestion = (suggestion: string) => {
    const isDuplicate = categories.some(
      cat => cat.name.toLowerCase() === suggestion.toLowerCase()
    );

    if (isDuplicate || categories.length >= maxCategories) {
      return;
    }

    const newCategory: Category = {
      id: `cat-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: suggestion,
      color: `hsl(${Math.random() * 360}, 70%, 60%)`,
    };

    onChange([...categories, newCategory]);
  };

  return (
    <div className="space-y-4">
      {/* Input section */}
      <div className="space-y-2">
        <Label htmlFor="category-input" className="text-foreground">
          Add Categories {categories.length > 0 && `(${categories.length}/${maxCategories})`}
        </Label>
        <div className="flex gap-2">
          <Input
            id="category-input"
            type="text"
            placeholder="e.g., Health, Career, Family..."
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value.slice(0, maxLabelLength))}
            onKeyPress={handleKeyPress}
            className="flex-1"
            maxLength={maxLabelLength}
            aria-label="Category name"
            aria-describedby={duplicateWarning ? "duplicate-warning" : undefined}
          />
          {voiceInputEnabled && (
            <MicrophoneButton
              onTranscript={(text) => {
                setNewCategoryName(text.slice(0, maxLabelLength));
              }}
              onError={(error) => {
                console.error('Voice input error:', error);
              }}
              disabled={categories.length >= maxCategories}
            />
          )}
          <Button
            onClick={addCategory}
            disabled={!newCategoryName.trim() || categories.length >= maxCategories}
            className="min-w-[44px] min-h-[44px]"
            aria-label="Add category"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        
        {/* Character counter */}
        {newCategoryName && (
          <p className="text-xs text-muted-foreground">
            {newCategoryName.length}/{maxLabelLength} characters
          </p>
        )}

        {/* AI Suggestions Button - US-064 */}
        {aiSuggestionsEnabled && suggestions.length === 0 && (
          <Button
            type="button"
            variant="outline"
            onClick={fetchSuggestions}
            disabled={loadingSuggestions}
            className="w-full sm:w-auto"
          >
            {loadingSuggestions ? (
              <>
                <span className="animate-spin mr-2">⏳</span>
                Loading suggestions...
              </>
            ) : (
              <>✨ Get AI Suggestions</>
            )}
          </Button>
        )}

        {/* Suggestion Chips - US-064 */}
        {suggestions.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">AI Suggestions:</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSuggestions([])}
                className="text-xs h-auto py-1"
              >
                Clear
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((suggestion) => {
                const isAdded = categories.some(
                  cat => cat.name.toLowerCase() === suggestion.toLowerCase()
                );
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => !isAdded && addSuggestion(suggestion)}
                    disabled={isAdded || categories.length >= maxCategories}
                    className={`
                      px-3 py-1.5 rounded-full text-sm font-medium transition-all
                      min-h-[44px] min-w-[44px]
                      ${isAdded
                        ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 cursor-not-allowed line-through'
                        : 'bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground cursor-pointer'
                      }
                      disabled:opacity-50 disabled:cursor-not-allowed
                    `}
                    aria-label={isAdded ? `${suggestion} (already added)` : `Add ${suggestion}`}
                  >
                    {suggestion}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Duplicate warning */}
        {duplicateWarning && (
          <div 
            id="duplicate-warning"
            className="flex items-center gap-2 p-2 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-md"
            role="alert"
            aria-live="assertive"
          >
            <AlertCircle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
            <span className="text-sm text-yellow-700 dark:text-yellow-300">
              A category with this name already exists
            </span>
          </div>
        )}

        {/* Max categories reached */}
        {categories.length >= maxCategories && (
          <div 
            className="flex items-center gap-2 p-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-md"
            role="status"
            aria-live="polite"
          >
            <AlertCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="text-sm text-blue-700 dark:text-blue-300">
              Maximum {maxCategories} categories reached
            </span>
          </div>
        )}

        {/* Min categories hint */}
        {categories.length < minCategories && categories.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Add at least {minCategories - categories.length} more {minCategories - categories.length === 1 ? 'category' : 'categories'}
          </p>
        )}
      </div>

      {/* Categories list */}
      {categories.length > 0 && (
        <div className="space-y-2">
          <Label className="text-foreground">Categories</Label>
          <div className="space-y-2" role="list" aria-label="Categories list">
            {categories.map((category, index) => (
              <div
                key={category.id}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragEnd={handleDragEnd}
                className={`flex items-center gap-2 p-3 bg-card border border-border rounded-lg transition-all ${
                  draggedIndex === index ? 'opacity-50 scale-95' : 'hover:shadow-sm'
                }`}
                role="listitem"
                aria-label={`Category: ${category.name}`}
              >
                {/* Drag handle */}
                <button
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-move touch-none"
                  aria-label={`Drag ${category.name}`}
                  tabIndex={-1}
                >
                  <GripVertical className="h-5 w-5 text-muted-foreground" />
                </button>

                {/* Color indicator (if enabled) */}
                {showColorPicker && category.color && (
                  <div
                    className="w-6 h-6 rounded-full border-2 border-border flex-shrink-0"
                    style={{ backgroundColor: category.color }}
                    aria-hidden="true"
                  />
                )}

                {/* Category name */}
                <span className="flex-1 text-foreground font-medium truncate">
                  {category.name}
                </span>

                {/* Keyboard navigation buttons */}
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => moveCategory(index, 'up')}
                    disabled={index === 0}
                    className="min-w-[44px] min-h-[44px] p-2"
                    aria-label={`Move ${category.name} up`}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => moveCategory(index, 'down')}
                    disabled={index === categories.length - 1}
                    className="min-w-[44px] min-h-[44px] p-2"
                    aria-label={`Move ${category.name} down`}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeCategory(category.id)}
                    className="min-w-[44px] min-h-[44px] p-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                    aria-label={`Delete ${category.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {categories.length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          <p className="text-sm">No categories yet. Add your first category above.</p>
          <p className="text-xs mt-1">You'll need at least {minCategories} categories to continue.</p>
        </div>
      )}
    </div>
  );
}
