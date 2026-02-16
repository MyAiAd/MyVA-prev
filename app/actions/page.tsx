'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Calendar, 
  TrendingUp, 
  AlertCircle, 
  CheckCircle,
  Clock,
  CircleDot,
  PlayCircle,
  X,
  Save,
  PartyPopper
} from 'lucide-react';
import { RatingSlider } from '@/components/life-wheel/RatingSlider';
import { Confetti } from '@/components/Confetti';

interface ActionPlan {
  id: string;
  goal: string;
  what_it_takes?: string;
  current_rating: number;
  target_rating: number;
  deadline: string;
  status: 'pending' | 'in_progress' | 'completed' | 'overdue' | 'abandoned';
  completed_at?: string;
  new_rating_after_completion?: number;
  categories: {
    id: string;
    name: string;
    wheel_id: string;
  };
  wheels: {
    id: string;
    title: string;
  };
}

interface StatusUpdate {
  planId: string;
  action: 'start' | 'complete' | 'reschedule' | 'abandon';
  newDeadline?: string;
}

export default function ActionsPage() {
  const router = useRouter();
  const [actionPlans, setActionPlans] = useState<ActionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingPlan, setUpdatingPlan] = useState<string | null>(null);
  const [showReschedule, setShowReschedule] = useState<string | null>(null);
  const [newDeadline, setNewDeadline] = useState('');
  const [showAbandonConfirm, setShowAbandonConfirm] = useState<string | null>(null);
  const [showCompleteModal, setShowCompleteModal] = useState<string | null>(null);
  const [newRating, setNewRating] = useState<number>(5);
  const [showConfetti, setShowConfetti] = useState(false);
  const [showParentReratePrompt, setShowParentReratePrompt] = useState<{
    subName: string;
    parentName: string;
    parentWheelId: string;
    parentCategoryId: string;
    oldParentRating: number;
  } | null>(null);

  useEffect(() => {
    fetchActionPlans();
  }, []);

  const fetchActionPlans = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch('/api/action-plans');
      if (!response.ok) {
        throw new Error('Failed to fetch action plans');
      }

      const data = await response.json();
      
      // Update overdue status for plans past deadline
      const now = new Date();
      const plansWithStatus = (data.actionPlans || []).map((plan: ActionPlan) => {
        const deadlineDate = new Date(plan.deadline);
        if (
          plan.status === 'pending' || 
          plan.status === 'in_progress'
        ) {
          if (deadlineDate < now) {
            return { ...plan, status: 'overdue' as const };
          }
        }
        return plan;
      });

      // Sort: overdue first, then by deadline
      plansWithStatus.sort((a: ActionPlan, b: ActionPlan) => {
        if (a.status === 'overdue' && b.status !== 'overdue') return -1;
        if (b.status === 'overdue' && a.status !== 'overdue') return 1;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      });

      setActionPlans(plansWithStatus);
    } catch (err) {
      console.error('Error fetching action plans:', err);
      setError('Failed to load action plans');
    } finally {
      setLoading(false);
    }
  };

  const updatePlanStatus = async (planId: string, updates: { status?: string; deadline?: string }) => {
    try {
      setUpdatingPlan(planId);
      
      const response = await fetch('/api/action-plans', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: planId, ...updates })
      });

      if (!response.ok) {
        throw new Error('Failed to update action plan');
      }

      // Refresh list
      await fetchActionPlans();
      
      // Close modals
      setShowReschedule(null);
      setShowAbandonConfirm(null);
      setNewDeadline('');
    } catch (err) {
      console.error('Error updating action plan:', err);
      setError('Failed to update action plan');
    } finally {
      setUpdatingPlan(null);
    }
  };

  const handleStart = (planId: string) => {
    updatePlanStatus(planId, { status: 'in_progress' });
  };

  const handleReschedule = (planId: string) => {
    // Set default to tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setNewDeadline(tomorrow.toISOString().split('T')[0]);
    setShowReschedule(planId);
  };

  const handleSaveReschedule = () => {
    if (showReschedule && newDeadline) {
      updatePlanStatus(showReschedule, { 
        deadline: newDeadline,
        status: 'in_progress' // Reset to in_progress when rescheduling
      });
    }
  };

  const handleAbandon = (planId: string) => {
    setShowAbandonConfirm(planId);
  };

  const handleConfirmAbandon = () => {
    if (showAbandonConfirm) {
      updatePlanStatus(showAbandonConfirm, { status: 'abandoned' });
    }
  };

  const handleCompleteClick = (planId: string) => {
    const plan = actionPlans.find(p => p.id === planId);
    if (plan) {
      setNewRating(plan.target_rating); // Start at target rating
    }
    setShowCompleteModal(planId);
  };

  const handleSaveCompletion = async () => {
    if (!showCompleteModal) return;

    const plan = actionPlans.find(p => p.id === showCompleteModal);
    if (!plan) return;

    const oldRating = plan.current_rating;
    const ratingChanged = newRating !== oldRating;

    try {
      setUpdatingPlan(showCompleteModal);

      const response = await fetch('/api/action-plans', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: showCompleteModal,
          status: 'completed',
          new_rating_after_completion: newRating
        })
      });

      if (!response.ok) {
        throw new Error('Failed to complete action plan');
      }

      setShowCompleteModal(null);

      // Check if target met or exceeded
      if (newRating >= plan.target_rating) {
        setShowConfetti(true);
        setTimeout(() => setShowConfetti(false), 3000);
      }

      // Refresh list
      await fetchActionPlans();

      // Check if this is a sub-category (drilled down from a parent)
      // If rating changed, prompt to re-rate parent
      if (ratingChanged) {
        // Fetch wheel to check if it has a parent
        const wheelResponse = await fetch(`/api/wheels/${plan.categories.wheel_id}`);
        if (wheelResponse.ok) {
          const wheelData = await wheelResponse.json();
          const wheel = wheelData.wheel;
          
          // Check if this wheel has a parent (prescriptive wheel from drill-down)
          if (wheel.parent_wheel_id && wheel.parent_category_id) {
            // Fetch parent wheel details
            const parentWheelResponse = await fetch(`/api/wheels/${wheel.parent_wheel_id}`);
            if (parentWheelResponse.ok) {
              const parentWheelData = await parentWheelResponse.json();
              const parentWheel = parentWheelData.wheel;
              
              // Find the parent category
              const parentCategory = parentWheel.categories.find(
                (c: any) => c.id === wheel.parent_category_id
              );
              
              if (parentCategory) {
                // Get parent's current rating
                const parentRating = parentCategory.ratings.length > 0
                  ? parentCategory.ratings.sort((a: any, b: any) =>
                      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                    )[0].rating
                  : 5;
                
                // Show parent re-rate prompt
                setShowParentReratePrompt({
                  subName: plan.categories.name,
                  parentName: parentCategory.name,
                  parentWheelId: wheel.parent_wheel_id,
                  parentCategoryId: wheel.parent_category_id,
                  oldParentRating: parentRating,
                });
              }
            }
          }
        }
      }
      
    } catch (err) {
      console.error('Error completing action plan:', err);
      setError('Failed to complete action plan');
    } finally {
      setUpdatingPlan(null);
    }
  };

  const handleParentRerate = async (newParentRating: number) => {
    if (!showParentReratePrompt) return;

    try {
      // Create a new rating for the parent category
      const response = await fetch('/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id: showParentReratePrompt.parentCategoryId,
          rating: newParentRating,
        })
      });

      if (!response.ok) {
        throw new Error('Failed to save parent rating');
      }

      setShowParentReratePrompt(null);
      router.push('/dashboard');
    } catch (err) {
      console.error('Error saving parent rating:', err);
      setError('Failed to save parent rating');
    }
  };

  const handleSkipParentRerate = () => {
    setShowParentReratePrompt(null);
    router.push('/dashboard');
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      pending: {
        label: 'Pending',
        className: 'bg-gray-100 text-gray-800 border-gray-300',
        icon: CircleDot
      },
      in_progress: {
        label: 'In Progress',
        className: 'bg-blue-100 text-blue-800 border-blue-300',
        icon: PlayCircle
      },
      completed: {
        label: 'Completed',
        className: 'bg-green-100 text-green-800 border-green-300',
        icon: CheckCircle
      },
      overdue: {
        label: 'Overdue',
        className: 'bg-red-100 text-red-800 border-red-300',
        icon: AlertCircle
      },
      abandoned: {
        label: 'Abandoned',
        className: 'bg-gray-100 text-gray-600 border-gray-300',
        icon: CircleDot
      }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;
    const Icon = config.icon;

    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${config.className}`}
      >
        <Icon className="w-3.5 h-3.5" />
        {config.label}
      </span>
    );
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto p-4 md:p-8">
        <div className="mb-8">
          <div className="h-8 w-48 bg-gray-200 rounded animate-pulse mb-2" />
          <div className="h-4 w-96 bg-gray-200 rounded animate-pulse" />
        </div>
        
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="border rounded-lg p-6 animate-pulse">
              <div className="h-6 w-3/4 bg-gray-200 rounded mb-4" />
              <div className="h-4 w-1/2 bg-gray-200 rounded mb-2" />
              <div className="h-4 w-1/3 bg-gray-200 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Action Plans
        </h1>
        <p className="text-gray-600">
          Track your commitments and +1 improvements
        </p>
      </div>

      {error && (
        <div
          className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-800"
          role="alert"
        >
          {error}
        </div>
      )}

      {actionPlans.length === 0 ? (
        <div className="text-center py-16">
          <CircleDot className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-700 mb-2">
            No action plans yet
          </h2>
          <p className="text-gray-600 mb-6">
            Create a Life Wheel and drill down into a category to start making +1 improvements.
          </p>
          <button
            onClick={() => router.push('/wheels/new')}
            className="px-6 py-3 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors"
          >
            Create Your First Wheel
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {actionPlans.map((plan) => (
            <div
              key={plan.id}
              className="border rounded-lg p-6 hover:shadow-md transition-shadow bg-white"
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    {getStatusBadge(plan.status)}
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2 break-words">
                    {plan.goal}
                  </h3>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Calendar className="w-4 h-4" />
                  <span>
                    <span className="font-medium">Deadline:</span>{' '}
                    {formatDate(plan.deadline)}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <CircleDot className="w-4 h-4" />
                  <span>
                    <span className="font-medium">Category:</span>{' '}
                    {plan.categories.name} ({plan.wheels.title})
                  </span>
                </div>

                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <TrendingUp className="w-4 h-4" />
                  <span>
                    <span className="font-medium">Target:</span>{' '}
                    Move from {plan.current_rating}/10 to{' '}
                    <span className="text-primary font-semibold">
                      {plan.target_rating}/10
                    </span>
                  </span>
                </div>

                {plan.what_it_takes && (
                  <div className="mt-4 p-3 bg-gray-50 rounded border border-gray-200">
                    <p className="text-sm text-gray-700 italic">
                      &quot;{plan.what_it_takes}&quot;
                    </p>
                  </div>
                )}

                {plan.status === 'completed' && plan.new_rating_after_completion && (
                  <div className="mt-4 p-3 bg-green-50 rounded border border-green-200">
                    <p className="text-sm text-green-800">
                      <CheckCircle className="w-4 h-4 inline mr-1" />
                      Completed! New rating: {plan.new_rating_after_completion}/10
                    </p>
                  </div>
                )}

                {plan.status === 'overdue' && (
                  <div className="mt-4 p-3 bg-red-50 rounded border border-red-200">
                    <p className="text-sm text-red-800 mb-3">
                      <Clock className="w-4 h-4 inline mr-1" />
                      This one&apos;s past due. Want to set a new date, or mark it done?
                    </p>
                    <div className="flex gap-2 flex-wrap">
                      <button
                        onClick={() => handleReschedule(plan.id)}
                        disabled={updatingPlan === plan.id}
                        className="px-3 py-1.5 bg-white border border-red-300 text-red-800 rounded text-sm hover:bg-red-50 transition-colors disabled:opacity-50"
                      >
                        <Calendar className="w-3.5 h-3.5 inline mr-1" />
                        Reschedule
                      </button>
                      <button
                        onClick={() => handleCompleteClick(plan.id)}
                        disabled={updatingPlan === plan.id}
                        className="px-3 py-1.5 bg-green-600 text-white rounded text-sm hover:bg-green-700 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle className="w-3.5 h-3.5 inline mr-1" />
                        Mark Done
                      </button>
                    </div>
                  </div>
                )}

                {(plan.status === 'pending' || plan.status === 'in_progress') && (
                  <div className="mt-4 flex gap-2 flex-wrap">
                    {plan.status === 'pending' && (
                      <button
                        onClick={() => handleStart(plan.id)}
                        disabled={updatingPlan === plan.id}
                        className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors disabled:opacity-50 text-sm font-medium"
                      >
                        <PlayCircle className="w-4 h-4 inline mr-1.5" />
                        Start
                      </button>
                    )}
                    <button
                      onClick={() => handleCompleteClick(plan.id)}
                      disabled={updatingPlan === plan.id}
                      className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors disabled:opacity-50 text-sm font-medium"
                    >
                      <CheckCircle className="w-4 h-4 inline mr-1.5" />
                      Complete
                    </button>
                    <button
                      onClick={() => handleReschedule(plan.id)}
                      disabled={updatingPlan === plan.id}
                      className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded hover:bg-gray-50 transition-colors disabled:opacity-50 text-sm font-medium"
                    >
                      <Calendar className="w-4 h-4 inline mr-1.5" />
                      Reschedule
                    </button>
                    <button
                      onClick={() => handleAbandon(plan.id)}
                      disabled={updatingPlan === plan.id}
                      className="px-4 py-2 bg-white border border-gray-300 text-gray-600 rounded hover:bg-gray-50 transition-colors disabled:opacity-50 text-sm font-medium"
                    >
                      Abandon
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reschedule Modal */}
      {showReschedule && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowReschedule(null)}
        >
          <div
            className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Reschedule action plan"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900">
                Set New Deadline
              </h2>
              <button
                onClick={() => setShowReschedule(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                New deadline
              </label>
              <input
                type="date"
                value={newDeadline}
                onChange={(e) => setNewDeadline(e.target.value)}
                min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowReschedule(null)}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveReschedule}
                disabled={!newDeadline || updatingPlan === showReschedule}
                className="flex-1 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4 inline mr-1.5" />
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Abandon Confirmation Modal */}
      {showAbandonConfirm && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowAbandonConfirm(null)}
        >
          <div
            className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Confirm abandon action plan"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900">
                Abandon Action Plan?
              </h2>
              <button
                onClick={() => setShowAbandonConfirm(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <p className="text-gray-700 mb-6">
              Are you sure you want to abandon this action plan? You can always create a new one later.
            </p>

            <div className="flex gap-3">
              <button
                onClick={() => setShowAbandonConfirm(null)}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmAbandon}
                disabled={updatingPlan === showAbandonConfirm}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                Abandon
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Action Plan Modal with Re-rating */}
      {showCompleteModal && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowCompleteModal(null)}
        >
          <div
            className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Complete action plan and re-rate"
          >
            {(() => {
              const plan = actionPlans.find(p => p.id === showCompleteModal);
              if (!plan) return null;

              return (
                <>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-bold text-gray-900">
                      <PartyPopper className="w-6 h-6 inline mr-2 text-green-600" />
                      Nice work!
                    </h2>
                    <button
                      onClick={() => setShowCompleteModal(null)}
                      className="text-gray-400 hover:text-gray-600 transition-colors"
                      aria-label="Close"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <p className="text-gray-700 mb-6">
                    How happy are you with <strong>{plan.categories.name}</strong> now?
                  </p>

                  <div className="mb-6">
                    <RatingSlider
                      categoryLabel={plan.categories.name}
                      initialValue={newRating}
                      onRate={setNewRating}
                      showNumberInput={true}
                    />
                  </div>

                  <div className="flex gap-3">
                    <button
                      onClick={() => setShowCompleteModal(null)}
                      className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveCompletion}
                      disabled={updatingPlan === showCompleteModal}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
                    >
                      <CheckCircle className="w-4 h-4 inline mr-1.5" />
                      Complete
                    </button>
                  </div>

                  {newRating >= plan.target_rating && (
                    <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg text-center">
                      <p className="text-sm text-green-800 font-medium">
                        🎉 You did it! You reached your target!
                      </p>
                    </div>
                  )}

                  {newRating < plan.target_rating && (
                    <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                      <p className="text-sm text-yellow-800">
                        That&apos;s okay — progress isn&apos;t always linear. Want to create a new action?
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Confetti */}
      <Confetti active={showConfetti} />

      {/* Parent Re-rate Prompt Modal */}
      {showParentReratePrompt && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={handleSkipParentRerate}
        >
          <div
            className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Re-rate parent category"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900">
                Update Parent Category?
              </h2>
              <button
                onClick={handleSkipParentRerate}
                className="text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Skip"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-gray-700 mb-6">
              Your <strong>{showParentReratePrompt.subName}</strong> rating changed! 
              Your overall <strong>{showParentReratePrompt.parentName}</strong> was{' '}
              <strong>{showParentReratePrompt.oldParentRating}/10</strong> — want to re-rate it?
            </p>

            <div className="mb-6">
              <RatingSlider
                categoryLabel={showParentReratePrompt.parentName}
                initialValue={showParentReratePrompt.oldParentRating}
                onRate={(rating) => {
                  if (showParentReratePrompt) {
                    setShowParentReratePrompt({
                      ...showParentReratePrompt,
                      oldParentRating: rating,
                    });
                  }
                }}
                showNumberInput={true}
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={handleSkipParentRerate}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
              >
                No, Thanks
              </button>
              <button
                onClick={() => handleParentRerate(showParentReratePrompt.oldParentRating)}
                className="flex-1 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors"
              >
                <Save className="w-4 h-4 inline mr-1.5" />
                Update Rating
              </button>
            </div>

            <p className="text-xs text-gray-500 mt-4 text-center">
              Remember: Your parent rating is holistic, not an average of sub-categories
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
