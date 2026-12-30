import type { Metadata } from 'next';
import { SHELL_ID } from '../../../../lib/shell-id';
import { CustomerCheckoutPage } from '../../../../components/customer/customer-checkout';

export const metadata: Metadata = { title: 'Review quote — Fendora', description: 'Review and accept the complete Fendora order quote.' };

/** One prerendered copy: the Worker puts the real id in it (cloudflare/shells.ts). */
export const generateStaticParams = () => [{ id: SHELL_ID }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CustomerCheckoutPage id={(await params).id} />;
}
