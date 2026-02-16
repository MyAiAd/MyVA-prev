import React from 'react';
import { notFound } from 'next/navigation';
import { getWheelDetail } from '@/app/actions/getWheelDetail';
import WheelDetailClient from './WheelDetailClient';

interface PageProps {
  params: {
    id: string;
  };
}

export default async function WheelDetailPage({ params }: PageProps) {
  const wheel = await getWheelDetail(params.id);

  if (!wheel) {
    notFound();
  }

  return <WheelDetailClient wheel={wheel} />;
}
