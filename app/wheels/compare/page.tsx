import { Suspense } from 'react';
import CompareContent from './CompareContent';

/**
 * Wheel Comparison Page
 * Server component wrapper provides Suspense boundary for useSearchParams
 */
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
