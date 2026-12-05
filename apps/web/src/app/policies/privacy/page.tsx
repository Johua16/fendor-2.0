import type { Metadata } from 'next';
import { PolicyPage } from '../../../components/customer/help-policy-page';
export const metadata: Metadata = { title: 'Privacy notice — Fendora', description: 'How Fendora Innovations Limited collects, uses and protects personal information on the Fendora gifting marketplace.', alternates: { canonical: '/policies/privacy' } };
export default function Page() { return <PolicyPage kind="privacy" />; }
