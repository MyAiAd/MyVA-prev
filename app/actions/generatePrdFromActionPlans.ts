'use server';

import { createClient } from '@/lib/database';

/**
 * Generate a PRD skeleton from action plans associated with a project
 */
export async function generatePrdFromActionPlans(projectId: string): Promise<{
  success: boolean;
  prd?: string;
  error?: string;
}> {
  try {
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    // Get project wheels
    const { data: wheels } = await supabase
      .from('wheels')
      .select('id, title')
      .eq('project_id', projectId)
      .eq('user_id', user.id);

    if (!wheels || wheels.length === 0) {
      return {
        success: false,
        error: 'No wheels found for this project. Create a wheel first.',
      };
    }

    // Get action plans for all project wheels
    const wheelIds = wheels.map((w) => w.id);
    const { data: actionPlans } = await supabase
      .from('action_plans')
      .select('goal, what_it_takes, current_rating, target_rating, category_id')
      .in('wheel_id', wheelIds)
      .eq('user_id', user.id);

    if (!actionPlans || actionPlans.length === 0) {
      return {
        success: false,
        error: 'No action plans found. Create action plans first.',
      };
    }

    // Generate PRD
    const prd = `# Project PRD

## Introduction
This PRD was generated from your Life Wheel action plans. Edit and expand as needed.

## Goals
Based on your action plans, you want to:
${actionPlans.map((plan, i) => `${i + 1}. ${plan.goal}`).join('\n')}

## User Stories
${actionPlans
  .map(
    (plan, i) => `
### Story ${i + 1}
**As a user**, I want to complete: "${plan.goal}"

**Context**: ${plan.what_it_takes || 'This will help improve my satisfaction from ' + plan.current_rating + ' to ' + plan.target_rating + ' out of 10.'}
`
  )
  .join('\n')}

## Functional Requirements
${actionPlans.map((plan, i) => `- Feature ${i + 1}: ${plan.goal}`).join('\n')}

## Success Criteria
${actionPlans
  .map(
    (plan, i) =>
      `- ${plan.goal} is implemented and improves user satisfaction (target: ${plan.target_rating}/10)`
  )
  .join('\n')}

## Non-Goals
- Features not explicitly mentioned in action plans
- Scale beyond initial MVP
- Complex integrations (unless specified)

## Next Steps
1. Review and refine this PRD
2. Add technical requirements
3. Break down into smaller tasks
4. Send to Ralphy for building
`;

    return { success: true, prd };
  } catch (error) {
    console.error('Error generating PRD from action plans:', error);
    return { success: false, error: 'Failed to generate PRD' };
  }
}
