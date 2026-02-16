# Therapy-Specific Database Migrations

**NOTE**: These migration files have NOT been deleted per US-003 requirements. They are documented here for reference.

## Treatment System Migrations
- `006_treatment_system.sql` - Core treatment tables and schemas
- `007_fix_treatment_rls_super_admin.sql` - RLS policies for treatment
- `035_add_treatment_session_stats.sql` - Treatment session statistics
- `036_fix_treatment_progress_rls.sql` - Treatment progress RLS fixes
- `037_add_update_session_stats_function.sql` - Session stats functions
- `038_add_session_stats_with_treatment.sql` - Extended session stats
- `058_update_session_stats_function.sql` - Updated stats function

## Coach System Migrations  
- `039_coach_profile_management.sql` - Coach profiles
- `040_fix_super_admin_coach_access.sql` - Coach access fixes
- `041_coach_invitation_system.sql` - Coach invitations
- `042_coach_availability_system.sql` - Coach availability/scheduling

## Session Management
- `013_add_session_meeting_fields.sql` - Session meeting fields
- `058_update_session_stats_function.sql` - Session statistics

These tables are part of the MindShift therapy application and will not be used in the MyVA platform.
The MyVA platform will have its own database schema defined in new migrations.
