import { NextRequest, NextResponse } from 'next/server';
import { exportMyData } from '@/app/actions/exportData';

export async function POST(request: NextRequest) {
  try {
    const result = await exportMyData();

    if (!result.success || !result.data) {
      return NextResponse.json(
        { error: result.error || 'Failed to export data' },
        { status: 500 }
      );
    }

    // Return as downloadable JSON
    const json = JSON.stringify(result.data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    
    const date = new Date().toISOString().split('T')[0];
    const filename = `myva-data-${date}.json`;

    return new NextResponse(blob, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="${filename}"`
      }
    });
  } catch (error) {
    console.error('Error in data export route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
