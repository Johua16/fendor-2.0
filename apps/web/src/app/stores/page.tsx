import type { Metadata } from 'next';
import { StoreDirectoryPage } from '../../components/customer/store-pages';

export const metadata: Metadata = {
  title: 'Vendor stores — Fendora',
  description: 'Browse the stores of Fendora-approved vendors and shop their verified products.',
};

export default function StoresPage() {
  return <StoreDirectoryPage />;
}
