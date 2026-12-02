import { VendorWorkspace } from '../../../components/vendor/vendor-workspace';
type Query = Promise<Record<string, string | string[] | undefined>>;
export default async function Page({ searchParams }: { searchParams: Query }) {
  const c = (await searchParams).c;
  return <VendorWorkspace view="messages" chatId={typeof c === 'string' && c.length <= 40 ? c : undefined} />;
}
