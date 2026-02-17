// Supabase Edge Function: deadline-reminders
// Scheduled to run daily at 9 AM
// Queries action_plans for upcoming deadlines and sends push notifications

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface ActionPlan {
  id: string
  user_id: string
  description: string
  action_verb: string
  deadline: string
  status: string
  category_label: string
}

interface PushSubscription {
  user_id: string
  subscription: {
    endpoint: string
    keys: {
      auth: string
      p256dh: string
    }
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Initialize Supabase client with service role key
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const today = new Date()
    const threeDaysFromNow = new Date(today)
    threeDaysFromNow.setDate(today.getDate() + 3)
    
    const oneDayFromNow = new Date(today)
    oneDayFromNow.setDate(today.getDate() + 1)

    // Query action plans with upcoming deadlines (3 days, 1 day, or today)
    const { data: actionPlans, error: plansError } = await supabase
      .from('action_plans')
      .select(`
        id,
        user_id,
        description,
        action_verb,
        deadline,
        status,
        categories!inner(label)
      `)
      .in('status', ['pending', 'in_progress'])
      .or(`deadline.eq.${threeDaysFromNow.toISOString().split('T')[0]},deadline.eq.${oneDayFromNow.toISOString().split('T')[0]},deadline.eq.${today.toISOString().split('T')[0]}`)

    if (plansError) {
      console.error('Error fetching action plans:', plansError)
      throw plansError
    }

    console.log(`Found ${actionPlans?.length || 0} action plans with upcoming deadlines`)

    // Group plans by user
    const plansByUser = new Map<string, ActionPlan[]>()
    
    actionPlans?.forEach((plan: any) => {
      const userPlans = plansByUser.get(plan.user_id) || []
      userPlans.push({
        id: plan.id,
        user_id: plan.user_id,
        description: plan.description,
        action_verb: plan.action_verb,
        deadline: plan.deadline,
        status: plan.status,
        category_label: plan.categories.label
      })
      plansByUser.set(plan.user_id, userPlans)
    })

    // Get VAPID keys
    const vapidPublicKey = Deno.env.get('NEXT_PUBLIC_VAPID_PUBLIC_KEY') ?? ''
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:noreply@myva.app'

    let notificationsSent = 0
    let errors = 0

    // Send notifications to each user
    for (const [userId, plans] of plansByUser) {
      // Fetch user's push subscriptions
      const { data: subscriptions, error: subError } = await supabase
        .from('push_subscriptions')
        .select('subscription')
        .eq('user_id', userId)

      if (subError || !subscriptions || subscriptions.length === 0) {
        console.log(`No push subscriptions found for user ${userId}`)
        continue
      }

      // Determine notification message based on deadline proximity
      const plan = plans[0] // Send notification for the most urgent plan
      const deadlineDate = new Date(plan.deadline)
      const daysUntil = Math.ceil((deadlineDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

      let title = ''
      let body = ''

      if (daysUntil === 0) {
        title = '📅 Deadline Today!'
        body = `Today's the day: ${plan.action_verb}. You've got this!`
      } else if (daysUntil === 1) {
        title = '⏰ Deadline Tomorrow'
        body = `Just one day left: ${plan.action_verb}. Time to shine!`
      } else if (daysUntil === 3) {
        title = '📢 Deadline Coming Up'
        body = `3 days until: ${plan.action_verb}. You're on track!`
      }

      // Send push notification to each subscription
      for (const sub of subscriptions) {
        try {
          const subscription = sub.subscription as PushSubscription['subscription']
          
          const payload = JSON.stringify({
            title,
            body,
            icon: '/LogoDarkShieldStroke.png',
            badge: '/icon-96x96.png',
            tag: `deadline-${plan.id}`,
            data: {
              url: '/actions',
              planId: plan.id
            }
          })

          // Use Web Push library (imported via npm: web-push)
          // In Deno, we'll make a direct fetch call with proper headers
          const response = await fetch(subscription.endpoint, {
            method: 'POST',
            headers: {
              'TTL': '86400',
              'Content-Type': 'application/octet-stream',
              'Authorization': `vapid t=${await generateVapidJWT(vapidPrivateKey, subscription.endpoint, vapidSubject)}, k=${vapidPublicKey}`,
            },
            body: await encryptPayload(payload, subscription.keys.auth, subscription.keys.p256dh)
          })

          if (response.ok) {
            notificationsSent++
          } else {
            console.error(`Failed to send notification: ${response.status} ${response.statusText}`)
            errors++
          }
        } catch (error) {
          console.error('Error sending push notification:', error)
          errors++
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Processed ${actionPlans?.length || 0} action plans for ${plansByUser.size} users`,
        notificationsSent,
        errors
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      },
    )
  } catch (error) {
    console.error('Error in deadline-reminders function:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      },
    )
  }
})

// Helper function to generate VAPID JWT (simplified - in production use web-push library)
async function generateVapidJWT(privateKey: string, audience: string, subject: string): Promise<string> {
  // This is a placeholder - in production, use the web-push library
  // For Edge Functions, you'd need to implement VAPID JWT generation
  // or use a library compatible with Deno
  return 'vapid-jwt-placeholder'
}

// Helper function to encrypt payload (simplified - in production use web-push library)
async function encryptPayload(payload: string, authSecret: string, publicKey: string): Promise<ArrayBuffer> {
  // This is a placeholder - in production, use the web-push library
  // For Edge Functions, you'd need to implement proper encryption
  return new TextEncoder().encode(payload)
}
