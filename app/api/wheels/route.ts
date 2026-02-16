import { NextRequest, NextResponse } from 'next/server';
import { getMyWheels } from '@/app/actions/getMyWheels';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const startDate = searchParams.get('start_date') || undefined;
    const endDate = searchParams.get('end_date') || undefined;

    const wheels = await getMyWheels({ startDate, endDate });

    return NextResponse.json({ wheels });
  } catch (error) {
    console.error('Error fetching wheels:', error);
    return NextResponse.json(
      { error: 'Failed to fetch wheels' },
      { status: 500 }
    );
  }
}
