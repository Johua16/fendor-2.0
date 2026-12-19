// Vendor Premium plans (client side). See src/lib/server/vendor-plans.ts for the switches.
type ErrorEnvelope = { error?: { code?: string; message?: string } };
export class PlansError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
async function request<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json().catch(() => ({})) as T & ErrorEnvelope;
  if (!response.ok) throw new PlansError(response.status, value.error?.code ?? 'REQUEST_FAILED', value.error?.message ?? 'Fendora could not complete this request.');
  return value;
}
export type PlanBenefits = { featuredStore: boolean; prioritySupport: boolean; advancedAnalytics: boolean; staffAccounts: number; seasonalCampaigns: boolean };
export type Plan = { code: string; name: string; rank: number; monthlyKobo: string; yearlyKobo: string; summary: string; perks: string[]; benefits: PlanBenefits; active: boolean; version: number };
export type Entitlements = { plan: string; planName: string; endsAt: string | null; benefits: PlanBenefits };
export type VendorPlansView = { enabled: false } | {
  enabled: true; current: Entitlements; plans: Plan[];
  periods: { id: string; plan: string; name: string; startsAt: string; endsAt: string; source: 'payment' | 'admin_grant' }[];
  payments: { id: string; plan: string; name: string; months: number; amountKobo: string; status: string; createdAt: string }[];
};
export type AdminPlansView = { enabled: false } | {
  enabled: true; checkout: boolean; plans: Plan[]; vendors: { id: string; name: string }[];
  periods: { id: string; vendorId: string; vendor: string; plan: string; name: string; startsAt: string; endsAt: string; source: 'payment' | 'admin_grant'; note: string }[];
  payments: { id: string; vendor: string; plan: string; months: number; amountKobo: string; reference: string; status: string; createdAt: string }[];
};
export const vendorPlansView = () => request<VendorPlansView>('/api/vendor/plans');
export const startPlanCheckout = (planCode: string, months: number) => request<{ url: string; reference: string }>('/api/vendor/plans/checkout', { planCode, months });
export const adminPlansView = () => request<AdminPlansView>('/api/admin/plans');
export const savePlan = (code: string, input: { version: number; name: string; summary: string; perks: string[]; monthlyKobo: number; yearlyKobo: number; active: boolean }) => request<{ plan: Plan }>(`/api/admin/plans/${encodeURIComponent(code)}`, input);
export const grantPlan = (input: { vendorId: string; planCode: string; months: number; note: string }) => request<{ id: string; startsAt: string; endsAt: string }>('/api/admin/plans/grants', input);
export const cancelPlanPeriod = (id: string, reason: string) => request<{ cancelled: true }>(`/api/admin/plans/periods/${encodeURIComponent(id)}/cancel`, { reason });
export const naira = (kobo: string | number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number(kobo) / 100);
export const periodPrice = (plan: Plan, months: number) => months === 12 ? Number(plan.yearlyKobo) : Number(plan.monthlyKobo) * months;
export const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' });
