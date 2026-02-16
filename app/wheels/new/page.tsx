import { Suspense } from 'react';
import NewWheelStep1Content from './NewWheelStep1Content';

/**
 * Wheel Creation - Step 1: Add Categories
 * Server component wrapper provides Suspense boundary for useSearchParams
 */
export default function NewWheelStep1Page() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    }>
      <NewWheelStep1Content />
    </Suspense>
  );
}
