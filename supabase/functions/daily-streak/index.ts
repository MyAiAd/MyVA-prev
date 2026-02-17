// Supabase Edge Function: daily-streak
// Scheduled to run daily at midnight
// Tracks consecutive check-in days and updates user profile

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yesterdayStr = yesterday.toISOString().split('T')[0]

    // Get all users with their current streak data
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, settings')

    if (usersError) {
      console.error('Error fetching users:', usersError)
      throw usersError
    }

    console.log(`Processing streaks for ${users?.length || 0} users`)

    let streaksUpdated = 0
    let streaksBroken = 0

    // Check each user's activity yesterday
    for (const user of users || []) {
      const settings = user.settings || {}
      const currentStreak = settings.streak || 0
      const lastCheckIn = settings.last_check_in || null

      // Check if user had any activity yesterday
      // Activity = action plan status update or wheel creation
      const { data: actionActivity } = await supabase
        .from('action_plans')
        .select('id')
        .eq('user_id', user.id)
        .or(`created_at.gte.${yesterdayStr},completed_at.gte.${yesterdayStr}`)
        .limit(1)

      const { data: wheelActivity } = await supabase
        .from('wheels')
        .select('id')
        .eq('user_id', user.id)
        .gte('created_at', yesterdayStr)
        .limit(1)

      const hadActivity = (actionActivity && actionActivity.length > 0) || 
                         (wheelActivity && wheelActivity.length > 0)

      let newStreak = currentStreak
      let newLastCheckIn = lastCheckIn

      if (hadActivity) {
        // User was active yesterday - increment streak
        const lastCheckInDate = lastCheckIn ? new Date(lastCheckIn) : null
        const oneDayAgo = new Date()
        oneDayAgo.setDate(oneDayAgo.getDate() - 1)
        
        // Check if this continues a streak (last check-in was yesterday or day before)
        if (lastCheckInDate) {
          const daysDiff = Math.floor((yesterday.getTime() - lastCheckInDate.getTime()) / (1000 * 60 * 60 * 24))
          if (daysDiff <= 1) {
            // Continues streak
            newStreak = currentStreak + 1
          } else {
            // Broke streak, restart at 1
            newStreak = 1
            streaksBroken++
          }
        } else {
          // First check-in
          newStreak = 1
        }

        newLastCheckIn = yesterdayStr
        streaksUpdated++

        // Update user settings with new streak
        await supabase
          .from('users')
          .update({
            settings: {
              ...settings,
              streak: newStreak,
              last_check_in: newLastCheckIn,
              longest_streak: Math.max(settings.longest_streak || 0, newStreak)
            }
          })
          .eq('id', user.id)

      } else if (lastCheckIn) {
        // User was NOT active yesterday - check if streak should break
        const lastCheckInDate = new Date(lastCheckIn)
        const daysSinceCheckIn = Math.floor((yesterday.getTime() - lastCheckInDate.getTime()) / (1000 * 60 * 60 * 24))
        
        if (daysSinceCheckIn > 1) {
          // Streak broken - reset to 0
          newStreak = 0
          streaksBroken++

          await supabase
            .from('users')
            .update({
              settings: {
                ...settings,
                streak: 0
              }
            })
            .eq('id', user.id)
        }
      }
    }

    // Send encouraging notifications to users with broken streaks (if they have notifications enabled)
    const { data: brokenStreakUsers } = await supabase
      .from('users')
      .select('id, settings')
      .eq('settings->streak', 0)
      .neq('settings->last_check_in', null)

    if (brokenStreakUsers && brokenStreakUsers.length > 0) {
      for (const user of brokenStreakUsers) {
        // Check if user has notifications enabled
        const settings = user.settings || {}
        if (settings.notifications_enabled === false) continue

        // Get push subscriptions
        const { data: subscriptions } = await supabase
          .from('push_subscriptions')
          .select('subscription')
          .eq('user_id', user.id)

        if (!subscriptions || subscriptions.length === 0) continue

        // Send encouraging message (no guilt)
        const payload = JSON.stringify({
          title: '🌟 Fresh Start',
          body: "Welcome back. Every day is a fresh start.",
          icon: '/LogoDarkShieldStroke.png',
          data: { url: '/' }
        })

        // Note: Actual push sending would use web-push library
        // Placeholder for now (same as deadline-reminders)
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Daily streak processing complete',
        usersProcessed: users?.length || 0,
        streaksUpdated,
        streaksBroken
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      },
    )
  } catch (error) {
    console.error('Error in daily-streak function:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      },
    )
  }
})
