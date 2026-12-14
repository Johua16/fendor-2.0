// Shared chat rules for the browser and the server (founder requests 2026-12-14).
// - Customers and vendors get ready-made quick replies, like ride-hailing chats.
// - Neither side may share a phone number in any form: digits ("0803…", "+234…"), words ("zero eight
//   zero…"), a mix ("zero 8 0 three…"), spaced letters ("z e r o"), Roman numerals ("O VIII O") or
//   Nigerian-language number words. Such messages are refused, never stored, and repeat attempts are
//   flagged to Fendora.
// - Customers can otherwise type freely: quantities, prices (₦25,000), dates and times still work.
// - Vendors type letters only: any number character at all is refused.

export const CUSTOMER_QUICK_REPLIES = [
  'Is this available?',
  'Can you deliver in Abuja on my chosen date?',
  'Can you add a gift note or special wrapping?',
  'Can this be customised?',
  'What sizes, colours or flavours do you have?',
  'What is in the package?',
  'Thank you!',
] as const;

export const VENDOR_QUICK_REPLIES = [
  'Hello! Thanks for your message. How can we help?',
  'Yes, it is available. Tap “Request to order” and we will confirm stock straight away.',
  'Sorry, this item is out of stock right now. Tap “Notify me” on the product page and Fendora will tell you when it is back.',
  'Yes, we can customise it. Add the details in your order request.',
  'Yes, we can add a gift note and special wrapping.',
  'Yes, we can deliver on your chosen date. Fendora confirms the delivery fee before you pay.',
  'The price on the product page is the current price. Delivery and packaging are added at checkout.',
  'Let me check and get back to you shortly.',
  'Please keep payment on Fendora checkout so your order stays protected.',
  'Thank you for shopping with us!',
] as const;

export type ChatRuleCode = 'CONTACT_NOT_ALLOWED' | 'NUMBERS_NOT_ALLOWED';
export type ChatRuleProblem = { code: ChatRuleCode; message: string };

const PHONE_MESSAGE = 'Phone numbers can’t be shared in Fendora chat, in digits or in words. Keep the conversation and payment on Fendora so you stay protected.';
const VENDOR_DIGITS_MESSAGE = 'Stores can’t send numbers in chat. Write in words, or pick a quick reply. Prices and delivery fees are shown on Fendora.';

// Unicode "number" characters: 0-9 in every script, fullwidth and maths digits, superscripts, circled
// numbers, fractions and Roman numeral characters such as Ⅷ.
const NUMBER_CHARACTER = /\p{N}/u;

// Words that stand for a single digit. English plus Yoruba, Hausa, Igbo and Pidgin spellings; accents are
// stripped before matching. "o"/"oh" count as zero only next to other digits.
const DIGIT_WORDS: Record<string, number> = Object.fromEntries([
  [0, 'zero nil nought naught oh o ziro odo sifiri efu'],
  [1, 'one won wan ookan okan kan daya otu'],
  [2, 'two too tu eeji eji meji biyu abuo'],
  [3, 'three tree tri eeta eta meta uku ato'],
  [4, 'four for foor fo eerin erin merin hudu ano'],
  [5, 'five fife faiv aarun arun marun biyar ise'],
  [6, 'six sics siks eefa efa mefa shida isii'],
  [7, 'seven sevin sevn eeje eje meje bakwai asaa'],
  [8, 'eight ate eit eejo ejo mejo takwas asato'],
  [9, 'nine nain eesan esan mesan tara itoolu'],
].flatMap(([digit, words]) => (words as string).split(' ').map(word => [word, digit as number])));
// Larger number words still carry digits ("seventy", "hundred").
const MULTI_DIGIT_WORDS: Record<string, number> = Object.fromEntries(
  'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').map(w => [w, 2])
    .concat([['hundred', 2], ['thousand', 3], ['million', 6]]));
const REPEATERS: Record<string, number> = { double: 1, triple: 2 };
// Short connecting words people put between spelled digits; they do not break a run.
const FILLERS = new Set(['and', 'then', 'plus', 'dash', 'space', 'comma', 'dot', 'point']);
// Words that look like digit words but are common English; they count only inside a run of real digits.
const WEAK = new Set(['o', 'oh', 'too', 'for', 'fo', 'won', 'ate', 'tree', 'kan', 'tara', 'ise', 'ano', 'otu', 'uku', 'odo', 'eta', 'erin', 'tu']);
const ROMAN = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

/** Five or more digits in one run reads as (part of) a phone number (Nigerian numbers have 11). Vendors,
 *  who cannot type digits anyway, are held to four spelled-out digits. */
const RUN_DIGITS = 5, VENDOR_RUN_DIGITS = 4;
/** A run that starts with zero ("070", "zero seven zero", "+234") is a phone prefix from 3 digits. */
const PREFIX_DIGITS = 3;

// Customer text that is plainly not a phone number: money, dates and times.
const ALLOWED_NUMBERS = [
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g,
  /\b\d{1,2}:\d{2}(?:\s?[ap]m)?\b/gi,
  /(?:₦|\bngn|\bnaira|\bn)\s?\d[\d,.]*\s?(?:k|m)?\b/gi,
  /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g,
  /\b\d[\d,.]*\s?(?:k|naira|kobo)\b/gi,
  /\b(?:19|20)\d{2}\b/g, // a year
];

type Token = { kind: 'digits'; value: string; digits: number; zero: boolean; weak: boolean; numeric?: boolean; repeat?: boolean } | { kind: 'word' } | { kind: 'filler' } | { kind: 'plus' };

function tokens(input: string): Token[] {
  const text = input.normalize('NFKD').replace(/\p{M}/gu, '');
  const raw = text.match(/\p{L}+|\p{Nd}+|\+/gu) ?? [];
  // Join letters typed one at a time ("z e r o") back into words.
  const joined: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (/^\p{L}$/u.test(raw[i]) && /^\p{L}$/u.test(raw[i + 1] ?? '') && /^\p{L}$/u.test(raw[i + 2] ?? '')) {
      let word = '';
      while (i < raw.length && /^\p{L}$/u.test(raw[i])) word += raw[i++];
      i--;
      joined.push(word);
    } else joined.push(raw[i]);
  }
  return joined.map((piece): Token => {
    if (piece === '+') return { kind: 'plus' };
    if (/^\p{Nd}+$/u.test(piece)) return { kind: 'digits', value: piece, digits: piece.length, zero: Number(piece.normalize('NFKC')[0]) === 0, weak: false, numeric: true };
    const lower = piece.toLowerCase();
    if (lower in DIGIT_WORDS) return { kind: 'digits', value: lower, digits: 1, zero: DIGIT_WORDS[lower] === 0, weak: WEAK.has(lower) };
    if (lower in MULTI_DIGIT_WORDS) return { kind: 'digits', value: lower, digits: MULTI_DIGIT_WORDS[lower], zero: false, weak: false };
    if (lower in REPEATERS) return { kind: 'digits', value: lower, digits: REPEATERS[lower], zero: false, weak: true, repeat: true };
    if (FILLERS.has(lower)) return { kind: 'filler' };
    if (piece === piece.toUpperCase() && ROMAN.test(piece) && piece.length > 0) return { kind: 'digits', value: piece, digits: 1, zero: false, weak: piece.length === 1 };
    return { kind: 'word' };
  });
}

/** True when the text contains something that reads as a phone number, in any spelling. */
export function looksLikePhoneNumber(input: string, allowEverydayNumbers = true): boolean {
  const runDigits = allowEverydayNumbers ? RUN_DIGITS : VENDOR_RUN_DIGITS;
  let text = input;
  if (allowEverydayNumbers) for (const pattern of ALLOWED_NUMBERS) text = text.replace(pattern, ' amount ');
  const list = tokens(text);
  let digits = 0, strong = 0, startsWithZero = false, plus = false, started = false, numeric = false;
  const reset = () => { digits = 0; strong = 0; startsWithZero = false; plus = false; started = false; numeric = false; };
  for (const token of list) {
    if (token.kind === 'plus') { if (!started) plus = true; continue; }
    if (token.kind === 'filler') continue;
    if (token.kind === 'word') { reset(); continue; }
    // "double zero…" starts with zero too.
    if (!started) startsWithZero = token.zero;
    if (!token.repeat) started = true;
    digits += token.digits;
    if (!token.weak) strong++;
    if (token.numeric) numeric = true;
    // Weak words ("o", "for", "too") alone never make a number: real digits are needed too.
    if (strong >= 2 || (strong >= 1 && digits >= runDigits) || (numeric && digits >= PREFIX_DIGITS)) {
      if (digits >= runDigits) return true;
      if ((startsWithZero || plus) && digits >= PREFIX_DIGITS) return true;
    }
  }
  return false;
}

/** Why a message cannot be sent, or null when it is fine. */
export function chatMessageProblem(role: 'customer' | 'vendor', message: string): ChatRuleProblem | null {
  if (role === 'vendor' && NUMBER_CHARACTER.test(message)) return { code: 'NUMBERS_NOT_ALLOWED', message: VENDOR_DIGITS_MESSAGE };
  if (looksLikePhoneNumber(message, role === 'customer')) return { code: 'CONTACT_NOT_ALLOWED', message: PHONE_MESSAGE };
  return null;
}

/** Kept for callers of the first version: the vendor rule as a message. */
export function vendorMessageProblem(message: string): string | null {
  return chatMessageProblem('vendor', message)?.message ?? null;
}
