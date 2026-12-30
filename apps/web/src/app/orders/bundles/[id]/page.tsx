import type { Metadata } from 'next';
import { SHELL_ID } from '../../../../lib/shell-id';
import { DeliveryBundlePage } from '../../../../components/customer/delivery-bundle-page';

export const metadata: Metadata = { title: 'Gifts delivered together — Fendora', description: 'One delivery for gifts from several Fendora vendors.', robots: { index: false } };

/** One prerendered copy: the Worker puts the real id in it (cloudflare/shells.ts). */
export const generateStaticParams = () => [{ id: SHELL_ID }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DeliveryBundlePage id={(await params).id} />;
}
