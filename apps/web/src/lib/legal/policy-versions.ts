// Which version of Fendora's public policies the website shows and records acceptances against.
//
// 'nov-2026' is the set live since 7 November 2026. 'dec-2026' is the Legal, Trust & Governance
// Review Pack v0.9 (14 Dec 2026), held back as a DRAFT: the founder must approve it (and counsel
// should review it) before it is published. Publishing is this one-line change to PUBLISHED_POLICY_SET;
// test/policies.test.ts refuses it while the draft text still contains reviewer notes or placeholders.

export type PolicySet = 'nov-2026' | 'dec-2026';
export const PUBLISHED_POLICY_SET: PolicySet = 'nov-2026';

export const POLICY_SETS: Record<PolicySet, { effective: string; terms: string; privacy: string; vendorTerms: string; status: string }> = {
  'nov-2026': { effective: '7 November 2026', terms: '2026-11-07', privacy: '2026-11-07', vendorTerms: '2026-11-07', status: 'Plain-language public beta version · Final legal review recommended before full commercial launch.' },
  // Effective date is filled in on the day the founder approves publication.
  'dec-2026': { effective: '[EFFECTIVE DATE ON PUBLICATION]', terms: '2026-12-v1.0', privacy: '2026-12-v1.0', vendorTerms: '2026-12-v1.0', status: 'Version 1.0.' },
};
export const currentPolicies = () => POLICY_SETS[PUBLISHED_POLICY_SET];

/** Words next to the sign-up and vendor-application checkboxes; stored with each acceptance. */
export const SIGNUP_CONSENT_TEXT = 'I agree to Fendora’s Terms and Privacy Notice.';
export const VENDOR_SIGNUP_CONSENT_TEXT = 'I agree to Fendora’s Terms, Privacy Notice and Vendor Agreement.';
export const VENDOR_APPLICATION_CONSENT_TEXT = 'I confirm I am authorised to act for this business, I agree to Fendora’s Terms and Vendor Agreement, and I understand that Fendora will review this application.';
