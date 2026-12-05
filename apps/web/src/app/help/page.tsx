import type { Metadata } from 'next';
import { HelpPage } from '../../components/customer/help-policy-page';
export const metadata: Metadata = { title: 'Help centre — Fendora', description: 'Get help with Fendora accounts, gift orders, payments and delivery in Abuja.', alternates: { canonical: '/help' } };
export default function Page() { return <HelpPage />; }
