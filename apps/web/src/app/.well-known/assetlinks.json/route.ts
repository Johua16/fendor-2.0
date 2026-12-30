import { assetLinks } from '@/lib/android-app';

// Android and Chrome read this to confirm the Fendora app belongs to this site.
// Without it the app still works, but Fendora links open in the browser instead.
export const dynamic = 'force-static';
export function GET() {
  return Response.json(assetLinks(), { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
