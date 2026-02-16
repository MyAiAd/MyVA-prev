/**
 * Analytics Integration (US-073)
 * Self-hosted Umami or Plausible analytics
 * Privacy-respecting, no cookies, GDPR-compliant
 */

'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

interface AnalyticsEvent {
  name: string;
  data?: Record<string, string | number>;
}

const ANALYTICS_URL = process.env.NEXT_PUBLIC_ANALYTICS_URL;
const SITE_ID = process.env.NEXT_PUBLIC_ANALYTICS_SITE_ID;

// Track page view
export function trackPageView(url: string) {
  if (!ANALYTICS_URL || !SITE_ID) return;

  try {
    // Umami tracking
    if (typeof window !== 'undefined' && (window as any).umami) {
      (window as any).umami.track((props: any) => ({
        ...props,
        url,
        website: SITE_ID,
      }));
    }

    // Plausible tracking
    if (typeof window !== 'undefined' && (window as any).plausible) {
      (window as any).plausible('pageview', { u: url });
    }
  } catch (error) {
    console.error('Analytics error:', error);
  }
}

// Track custom event
export function trackEvent(event: AnalyticsEvent) {
  if (!ANALYTICS_URL || !SITE_ID) return;

  try {
    // Umami event tracking
    if (typeof window !== 'undefined' && (window as any).umami) {
      (window as any).umami.track(event.name, event.data);
    }

    // Plausible event tracking
    if (typeof window !== 'undefined' && (window as any).plausible) {
      (window as any).plausible(event.name, { props: event.data });
    }
  } catch (error) {
    console.error('Analytics error:', error);
  }
}

// MyVA Platform Events (as specified in PRD)
export const AnalyticsEvents = {
  // Life Wheel events
  WHEEL_CREATED: 'wheel_created',
  DRILLDOWN_STARTED: 'drilldown_started',
  
  // Action Plan events
  ACTION_PLAN_CREATED: 'action_plan_created',
  ACTION_PLAN_COMPLETED: 'action_plan_completed',
  
  // PWA events
  PWA_INSTALLED: 'pwa_installed',
  
  // Project events
  PROJECT_CREATED: 'project_created',
  BUILD_JOB_QUEUED: 'build_job_queued',
} as const;

// Analytics Provider Component
export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!ANALYTICS_URL || !SITE_ID) {
      console.log('Analytics not configured (NEXT_PUBLIC_ANALYTICS_URL or NEXT_PUBLIC_ANALYTICS_SITE_ID missing)');
      return;
    }

    // Track page view on route change
    const url = pathname + (searchParams.toString() ? `?${searchParams.toString()}` : '');
    trackPageView(url);
  }, [pathname, searchParams]);

  return <>{children}</>;
}

// Load analytics script
export function AnalyticsScript() {
  if (!ANALYTICS_URL || !SITE_ID) return null;

  // Detect analytics platform from URL
  const isUmami = ANALYTICS_URL.includes('umami');
  const isPlausible = ANALYTICS_URL.includes('plausible');

  if (isUmami) {
    return (
      <script
        async
        defer
        data-website-id={SITE_ID}
        src={`${ANALYTICS_URL}/script.js`}
      />
    );
  }

  if (isPlausible) {
    return (
      <script
        async
        defer
        data-domain={SITE_ID}
        src={`${ANALYTICS_URL}/js/script.js`}
      />
    );
  }

  return null;
}
