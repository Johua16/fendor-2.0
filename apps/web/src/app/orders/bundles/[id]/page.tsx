import type { Metadata } from 'next';
import { DeliveryBundlePage } from '../../../../components/customer/delivery-bundle-page';

export const metadata: Metadata = { title: 'Gifts delivered together — Fendora', description: 'One delivery for gifts from several Fendora vendors.', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DeliveryBundlePage id={(await params).id} />;
}
