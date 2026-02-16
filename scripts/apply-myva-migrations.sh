#!/usr/bin/env bash
# Apply MyVA migrations manually (059-069)
# Use this if supabase db push has conflicts with old migrations

set -e

echo "=== Applying MyVA Migrations Using Connection Pooler ==="
echo ""

# Load .env.local if it exists
if [ -f .env.local ]; then
  echo "Loading database credentials from .env.local..."
  export $(grep -v '^#' .env.local | grep -E '(SUPABASE_DB_PASSWORD|SUPABASE_PROJECT_ID)' | xargs)
fi

# Check if required variables are set
if [ -z "$SUPABASE_PROJECT_ID" ] || [ -z "$SUPABASE_DB_PASSWORD" ]; then
  echo "ERROR: SUPABASE_PROJECT_ID or SUPABASE_DB_PASSWORD not set"
  echo "Please ensure .env.local contains these variables"
  exit 1
fi

# Use connection pooler (port 6543) instead of direct connection (5432)
POOLER_URL="postgresql://postgres.${SUPABASE_PROJECT_ID}:${SUPABASE_DB_PASSWORD}@aws-1-eu-west-1.pooler.supabase.com:6543/postgres"

echo "Using connection pooler for external access..."
echo ""

cd supabase/migrations

# Apply each MyVA migration
echo "Applying MyVA migrations..."
echo ""

for migration in 059 060 061 062 063 064 065 066 067 068 069; do
  file="${migration}_*.sql"
  if ls $file 1> /dev/null 2>&1; then
    filename=$(ls $file | head -1)
    echo "📄 Applying $filename..."
    
    if psql "$POOLER_URL" -f "$filename" 2>&1 | grep -v "NOTICE"; then
      echo "   ✓ $filename complete"
    else
      echo "   ✗ $filename FAILED"
      exit 1
    fi
    echo ""
  fi
done

# Apply timestamped migrations (action plans)
for migration in 20260215*.sql; do
  if [ -f "$migration" ]; then
    echo "📄 Applying $migration..."
    
    if psql "$POOLER_URL" -f "$migration" 2>&1 | grep -v "NOTICE"; then
      echo "   ✓ $migration complete"
    else
      echo "   ✗ $migration FAILED"
      exit 1
    fi
    echo ""
  fi
done

echo "=== All MyVA migrations applied! ==="
echo ""
echo "Tables created:"
echo "  ✓ accountability_partners"
echo "  ✓ encouragements"
echo "  ✓ templates"
echo "  ✓ data_deletion_requests"
echo "  ✓ projects"
echo "  ✓ build_jobs"
echo "  ✓ agent_sessions"
echo "  ✓ agent_messages"
echo "  ✓ user_connections"
echo "  ✓ wheels"
echo "  ✓ categories"
echo "  ✓ ratings"
echo "  ✓ action_plans"
echo "  ✓ push_subscriptions"
echo "  ✓ Storage bucket: build-artifacts"
echo ""
echo "Ready to seed templates: psql \$DATABASE_URL -f supabase/seed.sql"
