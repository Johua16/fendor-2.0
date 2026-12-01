import type { Metadata } from 'next';
import { VendorStorePage } from '../../../components/customer/store-pages';

export const metadata: Metadata = {
  title: 'Vendor store — Fendora',
  description: 'Shop approved products from a Fendora-verified vendor. Exact stock is confirmed before checkout.',
};

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <VendorStorePage slug={slug} />;
}
