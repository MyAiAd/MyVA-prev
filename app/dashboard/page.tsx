'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';
import { Plus, CircleDot, Calendar, TrendingUp, X, CheckCircle, Heart } from 'lucide-react';
import { getMyWheels, WheelSummary } from '@/app/actions/getMyWheels';
import { createClient } from '@/lib/database';

function DashboardContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [showConfirmationBanner, setShowConfirmationBanner] = useState(false);
  const [showMyvaReadyBanner, setShowMyvaReadyBanner] = useState(false);
  const [wheels, setWheels] = useState<WheelSummary[]>([]);
  const [showReassessmentBanner, setShowReassessmentBanner] = useState(false);
  const [showMyvaBanner, setShowMyvaBanner] = useState(false);
  const [daysSinceLastWheel, setDaysSinceLastWheel] = useState(0);
  const [actionStats, setActionStats] = useState<{
    total: number;
    completedOnTime: number;
    completedLate: number;
    abandoned: number;
    active: number;
    completionPercentage: number;
  } | null>(null);
  const [encouragements, setEncouragements] = useState<any[]>([]);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return {};
    return { Authorization: `Bearer ${session.access_token}` };
  };

  // Check for email confirmation success
  useEffect(() => {
    const confirmedParam = searchParams.get('confirmed');
    const myvaReadyParam = searchParams.get('myvaReady');
    if (confirmedParam === 'true') {
      setShowConfirmationBanner(true);
      const timer = setTimeout(() => {
        setShowConfirmationBanner(false);
      }, 8000);
      setTimeout(() => {
        window.history.replaceState({}, '', '/dashboard');
      }, 500);
      return () => clearTimeout(timer);
    }
    if (myvaReadyParam === 'true') {
      setShowMyvaReadyBanner(true);
      const timer = setTimeout(() => setShowMyvaReadyBanner(false), 8000);
      setTimeout(() => {
        window.history.replaceState({}, '', '/dashboard');
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!profile) return;
    const dismissed = sessionStorage.getItem("myva_onboarding_banner_dismissed") === "true";
    const myva = profile.settings?.myva;
    const hasProvider = Array.isArray(myva?.agents?.providers) && myva.agents.providers.length > 0;
    const onboarded = !!myva?.onboarded_at || !!myva?.quick_start;
    setShowMyvaBanner(!dismissed && (!onboarded || !hasProvider));
  }, [profile]);

  // Fetch wheels
  useEffect(() => {
    const fetchWheels = async () => {
      setLoading(true);
      try {
        const data = await getMyWheels();
        setWheels(data);

        // Check if re-assessment prompt needed
        if (data.length > 0 && profile?.settings) {
          const mostRecentWheel = data[0]; // Already sorted newest first
          const lastWheelDate = new Date(mostRecentWheel.created_at);
          const now = new Date();
          const daysSince = Math.floor((now.getTime() - lastWheelDate.getTime()) / (1000 * 60 * 60 * 24));
          setDaysSinceLastWheel(daysSince);

          // Get reassessment interval from user settings (default 90 days)
          const reassessmentInterval = profile.settings?.reassessmentInterval || 90;
          
          if (daysSince >= reassessmentInterval) {
            setShowReassessmentBanner(true);
          }
        }
      } catch (error) {
        console.error('Error fetching wheels:', error);
      } finally {
        setLoading(false);
      }
    };

    if (profile) {
      fetchWheels();
    }
  }, [profile]);

  // Fetch action plan stats
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const response = await fetch('/api/action-plans', { headers: authHeaders });
        if (!response.ok) return;
        
        const data = await response.json();
        const plans = data.actionPlans || [];
        
        const now = new Date();
        let completedOnTime = 0;
        let completedLate = 0;
        let abandoned = 0;
        let active = 0;
        
        plans.forEach((plan: any) => {
          if (plan.status === 'completed') {
            const completedDate = new Date(plan.completed_at);
            const deadline = new Date(plan.deadline);
            if (completedDate <= deadline) {
              completedOnTime++;
            } else {
              completedLate++;
            }
          } else if (plan.status === 'abandoned') {
            abandoned++;
          } else if (plan.status === 'pending' || plan.status === 'in_progress') {
            active++;
          }
        });
        
        const total = plans.length;
        const completed = completedOnTime + completedLate;
        const completionPercentage = total > 0 ? Math.round((completed / total) * 100) : 0;
        
        setActionStats({
          total,
          completedOnTime,
          completedLate,
          abandoned,
          active,
          completionPercentage
        });
      } catch (error) {
        console.error('Error fetching action plan stats:', error);
      }
    };
    
    if (profile) {
      fetchStats();
    }
  }, [profile]);

  // Fetch encouragements
  useEffect(() => {
    const fetchEncouragements = async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const response = await fetch('/api/encouragements', { headers: authHeaders });
        if (response.ok) {
          const data = await response.json();
          setEncouragements(data.encouragements || []);
        }
      } catch (error) {
        console.error('Error fetching encouragements:', error);
      }
    };

    if (profile) {
      fetchEncouragements();
    }
  }, [profile]);

  // Pull-to-refresh handler
  const handleRefresh = async () => {
    const data = await getMyWheels();
    setWheels(data);
  };

  const handleStartReassessment = () => {
    if (wheels.length > 0) {
      const mostRecentWheel = wheels[0];
      // Store previous categories in sessionStorage for pre-population
      sessionStorage.setItem('reassessmentSourceWheelId', mostRecentWheel.id);
      router.push('/wheels/new/reassess');
    }
  };

  const formatDate = (dateString: string): string => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
        {/* Email Confirmation Success Banner */}
        {showConfirmationBanner && (
          <div className="mb-4 animate-in slide-in-from-top duration-500">
            <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/30 dark:to-emerald-900/30 border-2 border-green-500 dark:border-green-600 rounded-xl p-4 shadow-lg flex items-start gap-3">
              <div className="flex-shrink-0">
                <div className="w-10 h-10 bg-green-500 dark:bg-green-600 rounded-full flex items-center justify-center">
                  <CheckCircle className="h-5 w-5 text-white" />
                </div>
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-green-900 dark:text-green-100">
                  🎉 Welcome to MyVA!
                </h3>
                <p className="text-sm text-green-800 dark:text-green-200">
                  Your email has been verified. You're ready to start!
                </p>
              </div>
              <button
                onClick={() => setShowConfirmationBanner(false)}
                className="text-green-600 dark:text-green-400 hover:text-green-700 dark:hover:text-green-300 flex-shrink-0"
                aria-label="Dismiss"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {/* Re-assessment Prompt Banner */}
        {showReassessmentBanner && (
          <div className="mb-4 animate-in slide-in-from-top duration-500">
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/30 dark:to-indigo-900/30 border-2 border-blue-500 dark:border-blue-600 rounded-xl p-4 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0">
                  <div className="w-10 h-10 bg-blue-500 dark:bg-blue-600 rounded-full flex items-center justify-center">
                    <Calendar className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="flex-1">
                  <h3 className="text-base font-bold text-blue-900 dark:text-blue-100">
                    Time for a Fresh Assessment?
                  </h3>
                  <p className="text-sm text-blue-800 dark:text-blue-200 mb-3">
                    It's been {daysSinceLastWheel} days since your last wheel. Ready for a fresh one?
                  </p>
                  <button
                    onClick={handleStartReassessment}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
                  >
                    Start Re-assessment
                  </button>
                </div>
                <button
                  onClick={() => setShowReassessmentBanner(false)}
                  className="flex-shrink-0 text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                  aria-label="Dismiss banner"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {showMyvaReadyBanner && (
          <div className="mb-4 animate-in slide-in-from-top duration-500">
            <div className="rounded-xl border-2 border-green-500 bg-green-50 p-4 shadow-lg dark:bg-green-900/30">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-green-900 dark:text-green-100">MyVA is ready!</h3>
                  <p className="text-sm text-green-800 dark:text-green-200">
                    You can customize settings later from the settings page.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMyvaReadyBanner(false)}
                  className="text-green-700 hover:text-green-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {showMyvaBanner && (
          <div className="mb-4 animate-in slide-in-from-top duration-500">
            <div className="rounded-xl border-2 border-amber-500 bg-amber-50 p-4 shadow-lg dark:bg-amber-950/30">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-amber-900 dark:text-amber-100">
                    Complete MyVA setup to enable autonomous agent features
                  </h3>
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    Finish onboarding to configure providers, channels, and tools.
                  </p>
                  <Button className="mt-3" onClick={() => router.push("/onboarding/myva")}>
                    Configure Now
                  </Button>
                </div>
                <button
                  type="button"
                  className="text-amber-700 hover:text-amber-900"
                  onClick={() => {
                    sessionStorage.setItem("myva_onboarding_banner_dismissed", "true");
                    setShowMyvaBanner(false);
                  }}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">
            My Wheels
          </h1>
          <p className="text-muted-foreground">
            Track your life balance and make better decisions
          </p>
        </div>

        {/* Encouragements */}
        {encouragements.length > 0 && (
          <Card className="mb-6 p-6 border-pink-200 dark:border-pink-800">
            <div className="flex items-center gap-2 mb-4">
              <Heart className="h-5 w-5 text-pink-500" />
              <h2 className="text-lg font-semibold text-foreground">
                Encouragements from Your Partners
              </h2>
            </div>
            <div className="space-y-3">
              {encouragements.slice(0, 3).map((enc: any) => (
                <div key={enc.id} className="p-4 bg-pink-50 dark:bg-pink-900/20 rounded-lg">
                  <p className="text-sm text-foreground mb-2">&ldquo;{enc.message}&rdquo;</p>
                  <p className="text-xs text-muted-foreground">
                    — {enc.accountability_partner?.partner?.display_name || enc.accountability_partner?.partner?.email}
                    {' • '}
                    {new Date(enc.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Action Plan Summary Stats */}
        {actionStats && actionStats.total > 0 && (
          <Card className="mb-6 p-6">
            <h2 className="text-lg font-semibold text-foreground mb-4">
              Action Plan Progress
            </h2>
            
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">Completion Rate</span>
                <span className="text-2xl font-bold text-primary">
                  {actionStats.completionPercentage}%
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-primary h-2 rounded-full transition-all duration-500"
                  style={{ width: `${actionStats.completionPercentage}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-foreground">
                  {actionStats.total}
                </div>
                <div className="text-xs text-muted-foreground">Total</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-green-600">
                  {actionStats.completedOnTime}
                </div>
                <div className="text-xs text-muted-foreground">On Time</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-yellow-600">
                  {actionStats.completedLate}
                </div>
                <div className="text-xs text-muted-foreground">Late</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-gray-600">
                  {actionStats.abandoned}
                </div>
                <div className="text-xs text-muted-foreground">Abandoned</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-blue-600">
                  {actionStats.active}
                </div>
                <div className="text-xs text-muted-foreground">Active</div>
              </div>
            </div>
          </Card>
        )}

        {/* Create New Wheel Button */}
        <div className="mb-6">
          <Button 
            onClick={() => router.push('/wheels/new')}
            className="w-full sm:w-auto gap-2"
          >
            <Plus className="h-4 w-4" />
            Create New Wheel
          </Button>
        </div>

        {/* Wheels List */}
        {loading ? (
          // Loading skeleton
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="p-6">
                <div className="animate-pulse space-y-3">
                  <div className="h-6 bg-muted rounded w-3/4"></div>
                  <div className="h-4 bg-muted rounded w-1/2"></div>
                  <div className="h-32 bg-muted rounded"></div>
                  <div className="flex gap-4">
                    <div className="h-4 bg-muted rounded w-1/3"></div>
                    <div className="h-4 bg-muted rounded w-1/3"></div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : wheels.length === 0 ? (
          // Empty state
          <Card className="p-12 text-center bg-muted/30">
            <CircleDot className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-xl font-semibold text-foreground mb-2">
              No wheels yet
            </h3>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Create your first Life Wheel to start tracking your life balance and making better decisions.
            </p>
            <Button onClick={() => router.push('/wheels/new')} size="lg" className="gap-2">
              <Plus className="h-5 w-5" />
              Create Your First Wheel
            </Button>
          </Card>
        ) : (
          // Wheels grid
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {wheels.map((wheel) => (
              <Link key={wheel.id} href={`/wheels/${wheel.id}`}>
                <Card className="p-6 hover:shadow-lg transition-shadow cursor-pointer group">
                  <div className="space-y-4">
                    {/* Title */}
                    <div>
                      <h3 className="font-semibold text-lg text-foreground group-hover:text-primary transition-colors line-clamp-2">
                        {wheel.title}
                      </h3>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                        <Calendar className="h-3 w-3" />
                        <span>{formatDate(wheel.created_at)}</span>
                      </div>
                    </div>

                    {/* Mini wheel thumbnail placeholder */}
                    <div className="aspect-square bg-gradient-to-br from-primary/10 to-primary/5 rounded-lg flex items-center justify-center">
                      <CircleDot className="h-12 w-12 text-primary/40" />
                    </div>

                    {/* Stats */}
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <CircleDot className="h-4 w-4" />
                        <span>{wheel.categoryCount} categories</span>
                      </div>
                      <div className="flex items-center gap-1 font-semibold text-foreground">
                        <TrendingUp className="h-4 w-4" />
                        <span>{wheel.averageRating.toFixed(1)}/10</span>
                      </div>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}

