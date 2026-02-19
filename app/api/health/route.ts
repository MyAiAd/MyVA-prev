/**
 * US-030: Platform Health Check Endpoint
 * Checks: Next.js, n8n container, ZeroClaw container, database connectivity.
 *
 * Returns 200 if healthy, 503 if any critical service is down.
 * Used by monitoring scripts and admin dashboard.
 */

import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { getN8nInternalUrl } from '@/lib/n8n-runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const execAsync = promisify(exec);

interface ServiceCheck {
  name: string;
  status: 'healthy' | 'degraded' | 'down';
  latency_ms?: number;
  message?: string;
}

async function checkN8n(): Promise<ServiceCheck> {
  const start = Date.now();
  const n8nUrl = getN8nInternalUrl();

  try {
    const response = await fetch(`${n8nUrl}/healthz`, {
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - start;

    if (response.ok) {
      return { name: 'n8n', status: 'healthy', latency_ms: latency };
    }
    return { name: 'n8n', status: 'degraded', latency_ms: latency, message: `HTTP ${response.status}` };
  } catch (err) {
    return {
      name: 'n8n',
      status: 'down',
      latency_ms: Date.now() - start,
      message: err instanceof Error ? err.message : 'unreachable',
    };
  }
}

async function checkZeroClaw(): Promise<ServiceCheck> {
  const start = Date.now();
  try {
    const { stdout } = await execAsync('docker inspect --format={{.State.Status}} zeroclaw-agent', {
      timeout: 5000,
    });
    const status = stdout.trim();
    return {
      name: 'zeroclaw',
      status: status === 'running' ? 'healthy' : 'down',
      latency_ms: Date.now() - start,
      message: `container: ${status}`,
    };
  } catch {
    return { name: 'zeroclaw', status: 'down', latency_ms: Date.now() - start, message: 'docker inspect failed' };
  }
}

async function checkDatabase(): Promise<ServiceCheck> {
  const start = Date.now();
  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );

    const { error } = await supabase.from('profiles').select('id').limit(1);
    const latency = Date.now() - start;

    if (error) {
      return { name: 'database', status: 'degraded', latency_ms: latency, message: error.message };
    }
    return { name: 'database', status: 'healthy', latency_ms: latency };
  } catch (err) {
    return {
      name: 'database',
      status: 'down',
      latency_ms: Date.now() - start,
      message: err instanceof Error ? err.message : 'unknown',
    };
  }
}

export async function GET() {
  const [n8nCheck, zeroClawCheck, dbCheck] = await Promise.all([
    checkN8n(),
    checkZeroClaw(),
    checkDatabase(),
  ]);

  const checks: ServiceCheck[] = [
    { name: 'nextjs', status: 'healthy' },
    dbCheck,
    zeroClawCheck,
    n8nCheck,
  ];

  const criticalDown = checks.some(
    (c) => c.status === 'down' && (c.name === 'database' || c.name === 'nextjs')
  );
  const anyDegraded = checks.some((c) => c.status === 'down' || c.status === 'degraded');

  const overallStatus = criticalDown ? 'critical' : anyDegraded ? 'degraded' : 'healthy';

  return NextResponse.json(
    {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      services: checks,
    },
    { status: criticalDown ? 503 : 200 }
  );
}
