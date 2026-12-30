import type { Metadata } from 'next';
import { SHELL_ID } from '../../../../lib/shell-id';
import { CustomerRemedyPage } from '../../../../components/customer/customer-remedy';

export const metadata: Metadata = { title: 'Cancellation and return review — Fendora', description: 'Request a reviewed cancellation or return for a paid Fendora order.' };
/** One prerendered copy: the Worker puts the real id in it (cloudflare/shells.ts). */
export const generateStaticParams = () => [{ id: SHELL_ID }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <CustomerRemedyPage id={(await params).id} />; }
