import { createClient } from '@/lib/database';
import { notFound } from 'next/navigation';
import PartnerViewClient from './PartnerViewClient';

interface PartnerPageProps {
  params: { userId: string };
}

async function getPartnerData(userId: string) {
  const supabase = createClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  if (!currentUser) {
    return null;
  }

  // Verify partnership exists and is active
  const { data: partnership, error: partnershipError } = await supabase
    .from('accountability_partners')
    .select('id')
    .eq('owner_user_id', userId)
    .eq('partner_user_id', currentUser.id)
    .is('revoked_at', null)
    .single();

  if (partnershipError || !partnership) {
    return null; // Not authorized
  }

  // Get owner's info
  const { data: owner } = await supabase
    .from('users')
    .select('id, display_name, email')
    .eq('id', userId)
    .single();

  if (!owner) {
    return null;
  }

  // Get most recent wheel
  const { data: wheels } = await supabase
    .from('wheels')
    .select(`
      id,
      title,
      description,
      created_at,
      categories (
        id,
        name,
        color,
        order_index,
        ratings (
          rating,
          created_at
        )
      )
    `)
    .eq('user_id', userId)
    .is('parent_wheel_id', null) // Top-level wheels only
    .order('created_at', { ascending: false })
    .limit(1);

  const mostRecentWheel = wheels && wheels.length > 0 ? wheels[0] : null;

  // Process wheel data (get latest rating for each category)
  let wheelData = null;
  if (mostRecentWheel) {
    wheelData = {
      id: mostRecentWheel.id,
      title: mostRecentWheel.title,
      description: mostRecentWheel.description,
      created_at: mostRecentWheel.created_at,
      categories: (mostRecentWheel.categories || []).map((cat: any) => {
        const latestRating =
          cat.ratings && cat.ratings.length > 0
            ? cat.ratings.sort(
                (a: any, b: any) =>
                  new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
              )[0]
            : null;

        return {
          id: cat.id,
          name: cat.name,
          color: cat.color,
          rating: latestRating?.rating || 5,
        };
      }),
    };
  }

  // Get active action plans
  const { data: actionPlans } = await supabase
    .from('action_plans')
    .select(`
      id,
      goal,
      current_rating,
      target_rating,
      deadline,
      status,
      category_id,
      categories (
        id,
        name
      )
    `)
    .eq('user_id', userId)
    .in('status', ['active', 'in_progress'])
    .order('deadline', { ascending: true })
    .limit(10);

  // Process action plans to ensure categories is single object or null
  const processedActionPlans = (actionPlans || []).map((plan: any) => ({
    ...plan,
    categories: plan.categories && plan.categories.length > 0 ? plan.categories[0] : null,
  }));

  // Get completion stats
  const { data: allPlans } = await supabase
    .from('action_plans')
    .select('status, completed_at, deadline')
    .eq('user_id', userId);

  const stats = {
    total: allPlans?.length || 0,
    completed:
      allPlans?.filter((p) => p.status === 'completed' && p.completed_at && new Date(p.completed_at) <= new Date(p.deadline)).length || 0,
    completedLate:
      allPlans?.filter((p) => p.status === 'completed' && p.completed_at && new Date(p.completed_at) > new Date(p.deadline)).length || 0,
    active: actionPlans?.length || 0,
  };

  return {
    owner,
    wheel: wheelData,
    actionPlans: processedActionPlans || [],
    stats,
    partnershipId: partnership.id,
  };
}

export default async function PartnerPage({ params }: PartnerPageProps) {
  const data = await getPartnerData(params.userId);

  if (!data) {
    notFound(); // 404 if not authorized or user not found
  }

  return <PartnerViewClient data={data} />;
}
