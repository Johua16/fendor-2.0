import type { Metadata } from 'next';
import { PolicyPage } from '../../../components/customer/help-policy-page';
export const metadata: Metadata = { title: 'Marketplace terms — Fendora', description: 'The terms for buying gifts from verified vendors on the Fendora marketplace.', alternates: { canonical: '/policies/terms' } };
export default function Page() { return <PolicyPage kind="terms" />; }
