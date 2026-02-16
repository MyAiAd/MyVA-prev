'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WheelVisualization, WheelCategory } from '@/components/life-wheel/WheelVisualization';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Calendar, TrendingUp, Target, Heart, Loader2, Check, AlertCircle } from 'lucide-react';

interface PartnerData {
  owner: {
    id: string;
    display_name: string | null;
    email: string;
  };
  wheel: {
    id: string;
    title: string;
    description: string | null;
    created_at: string;
    categories: {
      id: string;
      name: string;
      color: string;
      rating: number;
    }[];
  } | null;
  actionPlans: {
    id: string;
    goal: string;
    current_rating: number;
    target_rating: number;
    deadline: string;
    status: string;
    categories: {
      id: string;
      name: string;
    } | null;
  }[];
  stats: {
    total: number;
    completed: number;
    completedLate: number;
    active: number;
  };
  partnershipId: string;
}

interface PartnerViewClientProps {
  data: PartnerData;
}

export default function PartnerViewClient({ data }: PartnerViewClientProps) {
  const router = useRouter();
  const [encouragement, setEncouragement] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const { owner, wheel, actionPlans, stats } = data;

  const handleSendEncouragement = async () => {
    if (!encouragement.trim()) return;

    setIsSending(true);
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const response = await fetch('/api/encouragements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerUserId: owner.id,
          message: encouragement,
        }),
      });

      const result = await response.json();

      if (response.ok) {
        setSuccessMessage(result.message || 'Encouragement sent!');
        setEncouragement('');
      } else {
        setErrorMessage(result.error || 'Failed to send encouragement');
      }
    } catch (error) {
      setErrorMessage('Failed to send encouragement');
    } finally {
      setIsSending(false);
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

  const wheelCategories: WheelCategory[] = wheel
    ? wheel.categories.map((cat) => ({
        label: cat.name,
        rating: cat.rating,
        color: cat.color,
      }))
    : [];

  const averageRating = wheel
    ? wheel.categories.reduce((sum, cat) => sum + cat.rating, 0) / wheel.categories.length
    : 0;

  const completionPercentage = stats.total > 0 ? Math.round(((stats.completed + stats.completedLate) / stats.total) * 100) : 0;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <Button variant="ghost" onClick={() => router.back()} className="mb-4 gap-2">
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>

          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-foreground mb-2">
                {owner.display_name || owner.email}'s Progress
              </h1>
              <p className="text-muted-foreground">
                Supporting your accountability partner's journey
              </p>
            </div>
          </div>
        </div>

        {/* Stats Summary */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-primary">{completionPercentage}%</div>
                <div className="text-sm text-muted-foreground mt-1">Completion Rate</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-green-600">{stats.completed}</div>
                <div className="text-sm text-muted-foreground mt-1">Completed</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-600">{stats.active}</div>
                <div className="text-sm text-muted-foreground mt-1">Active Plans</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-foreground">{stats.total}</div>
                <div className="text-sm text-muted-foreground mt-1">Total Plans</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Most Recent Wheel */}
        {wheel && (
          <Card className="mb-8">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>{wheel.title}</CardTitle>
                  <CardDescription>
                    <div className="flex items-center gap-4 mt-2">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        <span>{formatDate(wheel.created_at)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4" />
                        <span>Average: {averageRating.toFixed(1)}/10</span>
                      </div>
                    </div>
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex justify-center">
                <div className="w-full max-w-2xl">
                  <WheelVisualization
                    categories={wheelCategories}
                    width={600}
                    height={600}
                    animate={true}
                    showDetailCard={false}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {!wheel && (
          <Card className="mb-8">
            <CardContent className="pt-8 pb-8 text-center">
              <p className="text-muted-foreground">No wheels created yet.</p>
            </CardContent>
          </Card>
        )}

        {/* Active Action Plans */}
        {actionPlans.length > 0 && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-5 w-5" />
                Active Action Plans
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {actionPlans.map((plan) => (
                  <div key={plan.id} className="p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h4 className="font-medium text-foreground mb-1">{plan.goal}</h4>
                        {plan.categories && (
                          <p className="text-sm text-muted-foreground mb-2">
                            Category: {plan.categories.name}
                          </p>
                        )}
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>
                            Progress: {plan.current_rating} → {plan.target_rating}
                          </span>
                          <span>Deadline: {formatDate(plan.deadline)}</span>
                        </div>
                      </div>
                      <div
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          new Date(plan.deadline) < new Date()
                            ? 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400'
                        }`}
                      >
                        {new Date(plan.deadline) < new Date() ? 'Overdue' : plan.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Send Encouragement */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="h-5 w-5 text-pink-500" />
              Send Encouragement
            </CardTitle>
            <CardDescription>
              Leave a message of support and encouragement (max 500 characters)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="encouragement">Your Message</Label>
                <Textarea
                  id="encouragement"
                  placeholder="You're doing great! Keep up the good work..."
                  value={encouragement}
                  onChange={(e) => setEncouragement(e.target.value)}
                  maxLength={500}
                  rows={4}
                  className="resize-none"
                />
                <div className="text-sm text-muted-foreground text-right">
                  {encouragement.length} / 500
                </div>
              </div>

              <Button onClick={handleSendEncouragement} disabled={!encouragement.trim() || isSending} className="gap-2">
                {isSending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Heart className="h-4 w-4" />
                    Send Encouragement
                  </>
                )}
              </Button>

              {/* Status messages */}
              {successMessage && (
                <div
                  className="flex items-center space-x-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md"
                  role="status"
                  aria-live="polite"
                >
                  <Check className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0" />
                  <span className="text-sm text-green-700 dark:text-green-300">{successMessage}</span>
                </div>
              )}

              {errorMessage && (
                <div
                  className="flex items-center space-x-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md"
                  role="alert"
                  aria-live="assertive"
                >
                  <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 flex-shrink-0" />
                  <span className="text-sm text-red-700 dark:text-red-300">{errorMessage}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
