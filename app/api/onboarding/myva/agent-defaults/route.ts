import { NextRequest, NextResponse } from "next/server";
import { coerceMyVASettings, MyVAAgentDefaults } from "@/lib/myva-onboarding";
import { requireUser } from "../_shared";

/**
 * PATCH /api/onboarding/myva/agent-defaults
 *
 * Update specific agent default settings without full re-onboarding.
 * Useful for toggling individual settings like auto_escalation.
 */
export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    const { supabase, user } = auth;

    const body = await request.json() as Partial<MyVAAgentDefaults>;

    // Load existing settings
    const { data: profile, error: readError } = await supabase
      .from("profiles")
      .select("settings")
      .eq("id", user.id)
      .single();

    if (readError) {
      return NextResponse.json(
        { success: false, message: "Failed to load profile" },
        { status: 500 }
      );
    }

    // Coerce existing MyVA settings
    const myva = coerceMyVASettings(profile?.settings?.myva || {});

    // Merge the updates into agent defaults
    const updatedDefaults = {
      ...myva.agents.defaults,
      ...body,
    };

    // Update the full settings structure
    const updatedMyVA = {
      ...myva,
      agents: {
        ...myva.agents,
        defaults: updatedDefaults,
      },
    };

    const mergedSettings = {
      ...(profile?.settings || {}),
      myva: updatedMyVA,
    };

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ settings: mergedSettings })
      .eq("id", user.id);

    if (updateError) {
      return NextResponse.json(
        { success: false, message: "Failed to save settings" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Agent defaults updated",
      defaults: updatedDefaults,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Update failed",
      },
      { status: 500 }
    );
  }
}
