import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { token, digest, hashPassword, checkPassword, seal } from './security.ts';
import { notify, notifyAdmins } from './notifications.ts';
import { recordPolicyAcceptance, type AcceptanceMeta } from './policy-acceptance.ts';
import { SIGNUP_CONSENT_TEXT, VENDOR_APPLICATION_CONSENT_TEXT, VENDOR_SIGNUP_CONSENT_TEXT } from '../legal/policy-versions.ts';
export class ApiError extends Error {
  status: number; code: string; retryAfter?: number;
  constructor(status: number, code: string, message: string, retryAfter?:number) { super(message); this.status = status; this.code = code; this.retryAfter=retryAfter; }
}
export function fail(status: number, code: string, message: string): never { throw new ApiError(status, code, message); }
export function text(value: unknown, field: string, min = 1, max = 200): string {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) fail(400, 'INVALID_INPUT', `Check ${field}.`);
  return value.trim();
}
export function email(value: unknown) {
  const result = text(value, 'email', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail(400, 'INVALID_INPUT', 'Check email.');
  return result;
}
function password(value: unknown) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) fail(400, 'INVALID_INPUT', 'Use a password of 12–128 characters.');
  return value;
}
export type User = { id: string; email: string; fullName: string; verified: boolean; roles: string[]; onboardingIntent: 'customer'|'vendor'; dateOfBirth: string|null; phone: string|null };
type Config = { origin: string; outboxKey: string; reviewMode?: boolean; now?: () => number };
const generic = { message: 'If eligible, Fendora has queued an email. It should arrive shortly; check Spam if it is not in your inbox after a few minutes.' };
export function identity(db: Database, config: Config) {
  const now = config.now ?? Date.now;
  const instant = () => new Date(now());
  async function limit(bucket: string, max = 5, windowMs=15*60_000, message='Too many attempts. Try again later.') {
    const result = await db.query<{ count: number; expires_at:Date }>(`INSERT INTO auth_limits(bucket,count,expires_at) VALUES($1,1,$2)
      ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN auth_limits.expires_at <= $3 THEN 1 ELSE auth_limits.count+1 END,
      expires_at=CASE WHEN auth_limits.expires_at <= $3 THEN $2 ELSE auth_limits.expires_at END RETURNING count,expires_at`,
      [digest(bucket), new Date(now() + windowMs), instant()]);
    if (result.rows[0].count > max) {
      const retryAfter=Math.max(1,Math.ceil((new Date(result.rows[0].expires_at).valueOf()-now())/1000));
      throw new ApiError(429,'RATE_LIMITED',message,retryAfter);
    }
  }
  async function emailLimits(address:string,purpose:'verify'|'reset') {
    await limit(`email-cooldown:${purpose}:${address}`,1,60_000,'Please wait 60 seconds before requesting another email.');
    await limit(`email-hourly:${purpose}:${address}`,5,60*60_000,'Too many email requests. Try again in one hour.');
  }
  function identityOutboxId(userId:string,purpose:'verify'|'reset') {
    const hash=digest(`identity-email:${purpose}:${userId}`).slice(0,32).split('');
    hash[12]='5';
    hash[16]=((Number.parseInt(hash[16],16)&3)|8).toString(16);
    const value=hash.join('');
    return `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`;
  }
  async function queue(tx: Sql, userId: string, address: string, purpose: 'verify' | 'reset') {
    const secret = token();
    await tx.query('DELETE FROM identity_tokens WHERE user_id=$1 AND purpose=$2', [userId, purpose]);
    await tx.query('INSERT INTO identity_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,$3,$4)',
      [digest(secret), userId, purpose, new Date(now() + (purpose === 'verify' ? 24 : 1) * 3600_000)]);
    const pathname = purpose === 'verify' ? '/verify-email' : '/reset-password';
    // Fragment avoids leaking tokens in request logs. Frontend reads it and POSTs the token.
    const url = `${config.origin}${pathname}#token=${secret}`;
    // Each account/purpose has one stable outbox row. Resends replace only
    // that row in constant time, without scanning or locking unrelated mail.
    await tx.query(`INSERT INTO email_outbox(id,payload,priority) VALUES($1,$2,100)
      ON CONFLICT(id) DO UPDATE SET payload=$2,priority=100,created_at=now(),sent_at=NULL,attempts=0,next_attempt_at=now(),provider=NULL,provider_message_id=NULL,provider_status=NULL,provider_status_at=NULL,last_error_code=NULL`,
      [identityOutboxId(userId,purpose),seal({to:address,purpose,url},config.outboxKey)]);
  }
  async function userFor(tx: Sql, id: string): Promise<User> {
    const u = (await tx.query<{ id: string; email: string; full_name: string; email_verified_at: Date | null; onboarding_intent:'customer'|'vendor'; date_of_birth:string|null; phone_e164:string|null }>(`SELECT id,email,full_name,email_verified_at,CASE WHEN EXISTS (SELECT 1 FROM vendor_applications WHERE user_id=users.id) THEN 'vendor' ELSE onboarding_intent END AS onboarding_intent,date_of_birth,phone_e164 FROM users WHERE id=$1`, [id])).rows[0];
    if (!u) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const roles = (await tx.query<{ role: string }>('SELECT role FROM user_roles WHERE user_id=$1 ORDER BY role', [id])).rows.map(r => r.role);
    return { id: u.id, email: u.email, fullName: u.full_name, verified: !!u.email_verified_at, roles, onboardingIntent:u.onboarding_intent, dateOfBirth:u.date_of_birth ? String(u.date_of_birth).slice(0,10) : null, phone:u.phone_e164 };
  }
  async function session(tx: Sql, secret?: string): Promise<User> {
    if (!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret)) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    const row = (await tx.query<{ user_id: string }>('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2', [digest(secret), instant()])).rows[0];
    if (!row) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
    return userFor(tx, row.user_id);
  }
  function verified(u: User) { if (!u.verified) fail(403, 'EMAIL_UNVERIFIED', 'Verify your email first.'); }
  function admin(u: User) { verified(u); if (!u.roles.includes('admin')) fail(403, 'FORBIDDEN', 'Administrator access required.'); }
  return {
    throttleWrites: () => limit('account-writes-global', 1000),
    async signup(input: Record<string, unknown>, meta: AcceptanceMeta = {}) {
      const address = email(input.email), pass = password(input.password), name = text(input.fullName, 'full name', 2, 100);
      const intent = input.accountType === 'vendor' ? 'vendor' : input.accountType === 'customer' ? 'customer' : fail(400,'INVALID_INPUT','Choose customer or vendor.');
      if (input.acceptedTerms !== true) fail(400, 'TERMS_REQUIRED', 'Tick the box to agree to Fendora’s Terms and Privacy Notice.');
      await emailLimits(address,'verify'); const encoded = await hashPassword(pass);
      await db.transaction(async tx => {
        const id = randomUUID();
        const result = await tx.query<{ id: string }>('INSERT INTO users(id,email,password_hash,full_name,onboarding_intent,email_verified_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(email) DO NOTHING RETURNING id', [id, address, encoded, name, intent, config.reviewMode ? instant() : null]);
        if (!result.rows.length) return;
        await tx.query("INSERT INTO user_roles(user_id,role) VALUES($1,'customer')", [id]);
        await recordPolicyAcceptance(tx, id, intent === 'vendor' ? ['terms', 'privacy', 'vendor_terms'] : ['terms', 'privacy'], 'signup', intent === 'vendor' ? VENDOR_SIGNUP_CONSENT_TEXT : SIGNUP_CONSENT_TEXT, meta);
        if (!config.reviewMode) await queue(tx, id, address, 'verify');
      });
      return config.reviewMode
        ? { message: 'Your private-review account is ready. Sign in to continue.', reviewMode: true }
        : generic;
    },
    async login(input: Record<string, unknown>) {
      const address = email(input.email);
      if (typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 128) fail(400, 'INVALID_INPUT', 'Check password.');
      const pass = input.password;
      await limit(`login:${address}`, 10);
      const row = (await db.query<{ id: string; password_hash: string }>('SELECT id,password_hash FROM users WHERE email=$1', [address])).rows[0];
      // Same expensive password work for an unknown account, with a fixed dummy hash.
      const ok = await checkPassword(pass, row?.password_hash ?? `scrypt$00000000000000000000000000000000$${'0'.repeat(128)}`);
      if (!row || !ok) fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      const secret = token();
      const user = await db.transaction(async tx => {
        // Serialize password reset and session issuance for this user.
        const current = (await tx.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE', [row.id])).rows[0];
        if (current.password_hash !== row.password_hash) fail(401, 'INVALID_CREDENTIALS', 'Please sign in again.');
        await tx.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)', [digest(secret), row.id, new Date(now() + 7 * 86400_000)]);
        return userFor(tx, row.id);
      }); return { secret, user };
    },
    me: (secret?: string) => session(db, secret),
    async saveProfile(secret: string|undefined, input: Record<string,unknown>) {
      const dob=text(input.dateOfBirth,'date of birth',10,10), phone=text(input.phone,'phone number',11,18).replace(/[\s()-]/g,'');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(dob)) fail(400,'INVALID_INPUT','Choose a valid date of birth.');
      const birthday=new Date(`${dob}T00:00:00Z`); if(Number.isNaN(birthday.valueOf()) || birthday > new Date(now()-18*365.2425*86400000)) fail(400,'AGE_REQUIRED','Vendors must be at least 18 years old.');
      const normalised=phone.startsWith('0')?`+234${phone.slice(1)}`:phone; if(!/^\+234[789]\d{9}$/.test(normalised)) fail(400,'INVALID_INPUT','Enter a valid Nigerian phone number.');
      return db.transaction(async tx=>{const u=await session(tx,secret);verified(u);await tx.query("UPDATE users SET date_of_birth=$2,phone_e164=$3,onboarding_intent='vendor' WHERE id=$1",[u.id,dob,normalised]);return userFor(tx,u.id);});
    },
    async logout(secret?: string) { if (secret) await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(secret)]); },
    async requestEmail(input: Record<string, unknown>, purpose: 'verify' | 'reset') {
      const address = email(input.email); await emailLimits(address,purpose);
      await db.transaction(async tx => {
        const row = (await tx.query<{ id: string; email_verified_at: Date | null }>('SELECT id,email_verified_at FROM users WHERE email=$1 FOR UPDATE', [address])).rows[0];
        if (row && (purpose === 'reset' || !row.email_verified_at)) await queue(tx, row.id, address, purpose);
      }); return generic;
    },
    async consume(input: Record<string, unknown>, purpose: 'verify' | 'reset') {
      const secret = text(input.token, 'token', 43, 43);
      await limit(`token:${digest(secret)}`);
      const encoded = purpose === 'reset' ? await hashPassword(password(input.password)) : undefined;
      await db.transaction(async tx => {
        const row = (await tx.query<{ user_id: string }>('DELETE FROM identity_tokens WHERE token_hash=$1 AND purpose=$2 AND expires_at>$3 RETURNING user_id', [digest(secret), purpose, instant()])).rows[0];
        if (!row) fail(400, 'INVALID_TOKEN', 'This link is invalid or expired. Request a new one.');
        if (purpose === 'verify') await tx.query('UPDATE users SET email_verified_at=$2 WHERE id=$1', [row.user_id, instant()]);
        else {
          await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1', [row.user_id, encoded]);
          await tx.query('DELETE FROM sessions WHERE user_id=$1', [row.user_id]);
        }
      }); return { message: purpose === 'verify' ? 'Email verified. Sign in to continue.' : 'Password updated. Sign in again.' };
    },
    async apply(secret: string | undefined, input: Record<string, unknown>, meta: AcceptanceMeta = {}) {
      if (input.acceptedTerms !== true) fail(400, 'TERMS_REQUIRED', 'Tick the box to agree to the Terms and Vendor Agreement.');
      const businessName = text(input.businessName, 'business name', 2, 160), location = text(input.businessLocation, 'business location', 5, 500);
      const accountType=text(input.accountType,'account type',7,10); if(!['company','individual'].includes(accountType)) fail(400,'INVALID_INPUT','Choose a business type.');
      const country = text(input.country, 'country', 2, 2).toUpperCase();
      if (country !== 'NG') fail(400, 'UNSUPPORTED_COUNTRY', 'Vendor onboarding currently supports Nigeria.');
      const registration = text(input.registrationNumber, 'registration number', 1, 80);
      return db.transaction(async tx => {
        const u = await session(tx, secret); verified(u);
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [u.id]);
        const old = (await tx.query<{ id: string; status: string }>('SELECT id,status FROM vendor_applications WHERE user_id=$1', [u.id])).rows[0];
        if (old && !['draft', 'changes_requested'].includes(old.status)) fail(409, 'APPLICATION_EXISTS', 'Your existing application cannot be resubmitted in its current state.');
        const id = old?.id ?? randomUUID();
        if(!u.dateOfBirth || !u.phone) fail(409,'PROFILE_INCOMPLETE','Complete your personal details first.');
        const row = (await tx.query(`INSERT INTO vendor_applications(id,user_id,business_name,business_location,country,registration_number,account_type,status)
          VALUES($1,$2,$3,$4,$5,$6,$7,'submitted') ON CONFLICT(user_id) DO UPDATE SET business_name=$3,business_location=$4,country=$5,registration_number=$6,account_type=$7,status='submitted',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL RETURNING id,status`, [id, u.id, businessName, location, country, registration,accountType])).rows[0];
        await tx.query("UPDATE users SET onboarding_intent='vendor' WHERE id=$1", [u.id]);
        await recordPolicyAcceptance(tx, u.id, ['terms', 'vendor_terms'], 'vendor_application', VENDOR_APPLICATION_CONSENT_TEXT, meta);
        const eventId = randomUUID();
        await tx.query('INSERT INTO vendor_review_events(id,application_id,actor_id,from_status,to_status,note) VALUES($1,$2,$3,$4,$5,$6)', [eventId, id, u.id, old?.status ?? 'draft', 'submitted', 'Application submitted']);
        await notifyAdmins(tx, `vendor-application:${eventId}`, 'Vendor application awaiting review', `Vendor application ${id} has been submitted and needs a Fendora review.`, config.outboxKey, config.origin, '/admin/vendors');
        return row;
      });
    },
    async application(secret?: string) {
      const u = await session(db, secret);
      return (await db.query('SELECT id,business_name,business_location,country,registration_number,account_type,status,review_note FROM vendor_applications WHERE user_id=$1', [u.id])).rows[0] ?? null;
    },
    async vendorAccess(secret?: string) {
      const u = await session(db, secret); verified(u);
      const row = (await db.query<{ status: string }>('SELECT status FROM vendor_applications WHERE user_id=$1', [u.id])).rows[0];
      if (!u.roles.includes('vendor') || row?.status !== 'approved') fail(403, 'VENDOR_NOT_APPROVED', 'Approved vendor access required.');
      return { allowed: true, userId: u.id };
    },
    async applications(secret?: string) {
      admin(await session(db, secret));
      // The pickup address stays sealed: this only says whether one is saved. The sign-up phone is included
      // only for approved vendors without one, so Fendora can call them for it.
      return (await db.query(`SELECT a.id,a.user_id,a.business_name,a.business_location,a.country,a.registration_number,a.account_type,a.review_note,a.status,a.created_at,
          (p.user_id IS NOT NULL) AS pickup_saved,area.area AS pickup_area,
          (SELECT count(*)::int FROM products pr WHERE pr.vendor_user_id=a.user_id AND pr.status='approved') AS live_products,
          CASE WHEN a.status='approved' AND p.user_id IS NULL THEN u.phone_e164 END AS contact_phone
        FROM vendor_applications a JOIN users u ON u.id=a.user_id
        LEFT JOIN vendor_profiles p ON p.user_id=a.user_id
        LEFT JOIN vendor_pickup_areas area ON area.vendor_user_id=a.user_id
        ORDER BY a.created_at DESC LIMIT 100`)).rows;
    },
    async review(secret: string | undefined, id: string, input: Record<string, unknown>) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) fail(400, 'INVALID_INPUT', 'Invalid application ID.');
      const decision = text(input.decision, 'decision'), note = text(input.note, 'review note', 1, 1000);
      if (!['approved', 'rejected', 'changes_requested', 'suspended'].includes(decision)) fail(400, 'INVALID_INPUT', 'Invalid decision.');
      return db.transaction(async tx => {
        const u = await session(tx, secret); admin(u);
        const old = (await tx.query<{ user_id: string; status: string }>('SELECT user_id,status FROM vendor_applications WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!old) fail(404, 'NOT_FOUND', 'Application not found.');
        if (u.id === old.user_id) fail(403, 'SELF_REVIEW', 'You cannot review your own application.');
        // A suspended vendor can be reinstated (suspended -> approved); every change is logged in vendor_review_events.
        const reinstating = decision === 'approved' && old.status === 'suspended';
        const valid = decision === 'suspended' ? old.status === 'approved' : old.status === 'submitted' || reinstating;
        if (!valid) fail(409, 'INVALID_STATE', 'This decision is not allowed in the current state.');
        await tx.query('UPDATE vendor_applications SET status=$2,reviewed_by=$3,reviewed_at=$4,review_note=$5 WHERE id=$1', [id, decision, u.id, instant(), note]);
        if (decision === 'approved') await tx.query("INSERT INTO user_roles(user_id,role) VALUES($1,'vendor') ON CONFLICT DO NOTHING", [old.user_id]);
        else await tx.query("DELETE FROM user_roles WHERE user_id=$1 AND role='vendor'", [old.user_id]);
        const eventId = randomUUID();
        await tx.query('INSERT INTO vendor_review_events(id,application_id,actor_id,from_status,to_status,note) VALUES($1,$2,$3,$4,$5,$6)', [eventId, id, u.id, old.status, decision, note]);
        if (reinstating) await notify(tx, old.user_id, `vendor-review:${eventId}`, 'Your Fendora vendor access is back', 'Fendora has lifted the suspension on your store. You can sign in to your vendor workspace, manage products and receive orders again.', config.outboxKey, config.origin, true, '/vendor');
        else await notify(tx, old.user_id, `vendor-review:${eventId}`, 'Fendora vendor application update', `Your vendor application is ${decision.replaceAll('_', ' ')}. Open Vendor onboarding in Fendora for the decision and next steps.`, config.outboxKey, config.origin, true, '/vendor/onboarding');
        if (decision === 'approved' && !reinstating && process.env.PAYOUT_LEDGER_ENABLED === 'true') {
          // Reminder: a vendor who skipped the bank step while registering cannot be paid until they add one.
          const hasBank = (await tx.query("SELECT 1 FROM vendor_payout_accounts WHERE vendor_id=$1 AND status IN ('pending_verification','verified')", [old.user_id])).rows.length;
          if (!hasBank) await notify(tx, old.user_id, `payout-bank-reminder:${old.user_id}`, 'Add your bank account to get paid', 'Your store is approved. Add the bank account Fendora should pay you into in Settings → Getting paid. You are paid after each gift is delivered and the delivery is confirmed.', config.outboxKey, config.origin, true, '/vendor/settings#getting-paid');
        }
        return { id, status: decision, reinstated: reinstating };
      });
    }
  };
}
