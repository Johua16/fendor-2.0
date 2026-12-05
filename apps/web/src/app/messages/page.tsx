import type { Metadata } from 'next';
import { CustomerHeader } from '../../components/customer/customer-orders';
import { ChatInbox } from '../../components/chat/chat-inbox';
import home from '../../components/customer/home-page.module.css';

export const metadata: Metadata = { title: 'Messages — Fendora', description: 'Private messages with verified Fendora stores.' };
type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => typeof value === 'string' && value.length <= 80 ? value : undefined;
export default async function Page({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return <div className={home.page}><CustomerHeader /><main className={home.shell} style={{ padding: '28px 0 60px' }}>
    <ChatInbox role="customer" initialId={one(query.c)} storeSlug={one(query.store)} productId={one(query.product)} />
  </main></div>;
}
