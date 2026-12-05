import type { Metadata } from 'next';
import { PolicyPage } from '../../../components/customer/help-policy-page';
export const metadata: Metadata = { title: 'Returns and remedies — Fendora', description: 'How to request a return or remedy for a paid Fendora gift order, and how Fendora reviews it.', alternates: { canonical: '/policies/returns' } };
export default function Page() { return <PolicyPage kind="returns" />; }
