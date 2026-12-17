import { operationsResponse } from './http-operations.ts';
import { chatResponse } from './http-chat.ts';
import { orderResponse } from './http-orders.ts';
import { body } from './http-input.ts';
import { catalogueResponse } from './http-catalogue.ts';
import { wishlistResponse } from './http-wishlist.ts';
import { reviewResponse } from './http-reviews.ts';
import { logisticsResponse } from './http-logistics.ts';
import { payoutsResponse } from './http-payouts.ts';
import { vendorPlansResponse } from './http-vendor-plans.ts';
import { requestMeta } from './policy-acceptance.ts';
import { logisticsEnabled } from './logistics.ts';
import { database, type Database } from './database.ts';
import { config } from './config.ts';
import { identity, ApiError, fail } from './identity.ts';
const COOKIE = 'fendor_session';
function sessionCookie(req: Request) {
  return req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}
function cookie(value: string, secure: boolean, clear = false) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : 604800}${secure ? '; Secure' : ''}`;
}
type IdentitySettings = Omit<ReturnType<typeof config>, 'reviewMode'> & { reviewMode?: boolean };
export async function handleIdentity(req: Request, path: string[], dependencies?: {db: Database; settings: IdentitySettings}) {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  // Feature-flag probe used by the UI: answered before any database pool exists.
  if (req.method === 'GET' && path.length === 2 && path[0] === 'logistics' && path[1] === 'status') return Response.json({ enabled: logisticsEnabled() }, { headers });
  const ownedDatabase = dependencies ? undefined : database();
  try {
    const settings = dependencies?.settings ?? config();
    if (!['GET', 'POST'].includes(req.method)) fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    if (req.method === 'POST' && req.headers.get('origin') !== settings.origin) fail(403, 'INVALID_ORIGIN', 'Request origin is not allowed.');
    const db = dependencies?.db ?? ownedDatabase!;
    const service = identity(db, settings), secret = sessionCookie(req), key = path.join('/');
    if(req.method==='POST') await service.throttleWrites();
    const logisticsResult=await logisticsResponse(req,path,db,secret,headers,settings);
    if(logisticsResult)return logisticsResult;
    const payoutResult=await payoutsResponse(req,path,db,secret,headers,settings);
    if(payoutResult)return payoutResult;
    const planResult=await vendorPlansResponse(req,path,db,secret,headers,settings);
    if(planResult)return planResult;
    const chatResult=await chatResponse(req,path,db,secret,headers,settings);
    if(chatResult)return chatResult;
    const operationsResult=await operationsResponse(req,path,db,secret,headers,settings);
    if(operationsResult)return operationsResult;
    const orderResult=await orderResponse(req,path,db,secret,headers);
    if(orderResult) return orderResult;
    const reviewResult = await reviewResponse(req,path,db,secret,headers,settings);
    if(reviewResult) return reviewResult;
    const catalogueResult = await catalogueResponse(req,path,db,secret,headers,settings);
    if(catalogueResult) return catalogueResult;
    const wishlistResult = await wishlistResponse(req,path,db,secret,headers);
    if(wishlistResult) return wishlistResult;
    if (req.method === 'GET') {
      let data: unknown;
      if (key === 'auth/me') data = { user: await service.me(secret) };
      else if (key === 'vendor/application') data = { application: await service.application(secret) };
      else if (key === 'vendor/access') data = await service.vendorAccess(secret);
      else if (key === 'admin/vendor-applications') data = { applications: await service.applications(secret) };
      else fail(404, 'NOT_FOUND', 'Endpoint not found.');
      return Response.json(data, { headers });
    }
    const input = await body(req);
    const fields: Record<string, string[]> = {
      'auth/signup': ['email', 'password', 'fullName','accountType','acceptedTerms'], 'auth/login': ['email', 'password'], 'auth/logout': [],
      'auth/profile': ['dateOfBirth','phone'],
      'auth/resend-verification': ['email'], 'auth/forgot-password': ['email'],
      'auth/verify-email': ['token'], 'auth/reset-password': ['token', 'password'],
      'vendor/application': ['businessName', 'businessLocation', 'country', 'registrationNumber','accountType','acceptedTerms']
    };
    const reviewing = path.length === 4 && path[0] === 'admin' && path[1] === 'vendor-applications' && path[3] === 'review';
    const allowed = reviewing ? ['decision', 'note'] : fields[key];
    if (!allowed) fail(404, 'NOT_FOUND', 'Endpoint not found.');
    if (Object.keys(input).some(k => !allowed.includes(k))) fail(400, 'UNKNOWN_FIELD', 'Unexpected request fields.');
    let data: unknown, status = 200;
    switch (key) {
      case 'auth/signup': data = await service.signup(input, requestMeta(req)); status = 202; break;
      case 'auth/login': {
        const login = await service.login(input);
        if (secret) await service.logout(secret);
        headers.set('Set-Cookie', cookie(login.secret, settings.secure)); data = { user: login.user }; break;
      }
      case 'auth/logout': await service.logout(secret); headers.set('Set-Cookie', cookie('', settings.secure, true)); data = { message: 'Signed out.' }; break;
      case 'auth/profile': data={user:await service.saveProfile(secret,input)}; break;
      case 'auth/resend-verification': data = await service.requestEmail(input, 'verify'); status = 202; break;
      case 'auth/forgot-password': data = await service.requestEmail(input, 'reset'); status = 202; break;
      case 'auth/verify-email': data = await service.consume(input, 'verify'); break;
      case 'auth/reset-password': data = await service.consume(input, 'reset'); headers.set('Set-Cookie', cookie('', settings.secure, true)); break;
      case 'vendor/application': data = { application: await service.apply(secret, input, requestMeta(req)) }; status = 201; break;
      default: data = { application: await service.review(secret, path[2], input) };
    }
    return Response.json(data, { status, headers });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) headers.set('Retry-After', String(error.retryAfter??900));
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    }
    // Keep the client response intentionally generic, while preserving enough
    // server-side evidence to diagnose a protected deployment. Do not log
    // requests, SQL, tokens, or configuration values here.
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown non-Error exception';
    console.error(`Identity request failed: ${detail}`);
    return Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable.' } }, { status: 503, headers });
  } finally { if (ownedDatabase) await ownedDatabase.close(); }
}
