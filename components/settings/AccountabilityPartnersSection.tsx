'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, Loader2, X, Check, AlertCircle } from 'lucide-react';

interface Partner {
  id: string;
  partner: {
    id: string;
    email: string;
    display_name: string | null;
  };
  granted_at: string;
}

interface WatchingUser {
  id: string;
  owner: {
    id: string;
    email: string;
    display_name: string | null;
  };
  granted_at: string;
}

export default function AccountabilityPartnersSection() {
  const [myPartners, setMyPartners] = useState<Partner[]>([]);
  const [watchingMe, setWatchingMe] = useState<WatchingUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [partnerEmail, setPartnerEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    loadPartners();
  }, []);

  const loadPartners = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/accountability-partners');
      if (response.ok) {
        const data = await response.json();
        setMyPartners(data.myPartners || []);
        setWatchingMe(data.watchingMe || []);
      }
    } catch (error) {
      console.error('Failed to load partners:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!partnerEmail.trim()) return;

    setIsInviting(true);
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const response = await fetch('/api/accountability-partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: partnerEmail }),
      });

      const data = await response.json();

      if (response.ok) {
        setSuccessMessage(data.message || 'Partner added successfully');
        setPartnerEmail('');
        loadPartners(); // Reload list
      } else {
        setErrorMessage(data.error || 'Failed to add partner');
      }
    } catch (error) {
      setErrorMessage('Failed to send invitation');
    } finally {
      setIsInviting(false);
    }
  };

  const handleRevoke = async (partnershipId: string) => {
    if (!confirm('Are you sure you want to revoke access for this partner?')) {
      return;
    }

    try {
      const response = await fetch(`/api/accountability-partners?id=${partnershipId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        setSuccessMessage('Partner access revoked');
        loadPartners(); // Reload list
      } else {
        const data = await response.json();
        setErrorMessage(data.error || 'Failed to revoke access');
      }
    } catch (error) {
      setErrorMessage('Failed to revoke access');
    }
  };

  return (
    <Card className="bg-card">
      <CardHeader>
        <CardTitle className="text-foreground flex items-center gap-2">
          <Users className="h-5 w-5" />
          Accountability Partners
        </CardTitle>
        <CardDescription>
          Share your Life Wheel progress with trusted partners for encouragement and accountability
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {/* Invite Partner */}
          <div className="space-y-3">
            <Label htmlFor="partner-email" className="text-foreground">
              Invite Partner
            </Label>
            <p className="text-sm text-muted-foreground">
              Enter the email of a registered MyVA user to share your progress with them.
            </p>
            <div className="flex gap-2">
              <Input
                id="partner-email"
                type="email"
                placeholder="partner@example.com"
                value={partnerEmail}
                onChange={(e) => setPartnerEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleInvite();
                }}
                disabled={isInviting}
                className="flex-1"
              />
              <Button
                onClick={handleInvite}
                disabled={!partnerEmail.trim() || isInviting}
              >
                {isInviting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Inviting...
                  </>
                ) : (
                  'Invite'
                )}
              </Button>
            </div>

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

          {/* My Partners List */}
          <div>
            <h4 className="font-medium text-foreground mb-3">
              My Accountability Partners ({myPartners.length})
            </h4>
            {isLoading ? (
              <div className="text-sm text-muted-foreground">Loading...</div>
            ) : myPartners.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No partners yet. Invite someone to keep you accountable!
              </p>
            ) : (
              <div className="space-y-2">
                {myPartners.map((partnership) => (
                  <div
                    key={partnership.id}
                    className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {partnership.partner.display_name || partnership.partner.email}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {partnership.partner.email}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRevoke(partnership.id)}
                      className="gap-2"
                    >
                      <X className="h-4 w-4" />
                      Revoke
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* People I'm Watching */}
          {watchingMe.length > 0 && (
            <div>
              <h4 className="font-medium text-foreground mb-3">
                I'm Supporting ({watchingMe.length})
              </h4>
              <div className="space-y-2">
                {watchingMe.map((partnership) => (
                  <div
                    key={partnership.id}
                    className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {partnership.owner.display_name || partnership.owner.email}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {partnership.owner.email}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => (window.location.href = `/partner/${partnership.owner.id}`)}
                    >
                      View Progress
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
