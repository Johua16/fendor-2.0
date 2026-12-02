import Link from 'next/link';
import { PromotionsManager } from '../../../components/promotions/promotions-manager';
export default function Page() {
  return <main style={{ maxWidth: 1100, margin: '32px auto', padding: '0 16px 40px' }}><p><Link href="/admin">← Admin dashboard</Link></p><PromotionsManager scope="admin" /></main>;
}
