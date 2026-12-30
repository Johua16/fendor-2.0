import type { Metadata } from 'next';
import { SHELL_ID } from '../../../lib/shell-id';
import { CustomerOrderDetailPage } from '../../../components/customer/customer-orders';

export const metadata: Metadata = { title: 'Order request — Fendora', description: 'Review a Fendora order request and save gift details.' };

/** One prerendered copy: the Worker puts the real id in it (cloudflare/shells.ts). */
export const generateStaticParams = () => [{ id: SHELL_ID }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CustomerOrderDetailPage id={(await params).id} />;
}
