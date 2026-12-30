import type { Metadata } from 'next';
import { OrderRequestBuilder } from '../../../components/customer/order-request-builder';

export const metadata: Metadata = { title: 'Send for confirmation — Fendora', description: 'Send the products in your cart to their vendors for stock confirmation.' };

export default function Page() { return <OrderRequestBuilder />; }
