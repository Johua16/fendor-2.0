// Shared chat rules for the browser and the server (founder request 2026-12-14).
// - Customers and vendors get ready-made quick replies, like ride-hailing chats.
// - Customers can still type anything (contact details are masked on the server).
// - Vendors can type too, but letters only: no digits of any script, no Roman numeral characters and no
//   long runs of spelled-out numbers, so a phone number cannot be passed to a customer.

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

// Unicode "number" characters: 0-9 in every script, fullwidth and maths digits, superscripts, circled
// numbers, fractions and Roman numeral characters such as Ⅷ.
const NUMBER_CHARACTER = /\p{N}/u;
const NUMBER_WORDS = new Set([
  'zero', 'oh', 'o', 'nil', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
  'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand',
  'double', 'triple', 'plus',
]);
const ROMAN = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
/** A word that reads as one digit or number: "eight", "oh", or an upper-case Roman numeral like "VIII". */
function numberLike(word: string) {
  return NUMBER_WORDS.has(word.toLowerCase()) || (word.length > 0 && word === word.toUpperCase() && ROMAN.test(word));
}
/** Four number words in a row ("zero eight zero three…") is how phone numbers get spelled out. */
const SPELLED_RUN = 4;

/** Why a vendor message cannot be sent, or null when it is fine. */
export function vendorMessageProblem(message: string): string | null {
  if (NUMBER_CHARACTER.test(message)) return 'Stores can’t send numbers in chat. Write in words, or pick a quick reply. Prices and delivery fees are shown on Fendora.';
  let run = 0;
  for (const word of message.normalize('NFKC').split(/[^\p{L}]+/u)) {
    if (!word) continue;
    run = numberLike(word) ? run + 1 : 0;
    if (run >= SPELLED_RUN) return 'This looks like a spelled-out number. Stores can’t share phone numbers or other numbers in chat.';
  }
  return null;
}
