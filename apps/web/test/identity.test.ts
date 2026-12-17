import { currentPolicies } from '../src/lib/legal/policy-versions.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { deliverOne } from '../src/lib/server/mail.ts';
import { identity } from '../src/lib/server/identity.ts';
import { migrate } from '../src/lib/server/migrations.ts';
import { unseal, digest } from '../src/lib/server/security.ts';

test('database-backed identity and vendor lifecycle', async () => {
  const db = await testDatabase();
  let time = Date.now();
  const key = 'ab'.repeat(32);
  const api = identity(db, {origin:'http://localhost:3000',outboxKey:key,now:()=>time});
  const pass='A long secure passphrase!';
  async function link(address:string, purpose:string) {
    const rows=(await db.query<{payload:string}>('SELECT payload FROM email_outbox ORDER BY created_at DESC')).rows;
    for(const row of rows) {
      const mail=unseal(row.payload,key) as {to:string;purpose:string;url:string};
      if(mail.to===address && mail.purpose===purpose) return new URLSearchParams(new URL(mail.url).hash.slice(1)).get('token')!;
    }
    throw Error('Missing email');
  }
  try {
    await migrate(db,resolve('../../server/db'));
    await migrate(db,resolve('../../server/db'));
    await api.signup({email:'vendor@example.com',password:pass,fullName:'Vendor Test',accountType:'vendor',acceptedTerms:true});
    const vendor=await api.login({email:'vendor@example.com',password:pass});
    assert.deepEqual(vendor.user.roles,['customer']);
    const application={businessName:'Test Gifts',businessLocation:'Abuja, FCT, Nigeria',country:'NG',registrationNumber:'TEST-123',accountType:'company',acceptedTerms:true};
    await assert.rejects(api.apply(vendor.secret,application),{code:'EMAIL_UNVERIFIED'});
    const verify=await link('vendor@example.com','verify');
    await api.consume({token:verify},'verify');
    await assert.rejects(api.consume({token:verify},'verify'),{code:'INVALID_TOKEN'});
    const profile=await api.saveProfile(vendor.secret,{dateOfBirth:'1995-06-15',phone:'08012345678'});
    assert.equal(profile.onboardingIntent,'vendor');
    assert.equal(profile.phone,'+2348012345678');
    await assert.rejects(api.apply(vendor.secret,{...application,acceptedTerms:undefined}),{code:'TERMS_REQUIRED'});
    const submitted=await api.apply(vendor.secret,application);
    const accepted=(await db.query<{policy:string;version:string;source:string;acceptance_text:string}>("SELECT a.policy,a.version,a.source,a.acceptance_text FROM policy_acceptances a JOIN users u ON u.id=a.user_id WHERE u.email='vendor@example.com' ORDER BY a.source,a.policy")).rows;
    assert.deepEqual(accepted.map(a=>`${a.source}:${a.policy}:${a.version}`),(()=>{const v=currentPolicies();return [`signup:privacy:${v.privacy}`,`signup:terms:${v.terms}`,`signup:vendor_terms:${v.vendorTerms}`,`vendor_application:terms:${v.terms}`,`vendor_application:vendor_terms:${v.vendorTerms}`];})());
    assert.match(accepted[0].acceptance_text,/Vendor Agreement/);
    await assert.rejects(db.query("UPDATE policy_acceptances SET version='x'"),/append-only/);
    await assert.rejects(api.signup({email:'noterms@example.com',password:pass,fullName:'No Terms',accountType:'customer'}),{code:'TERMS_REQUIRED'});
    await assert.rejects(api.vendorAccess(vendor.secret),{code:'VENDOR_NOT_APPROVED'});
    await assert.rejects(api.review(vendor.secret,String(submitted.id),{decision:'approved',note:'Checked'}),{code:'FORBIDDEN'});
    await api.signup({email:'admin@example.com',password:pass,fullName:'Admin Test',accountType:'customer',acceptedTerms:true});
    await api.consume({token:await link('admin@example.com','verify')},'verify');
    const admin=await api.login({email:'admin@example.com',password:pass});
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[admin.user.id]);
    await api.review(admin.secret,String(submitted.id),{decision:'changes_requested',note:'Clarify location'});
    await api.apply(vendor.secret,application);
    const adminAlert=(await db.query<{title:string;message:string}>('SELECT title,message FROM notifications WHERE user_id=$1 AND title=$2',[admin.user.id,'Vendor application awaiting review'])).rows;
    assert.equal(adminAlert.length,1);
    assert.match(adminAlert[0].message,/needs a Fendora review/);
    await api.review(admin.secret,String(submitted.id),{decision:'approved',note:'Reviewed documents manually'});
    assert.equal((await api.vendorAccess(vendor.secret)).allowed,true);
    await assert.rejects(api.review(admin.secret,String(submitted.id),{decision:'approved',note:'Again'}),{code:'INVALID_STATE'});
    await api.review(admin.secret,String(submitted.id),{decision:'suspended',note:'Review required'});
    await assert.rejects(api.vendorAccess(vendor.secret),{code:'VENDOR_NOT_APPROVED'});
    assert.equal((await db.query('SELECT * FROM vendor_review_events')).rows.length,5);
    const stored=(await db.query<{token_hash:string}>('SELECT token_hash FROM sessions WHERE user_id=$1',[vendor.user.id])).rows[0];
    assert.equal(stored.token_hash,digest(vendor.secret));
    await api.requestEmail({email:'vendor@example.com'},'reset');
    const reset=await link('vendor@example.com','reset');
    await api.consume({token:reset,password:'A new secure passphrase!'},'reset');
    await assert.rejects(api.me(vendor.secret),{code:'UNAUTHENTICATED'});
    await assert.rejects(api.consume({token:reset,password:pass},'reset'),{code:'INVALID_TOKEN'});
    await assert.rejects(api.login({email:'vendor@example.com',password:pass}),{code:'INVALID_CREDENTIALS'});
    const fresh=await api.login({email:'vendor@example.com',password:'A new secure passphrase!'});
    const settings={origin:'http://localhost:3000',outboxKey:key,secure:false};
    const request=(origin:string,body:unknown)=>new Request('http://localhost:3000/api/auth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await handleIdentity(request('https://evil.example',{}),['auth','login'],{db,settings})).status,403);
    assert.equal((await handleIdentity(request(settings.origin,{email:'x@y.com',password:pass,role:'admin'}),['auth','signup'],{db,settings})).status,400);
    const response=await handleIdentity(request(settings.origin,{email:'vendor@example.com',password:'A new secure passphrase!'}),['auth','login'],{db,settings});
    assert.equal(response.status,200);
    assert.match(response.headers.get('set-cookie')!,/HttpOnly; SameSite=Lax/);
    assert.equal('secret' in await response.json(),false);
    assert.equal(await deliverOne(db,key,async()=>{throw Error('offline')},false),'failed');
    assert.equal(await deliverOne(db,key,async mail=>{assert.match(mail.text,/http:\/\/localhost/);},false), 'sent');
    assert.equal((await db.query("SELECT * FROM email_outbox WHERE sent_at IS NOT NULL AND payload='' ")).rows.length,1);
    time+=8*86400000;
    await assert.rejects(api.me(fresh.secret),{code:'UNAUTHENTICATED'});
  } finally {await db.close();}
});

test('private review signups are verified without queuing external email', async () => {
  const db = await testDatabase();
  const key = 'cd'.repeat(32);
  const api = identity(db, { origin: 'http://localhost:3000', outboxKey: key, reviewMode: true });
  try {
    await migrate(db, resolve('../../server/db'));
    const result = await api.signup({ email: 'reviewer@example.com', password: 'A long secure passphrase!', fullName: 'Review Tester', accountType: 'customer',acceptedTerms:true });
    assert.equal('reviewMode' in result && result.reviewMode, true);
    const login = await api.login({ email: 'reviewer@example.com', password: 'A long secure passphrase!' });
    assert.equal(login.user.verified, true);
    assert.equal((await db.query('SELECT * FROM email_outbox')).rows.length, 0);
  } finally { await db.close(); }
});

test('customer becoming a vendor retains application identity across sessions and approval changes', async () => {
  const db = await testDatabase();
  const api = identity(db, { origin: 'http://localhost:3000', outboxKey: 'ef'.repeat(32), reviewMode: true });
  const password = 'A long secure passphrase!';
  try {
    await migrate(db, resolve('../../server/db'));
    await api.signup({ email: 'transition@example.com', password, fullName: 'Transition Tester', accountType: 'customer',acceptedTerms:true });
    const applicant = await api.login({ email: 'transition@example.com', password });
    assert.equal(applicant.user.onboardingIntent, 'customer');
    await api.saveProfile(applicant.secret, { dateOfBirth: '1995-06-15', phone: '08012345678' });
    assert.equal((await api.me(applicant.secret)).onboardingIntent, 'vendor');
    assert.deepEqual((await api.me(applicant.secret)).roles, ['customer']);
    const application = await api.apply(applicant.secret, { businessName: 'Transition Gifts', businessLocation: 'Abuja, FCT, Nigeria', country: 'NG', registrationNumber: 'TEST-TRANSITION', accountType: 'company', acceptedTerms: true });
    // Existing accounts created before this fix can have customer intent and a vendor application.
    await db.query("UPDATE users SET onboarding_intent='customer' WHERE id=$1", [applicant.user.id]);
    assert.equal((await api.login({ email: 'transition@example.com', password })).user.onboardingIntent, 'vendor');
    assert.equal((await api.application(applicant.secret))?.status, 'submitted');
    await assert.rejects(api.vendorAccess(applicant.secret), { code: 'VENDOR_NOT_APPROVED' });
    await api.signup({ email: 'transition-admin@example.com', password, fullName: 'Transition Admin', accountType: 'customer',acceptedTerms:true });
    const admin = await api.login({ email: 'transition-admin@example.com', password });
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", [admin.user.id]);
    await api.review(admin.secret, String(application.id), { decision: 'approved', note: 'Checked for lifecycle test' });
    assert.equal((await api.me(applicant.secret)).roles.includes('vendor'), true);
    assert.equal((await api.vendorAccess(applicant.secret)).allowed, true);
    const updates = (await db.query<{ title: string; message: string }>('SELECT title,message FROM notifications WHERE user_id=$1', [applicant.user.id])).rows;
    assert.equal(updates.length, 1);
    assert.match(updates[0].message, /approved/);
    await api.review(admin.secret, String(application.id), { decision: 'suspended', note: 'Suspended for lifecycle test' });
    assert.equal((await api.me(applicant.secret)).onboardingIntent, 'vendor');
    assert.equal((await api.me(applicant.secret)).roles.includes('vendor'), false);
    await assert.rejects(api.vendorAccess(applicant.secret), { code: 'VENDOR_NOT_APPROVED' });
    assert.equal((await db.query('SELECT id FROM notifications WHERE user_id=$1', [applicant.user.id])).rows.length, 2);
    const mail = (await db.query<{payload:string}>('SELECT payload FROM email_outbox')).rows.map(row => unseal(row.payload, 'ef'.repeat(32)) as {text:string});
    assert.equal(mail.length, 2);
    assert.ok(mail.every(item => item.text.includes('/vendor/onboarding') && !item.text.includes('/account/notifications')));
    // Admin reinstates the suspended vendor: role and access return, the vendor is told, and the change is audited.
    await assert.rejects(api.review(admin.secret, String(application.id), { decision: 'suspended', note: 'Already suspended' }), { code: 'INVALID_STATE' });
    assert.deepEqual(await api.review(admin.secret, String(application.id), { decision: 'approved', note: 'Issue resolved, access restored' }), { id: application.id, status: 'approved', reinstated: true });
    assert.equal((await api.me(applicant.secret)).roles.includes('vendor'), true);
    assert.equal((await api.vendorAccess(applicant.secret)).allowed, true);
    const back = (await db.query<{ title: string }>('SELECT title FROM notifications WHERE user_id=$1 ORDER BY created_at', [applicant.user.id])).rows;
    assert.equal(back.length, 3);
    assert.ok(back.some(n => /access is back/.test(n.title)));
    const audit = (await db.query<{ from_status: string; to_status: string; note: string; actor_id: string }>("SELECT from_status,to_status,note,actor_id FROM vendor_review_events WHERE application_id=$1 AND from_status='suspended'", [application.id])).rows;
    assert.deepEqual(audit, [{ from_status: 'suspended', to_status: 'approved', note: 'Issue resolved, access restored', actor_id: admin.user.id }]);
    await assert.rejects(api.review(admin.secret, String(application.id), { decision: 'approved', note: 'Twice' }), { code: 'INVALID_STATE' });
  } finally { await db.close(); }
});

test('verification email requests enforce cooldown, hourly limits and keep only the newest unsent link', async () => {
  const db=await testDatabase();
  let time=Date.now();
  const key='12'.repeat(32),address='cooldown@examplecompany.com';
  const api=identity(db,{origin:'https://fendoraworld.com',outboxKey:key,now:()=>time});
  try {
    await migrate(db,resolve('../../server/db'));
    await api.signup({email:address,password:'A long secure passphrase!',fullName:'Cooldown Tester',accountType:'vendor',acceptedTerms:true});
    await assert.rejects(api.requestEmail({email:address},'verify'),(error:unknown)=>error instanceof Error && 'retryAfter' in error && Number(error.retryAfter)===60);
    time+=60_000;
    await api.requestEmail({email:address},'verify');
    const queued=(await db.query<{id:string;payload:string}>('SELECT id,payload FROM email_outbox WHERE sent_at IS NULL')).rows;
    assert.equal(queued.length,1);
    const stableOutboxId=queued[0].id;
    const payload=unseal(queued[0].payload,key) as {url:string};
    assert.match(payload.url,/^https:\/\/fendoraworld\.com\/verify-email#token=/);
    for(let request=0;request<3;request++){
      time+=60_000;
      await api.requestEmail({email:address},'verify');
      const current=(await db.query<{id:string}>('SELECT id FROM email_outbox WHERE sent_at IS NULL')).rows;
      assert.deepEqual(current.map(row=>row.id),[stableOutboxId]);
    }
    time+=60_000;
    await assert.rejects(api.requestEmail({email:address},'verify'),(error:unknown)=>error instanceof Error && 'retryAfter' in error && Number(error.retryAfter)>0);
  } finally {await db.close();}
});
