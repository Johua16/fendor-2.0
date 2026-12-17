export type PolicySection = { title: string; body: string; points?: string[]; after?: string };
export type PolicyText = { eyebrow: string; title: string; intro: string; sections: PolicySection[] };
