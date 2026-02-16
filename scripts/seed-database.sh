#!/usr/bin/env bash
# Seed MyVA database with templates
# Uses connection pooler for external access

set -e

echo "=== Seeding MyVA Database ==="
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
echo "Seeding templates..."

if psql "$POOLER_URL" -f supabase/seed.sql 2>&1 | grep -v "NOTICE"; then
  echo ""
  echo "✅ Database seeded successfully!"
  echo ""
  echo "Templates added:"
  echo "  • Personal Development"
  echo "  • Career & Professional"
  echo "  • Health & Wellness"
  echo "  • Relationships"
  echo "  • Time Management"
  echo ""
  echo "Ready to test your app! 🚀"
else
  echo ""
  echo "❌ Seeding FAILED"
  exit 1
fi
