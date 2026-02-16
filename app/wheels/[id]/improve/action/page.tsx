'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { MicrophoneButton } from '@/components/MicrophoneButton';

interface PageProps {
  params: {
    wheelId: string;
  };
}

/**
 * Action Plan Input
 * Step 1: What would it take?
 * Step 2: Verb-first action
 * Step 3: Deadline (next page)
 */
export default function ActionPlanInputPage({ params }: PageProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [whatWouldItTake, setWhatWouldItTake] = useState('');
  const [action, setAction] = useState('');
  const [voiceEnabled] = useState(true); // TODO: Check if user has API key configured

  const handleNext = () => {
    if (step === 1) {
      if (whatWouldItTake.trim()) {
        sessionStorage.setItem('actionWhatItTakes', whatWouldItTake);
        setStep(2);
      }
    } else if (step === 2) {
      if (action.trim()) {
        sessionStorage.setItem('actionPlan', action);
        router.push(`/wheels/${params.wheelId}/improve/deadline`);
      }
    }
  };

  const handleBack = () => {
    if (step === 2) {
      setStep(1);
    } else {
      router.push(`/wheels/${params.wheelId}/improve`);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {step === 1 ? (
          <>
            {/* Step 1: What would it take? */}
            <div className="mb-8">
              <h1 className="text-3xl font-bold text-foreground mb-4">
                What Would It Take?
              </h1>
              <p className="text-muted-foreground mb-2">
                You're at a [current rating]. What would it take to get to a [target rating]?
              </p>
              <p className="text-sm text-muted-foreground italic">
                Write whatever comes to mind. This is just for you.
              </p>
            </div>

            <div className="mb-8">
              <div className="relative">
                <Textarea
                  value={whatWouldItTake}
                  onChange={(e) => setWhatWouldItTake(e.target.value)}
                  placeholder="What needs to happen for you to improve by one point? Be honest with yourself..."
                  rows={8}
                  className="w-full pr-14"
                />
                {voiceEnabled && (
                  <div className="absolute top-2 right-2">
                    <MicrophoneButton
                      onTranscript={(text) => {
                        setWhatWouldItTake(prev => prev ? `${prev} ${text}` : text);
                      }}
                      onError={(error) => console.error('Voice input error:', error)}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={handleBack} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                onClick={handleNext}
                disabled={!whatWouldItTake.trim()}
                className="gap-2"
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* Step 2: Verb-first action */}
            <div className="mb-8">
              <h1 className="text-3xl font-bold text-foreground mb-4">
                Make It an Action
              </h1>
              <p className="text-muted-foreground mb-2">
                Now make it an action. Start with a verb — what will you DO?
              </p>
              <div className="p-4 bg-muted/50 rounded-lg border border-border">
                <p className="text-sm font-medium text-foreground mb-2">
                  Good examples:
                </p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• Record my course introduction video</li>
                  <li>• Call three potential clients this week</li>
                  <li>• Schedule a doctor's appointment</li>
                  <li>• Exercise for 30 minutes, 3 times this week</li>
                </ul>
              </div>
            </div>

            <div className="mb-8">
              <Label htmlFor="action">Your Action</Label>
              <div className="relative mt-2">
                <Input
                  id="action"
                  type="text"
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  placeholder="e.g., Record my course, Call three clients..."
                  className="pr-14"
                  maxLength={200}
                />
                {voiceEnabled && (
                  <div className="absolute top-1/2 -translate-y-1/2 right-2">
                    <MicrophoneButton
                      onTranscript={(text) => setAction(text)}
                      onError={(error) => console.error('Voice input error:', error)}
                    />
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Start with a verb. Keep it concrete and actionable.
              </p>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={handleBack} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                onClick={handleNext}
                disabled={!action.trim()}
                className="gap-2"
              >
                Next: Set Deadline
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
