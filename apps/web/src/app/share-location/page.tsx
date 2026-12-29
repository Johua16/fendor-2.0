import type { Metadata } from 'next';
import { ShareLocationPage } from '../../components/customer/share-location';

export const metadata: Metadata = { title: 'Share your location — Fendora', description: 'Show the Fendora rider where to deliver.', robots: { index: false, follow: false } };
export default function Page() { return <ShareLocationPage />; }
