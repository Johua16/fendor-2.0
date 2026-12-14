'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveRefresh } from '../../lib/client/live';
import {
  AuthApiError, currentUser, CurrentUser, saveOnboardingProfile,
  resendVerification, submitVendorApplication, vendorApplication, VendorApplication,
} from '../../lib/client/auth';
import { DocumentUpload, uploadBusinessDocument } from '../../lib/client/onboarding';
import { payoutBanks, savePayoutAccount } from '../../lib/client/payouts';
import { Icon } from '../ui/icon';
import styles from './vendor-onboarding.module.css';

const places: Record<string, string[]> = {
  Abia: ['Umuahia', 'Aba'], Adamawa: ['Yola'], 'Akwa Ibom': ['Uyo'], Anambra: ['Awka', 'Onitsha'],
  Bauchi: ['Bauchi'], Bayelsa: ['Yenagoa'], Benue: ['Makurdi'], Borno: ['Maiduguri'],
  'Cross River': ['Calabar'], Delta: ['Asaba', 'Warri'], Ebonyi: ['Abakaliki'],
  Edo: ['Benin City'], Ekiti: ['Ado Ekiti'], Enugu: ['Enugu'],
  FCT: ['Abuja', 'Gwarinpa', 'Kubwa'], Gombe: ['Gombe'], Imo: ['Owerri'], Jigawa: ['Dutse'],
  Kaduna: ['Kaduna', 'Zaria'], Kano: ['Kano'], Katsina: ['Katsina'], Kebbi: ['Birnin Kebbi'],
  Kogi: ['Lokoja'], Kwara: ['Ilorin'], Lagos: ['Ikeja', 'Lekki', 'Victoria Island', 'Yaba'],
  Nasarawa: ['Lafia'], Niger: ['Minna'], Ogun: ['Abeokuta'], Ondo: ['Akure'],
  Osun: ['Osogbo'], Oyo: ['Ibadan'], Plateau: ['Jos'], Rivers: ['Port Harcourt'],
  Sokoto: ['Sokoto'], Taraba: ['Jalingo'], Yobe: ['Damaturu'], Zamfara: ['Gusau'],
};
const headings = [
  ['Choose your country', 'Tell us where your business operates.'],
  ['Set up your account', 'Add the contact details Fendora will use for marketplace operations.'],
  ['Confirm your details', 'Review your personal information before adding the business.'],
  ['Business details', 'Tell Fendora about the business you want us to verify.'],
  ['Business document', 'Upload an image of your registration document for separate review.'],
];

export function VendorOnboarding() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [application, setApplication] = useState<VendorApplication | null>(null);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [country, setCountry] = useState('NG');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<'individual' | 'company'>('individual');
  const [business, setBusiness] = useState('');
  const [rc, setRc] = useState('');
  const [state, setState] = useState('FCT');
  const [city, setCity] = useState('Abuja');
  const [address, setAddress] = useState('');
  const [terms, setTerms] = useState(false);
  const [document, setDocument] = useState<DocumentUpload | null>(null);
  const [documentName, setDocumentName] = useState('');
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState('');
  // Optional payout bank account. Shown only when Fendora's earnings ledger is switched on.
  const [banks, setBanks] = useState<{ code: string; name: string }[]>([]);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [bankNotice, setBankNotice] = useState('');

  useEffect(() => {
    Promise.all([currentUser(), vendorApplication()])
      .then(([account, existing]) => {
        setUser(account.user);
        setApplication(existing.application);
        setDob(account.user.dateOfBirth ?? '');
        setPhone(account.user.phone ?? '');
        if (existing.application) {
          setType(existing.application.account_type);
          setBusiness(existing.application.business_name);
          setRc(existing.application.registration_number);
          const parts = existing.application.business_location.split(',').map((part) => part.trim());
          setAddress(parts[0] ?? '');
          setCity(parts[1] ?? 'Abuja');
          setState(parts[2] ?? 'FCT');
        }
      })
      .catch((caught: unknown) => {
        if (caught instanceof AuthApiError && caught.status === 401) {
          window.location.href = '/login?reason=expired&next=/vendor/onboarding';
        } else setError(caught instanceof Error ? caught.message : 'Could not load onboarding.');
      })
      .finally(() => setLoading(false));
    payoutBanks().then((result) => setBanks(result.banks)).catch(() => setBanks([]));
  }, []);

  const cities = useMemo(() => places[state] ?? [], [state]);
  function next(event: FormEvent) {
    event.preventDefault();
    setError('');
    setStep((current) => Math.min(5, current + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function saveContact(event: FormEvent) {
    event.preventDefault();
    if (!user?.verified) {
      setError('Verify your email before continuing. Use the verification controls below.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await saveOnboardingProfile(dob, phone);
      setUser(result.user);
      setStep(3);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your details.');
    } finally { setBusy(false); }
  }
  async function requestVerification() {
    if (!user?.email) return;
    setVerificationBusy(true);
    setVerificationMessage('');
    setError('');
    try {
      const result = await resendVerification(user.email);
      setVerificationMessage(`${result.message} Check your inbox and spam folder.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not request a verification email.');
    } finally { setVerificationBusy(false); }
  }
  async function checkVerification() {
    setVerificationBusy(true);
    setVerificationMessage('');
    setError('');
    try {
      const result = await currentUser();
      setUser(result.user);
      if (result.user.verified) setVerificationMessage('✓ Email verified. You can continue your application.');
      else setVerificationMessage('Your email is not verified yet. Open the link in the verification email, then check again.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not check your verification status.');
    } finally { setVerificationBusy(false); }
  }
  async function upload(file: File) {
    setBusy(true);
    setError('');
    try {
      const result = await uploadBusinessDocument(file);
      setDocument(result);
      setDocumentName(file.name);
      localStorage.setItem('fendor-pending-vendor-document', result.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not upload the document.');
    } finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const bankParts = [bankCode, accountNumber, accountName].filter(Boolean).length;
    if (bankParts > 0 && bankParts < 3) { setError('Complete all three bank details, or leave them all empty and add them later.'); return; }
    if (accountNumber && !/^\d{10}$/.test(accountNumber)) { setError('Enter your 10-digit account number.'); return; }
    setBusy(true);
    setError('');
    try {
      await submitVendorApplication({
        accountType: type, businessName: business,
        businessLocation: [address, city, state].filter(Boolean).join(', '),
        country, registrationNumber: rc,
      });
      if (bankParts === 3) {
        // The application is already saved; a bank problem must not undo it.
        try {
          const saved = await savePayoutAccount({ bankCode, accountNumber, accountName });
          setBankNotice(`Bank account ${saved.bankName} ••••${saved.last4} saved. Fendora will verify it before your first payout.`);
        } catch (caught) {
          setBankNotice(`Your application was submitted, but your bank account was not saved${caught instanceof Error ? `: ${caught.message}` : '.'} Add it later in Settings → Getting paid.`);
        }
      }
      const result = await vendorApplication();
      setApplication(result.application);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit your application.');
    } finally { setBusy(false); }
  }

  if (loading) return <main className={styles.page}><div className={styles.loading} role="status"><i /><p>Preparing your Fendora application…</p></div></main>;
  if (application && !['draft', 'changes_requested'].includes(application.status)) return <Status application={application} refresh={setApplication} bankNotice={bankNotice} />;
  const [title, intro] = headings[step - 1];
  return <main className={styles.page}>
    <Image className={styles.ribbonTop} src="/images/onboarding/74583795-5c3f-4f99-bd29-e22e03973ebe" width={720} height={965} alt="" />
    <Image className={styles.ribbonBottom} src="/images/onboarding/f1af9ffc-3a90-4e5b-8855-a2ee994d3a59" width={320} height={320} alt="" />
    <header><Link href="/"><Image src="/icons/home/logo.svg" width={39} height={39} alt="" /><b>Fendora</b></Link><Link href="/account">Exit setup</Link></header>
    <section className={styles.card}>
      <div className={styles.progress} aria-label={`Step ${step} of 5`}>{[1, 2, 3, 4, 5].map((number) => <span key={number} className={number <= step ? styles.done : ''} />)}</div>
      <p className={styles.kicker}>VENDOR APPLICATION · STEP {step} OF 5</p>
      <h1>{title}</h1><p className={styles.intro}>{intro}</p><p className={styles.privacy}>Personal details are saved after step 2. Business details are saved when you submit for review; keep this page open until then.</p>
      {application?.status === 'changes_requested' && <div className={styles.note} role="status"><b>Changes requested</b><span>{application.review_note || 'Please update and resubmit your business details.'}</span></div>}
      {error && <div className={styles.error} role="alert">{error}</div>}
      {step === 1 && <form onSubmit={next}><label>Country<select value={country} onChange={(event) => setCountry(event.target.value)}><option value="NG">Nigeria</option></select><small>Fendora’s first vendor network currently operates in Nigeria.</small></label><button>Next</button></form>}
      {step === 2 && <form onSubmit={saveContact}>
        <label>Date of birth<input required type="date" value={dob} onChange={(event) => setDob(event.target.value)} /><small>You must be at least 18 to operate a vendor account.</small></label>
        <label>Email address<input readOnly value={user?.email ?? ''} /><small className={styles.verified}>{user?.verified ? '✓ Email verified' : 'Verify your email before uploading documents.'}</small></label>
        {!user?.verified && <div className={styles.verification}>
          <b>Email verification required</b>
          <p>We will send the verification link to the account email shown above. Open the link, return here and check your status.</p>
          <div className={styles.verificationActions}>
            <button type="button" disabled={verificationBusy} onClick={() => void requestVerification()}>{verificationBusy ? 'Please wait…' : 'Send verification email'}</button>
            <button type="button" disabled={verificationBusy} onClick={() => void checkVerification()}>I have verified — check again</button>
          </div>
          <Link href="/verify-email">Open the verification help page</Link>
          {verificationMessage && <span role="status">{verificationMessage}</span>}
        </div>}
        {user?.verified && verificationMessage && <div className={styles.success} role="status">{verificationMessage}</div>}
        <label>Phone number<input required inputMode="tel" autoComplete="tel" placeholder="0801 234 5678" value={phone} onChange={(event) => setPhone(event.target.value)} /><small>Used by Fendora operations. It is never shown to customers.</small></label>
        <Nav back={() => setStep(1)} busy={busy} disabled={!user?.verified} disabledLabel="Verify email to continue" />
      </form>}
      {step === 3 && <form onSubmit={next}><div className={styles.review}>
        <span><small>Full name</small><b>{user?.fullName}</b></span><span><small>Email</small><b>{user?.email}</b></span>
        <span><small>Date of birth</small><b>{dob}</b></span><span><small>Phone</small><b>{phone}</b></span>
      </div><p className={styles.privacy}>Fendora keeps vendor and customer contact details private. All order communication stays inside the platform.</p><Nav back={() => setStep(2)} /></form>}
      {step === 4 && <form onSubmit={next}>
        <fieldset><legend>Account type</legend><div className={styles.choice}>
          <label className={type === 'individual' ? styles.selected : ''}><input type="radio" name="type" checked={type === 'individual'} onChange={() => setType('individual')} />Individual</label>
          <label className={type === 'company' ? styles.selected : ''}><input type="radio" name="type" checked={type === 'company'} onChange={() => setType('company')} />Company</label>
        </div></fieldset>
        <label>Business name<input required minLength={2} value={business} onChange={(event) => setBusiness(event.target.value)} placeholder="Your trading or company name" /></label>
        <label>Business registration number<input required value={rc} onChange={(event) => setRc(event.target.value)} placeholder="Registration number" /><small>The current application service requires this number for all applicants.</small></label>
        <div className={styles.location}><label>State<select value={state} onChange={(event) => { const selected = event.target.value; setState(selected); setCity(places[selected][0]); }}>{Object.keys(places).map((item) => <option key={item}>{item}</option>)}</select></label><label>City<select value={city} onChange={(event) => setCity(event.target.value)}>{cities.map((item) => <option key={item}>{item}</option>)}</select></label></div>
        <p className={styles.privacy}>Pilot city options are limited. If your business city is missing, contact Fendora before submitting.</p>
        <label>Business address<input required minLength={5} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Street or area" /></label>
        <Nav back={() => setStep(3)} />
      </form>}
      {step === 5 && <form onSubmit={submit}>
        <label>Business document image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || !user?.verified} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} /><small>JPEG, PNG or WebP, up to 5 MB. Fendora reviews uploaded documents separately. An upload does not mean approval.</small></label>
        {!user?.verified && <p className={styles.privacy}>Verify your email before uploading a business document. <Link href="/verify-email">Request a new link</Link></p>}
        {document && <div className={styles.note} role="status"><b>{documentName} uploaded</b><span>Document status: pending review. Reference {document.id}.</span></div>}
        {banks.length > 0 && <fieldset className={styles.bank}>
          <legend>Bank account for payouts <span>(optional)</span></legend>
          <p className={styles.privacy}>Add the account Fendora should pay you into. You can skip this and add it later in Settings, but you cannot be paid until it is added and verified. It must be in your name or your business’s name. Fendora never asks for your PIN, password or OTP.</p>
          <label>Bank<select value={bankCode} onChange={(event) => setBankCode(event.target.value)}><option value="">Choose your bank</option>{banks.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}</select></label>
          <label>Account number<input inputMode="numeric" autoComplete="off" pattern="\d{10}" maxLength={10} placeholder="10 digits" value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, ''))} /></label>
          <label>Account name<input minLength={3} maxLength={120} placeholder="As shown by your bank" value={accountName} onChange={(event) => setAccountName(event.target.value)} /></label>
        </fieldset>}
        <p className={styles.privacy}>Your application will be submitted for review. The document upload is a separate review item and is not automatically attached to your application.</p>
        <label className={styles.terms}><input required type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} /><span>I confirm I am authorised to act for this business, I agree to Fendora’s <Link href="/policies/terms">Terms</Link> and <Link href="/policies/vendor-agreement">Vendor Agreement</Link>, and I understand that Fendora will review this application.</span></label>
        <Nav back={() => setStep(4)} busy={busy} final />
      </form>}
    </section>
  </main>;
}

function Nav({ back, busy = false, final = false, disabled = false, disabledLabel = 'Continue unavailable' }: { back: () => void; busy?: boolean; final?: boolean; disabled?: boolean; disabledLabel?: string }) {
  return <div className={styles.nav}><button type="button" onClick={back}>Back</button><button disabled={busy || disabled}>{busy ? 'Please wait…' : disabled ? disabledLabel : final ? 'Submit for review' : 'Next'}</button></div>;
}

const statusContent: Record<string, { title: string; detail: string; action: string; href: string }> = {
  submitted: { title: 'Application submitted', detail: 'Fendora has received your application. Our team will review your business details and notify you of a decision.', action: 'Browse marketplace while we review', href: '/shop' },
  under_review: { title: 'Application under review', detail: 'Our team is reviewing your business details. You do not need to submit again.', action: 'Browse marketplace while we review', href: '/shop' },
  approved: { title: 'Your application is approved', detail: 'Your vendor access is active. You can open your workspace and prepare your business profile.', action: 'Open vendor workspace', href: '/vendor' },
  rejected: { title: 'Application rejected', detail: 'This application cannot be resubmitted through the current service. Review the reason below and contact Fendora support if you need help.', action: 'Contact Fendora support', href: '/support' },
  suspended: { title: 'Vendor access suspended', detail: 'Your vendor workspace is unavailable while this suspension is active. Review the reason below and contact Fendora support.', action: 'Contact Fendora support', href: '/support' },
};
function Status({ application, refresh, bankNotice = '' }: { application: VendorApplication; refresh: (application: VendorApplication) => void; bankNotice?: string }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  async function checkStatus() {
    setChecking(true); setError('');
    try {
      const result = await vendorApplication();
      if (result.application) refresh(result.application);
      else setError('No application was returned. Contact Fendora support.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not refresh your application.'); }
    finally { setChecking(false); }
  }
  useLiveRefresh(checkStatus, ['submitted', 'under_review'].includes(application.status));
  const content = statusContent[application.status] ?? statusContent.submitted;
  return <main className={styles.page}><header><Link href="/"><Image src="/icons/home/logo.svg" width={39} height={39} alt="" /><b>Fendora</b></Link></header>
    <section className={`${styles.card} ${styles.status}`}><span aria-hidden="true"><Icon name={application.status === 'approved' ? 'check-circle' : application.status === 'rejected' || application.status === 'suspended' ? 'alert-triangle' : 'clock'} size={34}/></span>
      <p className={styles.kicker}>APPLICATION {application.status.replaceAll('_', ' ').toUpperCase()}</p><h1>{content.title}</h1><p>{content.detail}</p>
      {bankNotice && <div className={styles.note} role="status"><b>Payout bank account</b><span>{bankNotice}</span></div>}
      {application.review_note && <div className={styles.note}><b>Fendora review note</b><span>{application.review_note}</span></div>}
      {application.status !== 'approved' && <p>Your account is a vendor application. Selling access begins after Fendora approves your business.</p>}
      {error && <div className={styles.error} role="alert">{error}</div>}
      <button type="button" disabled={checking} onClick={checkStatus}>{checking ? 'Checking…' : 'Check application status'}</button>
      <Link href={content.href}>{content.action}</Link>
    </section>
  </main>;
}
