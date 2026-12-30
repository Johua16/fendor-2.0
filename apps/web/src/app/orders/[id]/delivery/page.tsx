import type { Metadata } from 'next';
import { SHELL_ID } from '../../../../lib/shell-id';
import { CustomerDeliveryPage } from '../../../../components/customer/customer-delivery';

export const metadata: Metadata = { title: 'Delivery and tracking — Fendora', description: 'Manage private recipient delivery details and follow fulfilment updates.' };

/** One prerendered copy: the Worker puts the real id in it (cloudflare/shells.ts). */
export const generateStaticParams = () => [{ id: SHELL_ID }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CustomerDeliveryPage id={(await params).id} />;
}
