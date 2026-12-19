# Final curriculum v2 (founder decisions 18 Dec 2026). Fictional demo data only.
READY = 'Ready to produce'
CHECK = 'Ready after live check'
AWAIT = 'Awaiting release'

L = []
def l(id, title, audience, objective, outcomes, prereq, features, screens, demo, minutes, release, blockers, wave, replaces, crossrole=False):
    L.append(dict(id=id, programme={'A': 'A. Fendora for Customers', 'B': 'B. Fendora for Vendors', 'C': 'C. Fendora for Administrators'}[id[0]],
                  title=title, audience=audience, objective=objective, outcomes=outcomes, prerequisites=prereq, features=features,
                  screens=screens, demo_data=demo, duration_minutes=minutes, release_status=release, blockers=blockers,
                  production_wave=wave, replaces=replaces, cross_role=crossrole))

CU = 'Customers (diaspora senders and local buyers)'
VE = 'Approved and applying vendors'
AD = 'Authorised Fendora staff only'
D_ORDER = 'Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja'
D_PRICES = 'Demo price card: Gift wrap ₦2,000 · Delivery Wuse ₦5,000 (labelled "Demo prices")'

# ---------------- A. Customers ----------------
l('A01', 'Welcome to Fendora: gifts home, confirmed before you pay', CU,
  'Understand what Fendora does and the confirm-before-pay promise',
  ['Explain the 5 stages: choose, vendor confirms, pay, Fendora delivers, review', 'Know that you never pay before the vendor confirms stock', 'Know Fendora delivers in Abuja at launch'],
  'None', 'C06, C12, C18, C19', '/, /shop', D_ORDER, 3, READY, '', 1, 'A00', True)
l('A02', 'Create your account and verify your email', CU,
  'Sign up, verify email and sign in safely',
  ['Create a customer account', 'Verify email or resend the link', 'Reset a forgotten password'],
  'A01', 'C02, C03, C04', '/signup, /verify-email, /login, /forgot-password, /reset-password', 'ngozi.customer@demo.fendora.test (fictional)', 2, CHECK,
  'Confirm verification email arrives on the live sender before filming the inbox shot (use a mocked inbox)', 1, 'A01')
l('A03', 'Find the right gift: shop, search and vendor stores', CU,
  'Browse, filter and search, and shop by vendor',
  ['Use categories, price, rating and sort filters', 'Search for a product', 'Open a vendor store and read its story'],
  'A01', 'C05, C06, C08, C09, C10, C11', '/, /shop, /stores, /store/[slug]', 'Demo catalogue (6 products, 2 stores)', 2, READY, '', 3, 'A02, A03')
l('A04', 'Read a product page, ask the vendor and save for later', CU,
  'Judge a product properly before requesting it',
  ['Read price, photos, details, availability and reviews', 'Ask the vendor a question safely', 'Save to wishlist and set a back-in-stock alert'],
  'A03', 'C12, C14, C15, C16', '/product/[slug], /messages, /saved', 'Red Rose Celebration Bouquet (demo); Adire Silk Scarf (demo) shown out of stock', 2, READY,
  'Product page must not show "reviewed before publication" in shot: crop or use fixed build', 3, 'A04, A11')
l('A05', 'Prepare it as a gift and send your availability request', CU,
  'Turn a product into a gift request and send it to the vendor',
  ['Choose "Prepare as a gift" and write a short message', 'Use the cart and send availability requests', 'Understand the 60-minute vendor response window'],
  'A04', 'C13, C17, C18, C19', '/product/[slug], /cart, /orders/new, /orders/[id]', D_ORDER, 2.5, READY, '', 1, 'A05', True)
l('A06', 'While the vendor checks: recipient, delivery and surprise options', CU,
  'Give Fendora everything needed to deliver well',
  ['Add recipient name, phone, full address and landmark', 'Choose standard, scheduled or surprise delivery', 'Know delivery timing is coordinated, not guaranteed'],
  'A05', 'C20, C21, C22', '/orders/[id]/delivery', 'Recipient Mama Ifeoma (demo), 0800 000 0000 (fictional), Plot 5 Demo Close, Wuse', 2.5, READY, '', 1, 'A06, A16')
l('A07', 'Your quote: packaging, delivery and promo codes', CU,
  'Calculate and accept the total with confidence',
  ['See why the total = products − discount + packaging + delivery', 'Apply a promo code', 'Accept the quote within the 60-minute hold'],
  'A06', 'C23, C37', '/orders/[id]/checkout', D_PRICES + '; promo BLOOM10 (demo)', 2.5, READY, 'Price graphics must use the editable demo price card', 1, 'A07', True)
l('A08', 'Pay securely with Paystack', CU,
  'Pay safely and understand payment confirmation',
  ['Pay through Paystack using the options Paystack shows you', 'Know only Fendora server verification confirms payment', 'Never pay a vendor directly or pay twice'],
  'A07', 'C24', '/orders/[id]/checkout → Paystack → /orders/[id]', 'Paystack TEST mode on a preview build; never live', 2, CHECK,
  'Confirm public checkout is on (live customer check, no payment). Film Paystack only in test mode on a preview', 1, 'A08')
l('A09', 'Follow your order: statuses, notifications and delivery updates', CU,
  'Read every status and know what happens next',
  ['Read the status steps on the order page', 'Use notifications and email updates', 'Know what "Out for delivery" and "Delivered" mean'],
  'A08', 'C19, C30, C32, C41', '/orders, /orders/[id], /notifications', 'Demo orders in each state', 2, READY, '', 1, 'A09', True)
l('A10', 'After delivery: rate and review your gift', CU,
  'Leave a helpful, fair review', ['Rate 1–5 stars', 'Write and edit a review', 'Know reviews open only after delivery'],
  'A09', 'C36', '/orders/[id]', 'Delivered demo order', 1, READY, '', 3, 'A10')
l('A11', 'Change of plan: cancelling, returns and refunds', CU,
  'Cancel or ask for a return the right way',
  ['Cancel before payment', 'Request cancellation before dispatch after paying', 'Request a return and understand how refunds are recorded'],
  'A09', 'C28, C29, C35', '/orders/[id], /orders/[id]/remedy', 'Confirmed demo order', 2, READY, '', 2, 'A12', True)
l('A12', 'When something goes wrong', CU,
  'Recover calmly from common problems',
  ['Product unavailable', 'Hold expired before payment', 'Payment still pending or under review'],
  'A09', 'C19, C24, C29', '/orders/[id], /orders/[id]/checkout', 'Unavailable and expired demo orders', 2, READY, '', 2, 'A13')
l('A13', 'Getting help and staying safe', CU,
  'Get help fast and keep conversations safe',
  ['Open a customer care case', 'Find policies', 'Know why phone numbers are blocked in chat and how to report'],
  'A01', 'C33, C34, C35', '/support, /help, /policies, /messages', 'Demo support case', 1.5, READY, '', 2, 'A14')
l('A14', 'Fendora on your phone', CU,
  'Install and use Fendora like an app', ['Install from the browser', 'Use the bottom menu', 'Switch light and dark'],
  'A01', 'C38, C39, C40', '/ (phone)', 'Phone mock-up', 1, READY, '', 3, 'A17')
l('A15', 'Customer quick answers', CU,
  'Answer the 10 most common questions in under 4 minutes', ['See 09_TROUBLESHOOTING_AND_FAQ §4'],
  'A01', 'various', 'various', 'Mixed', 3, READY, '', 3, 'A15')
l('A16', 'Delivery day: rider handover and your recipient code', CU,
  'Know how a courier delivery and handover work',
  ['What the recipient should expect', 'How the 6-digit delivery code is used', 'What proof of delivery means'],
  'A09', 'C31', '/orders/[id]', 'Demo shipment (partner-neutral)', 2, AWAIT,
  'Logistics on, but 0 live shipments; zone mapping and terms v2 pending; first verified live shipment needed', 4, 'new', True)

# ---------------- B. Vendors ----------------
l('B01', 'Selling on Fendora: who does what', VE,
  'Understand the vendor role and why the rules exist',
  ['You: accurate listings, fast confirmation, careful preparation', 'Fendora: customer, payment, delivery', 'Commission in one sentence: 10% up to ₦100,000, 3% above'],
  'None', 'V01, V16', '/welcome, /vendor', 'Bloom & Bow Abuja (demo)', 2.5, READY, '', 1, 'B00', True)
l('B02', 'Apply to become a vendor', VE,
  'Complete the 5-step application',
  ['Meet the eligibility rules (Nigeria, 18+)', 'Fill personal and business details', 'Know what happens after submitting'],
  'B01', 'V01, V02', '/signup, /vendor/onboarding', 'Efe (demo applicant)', 2, READY, '', 1, 'B01')
l('B03', 'Your vendor workspace and settings', VE,
  'Find your way around and set readiness details',
  ['Tour the sidebar and Overview', 'Share your store link and QR code', 'Set phones, pickup address and verification document; open/close your store'],
  'B02', 'V03, V21, V22, V27', '/vendor, /vendor/settings', 'Bloom & Bow Abuja (demo)', 2, READY, '', 3, 'B02, B13')
l('B04', 'Make your store yours', VE,
  'Design a storefront that earns trust', ['Upload logo and banner', 'Write headline, tagline and story truthfully', 'Pick a store colour'],
  'B03', 'V04, C11', '/vendor/store, /store/[slug]', 'Bloom & Bow (demo) assets; tagline must not promise same-day delivery', 1.5, READY, '', 3, 'B03')
l('B05', 'Create a listing customers can trust', VE,
  'Publish an accurate, attractive product',
  ['Accurate title, description, category and price', 'Good photos (up to 8, first is the cover)', 'Honest stock; personalisation explained in the description'],
  'B03', 'V05, V06', '/vendor/products/new', 'Lavender Calm Candle Set (demo)', 3, READY, 'Say "listed by an approved Fendora vendor", never "reviewed before publication"', 1, 'B04')
l('B06', 'Manage listings: edit, pause, stock and take-downs', VE,
  'Keep listings accurate over time',
  ['Edit safely (reserved stock, new versions)', 'Pause instead of deleting', 'Fix and republish a taken-down listing'],
  'B05', 'V07, V08', '/vendor/products', 'Demo listings incl. one taken down', 1.5, READY, '', 3, 'B05')
l('B07', 'Answer availability requests within 60 minutes', VE,
  'Confirm or decline correctly and on time',
  ['Find the request and see what you are confirming', 'Confirm (reserves stock for 60 minutes) or decline', 'What happens if you are late or the hold expires'],
  'B03', 'V09', '/vendor/orders', D_ORDER, 2, READY, '', 1, 'B06', True)
l('B08', 'From paid order to ready for collection', VE,
  'Prepare only verified paid orders and mark them ready',
  ['Wait for "Payment is verified"', 'Start preparation', 'Mark ready for collection'],
  'B07', 'V10', '/vendor/orders', 'Confirmed demo order', 1.5, READY, '', 1, 'B07', True)
l('B09', 'Gift preparation and packaging standards', VE,
  'Prepare gifts that arrive perfect',
  ['Inspect and match the order', 'Include the gift message exactly', 'Pack for an Abuja road trip'],
  'B08', 'operational guidance', '/vendor/orders', 'Demo bouquet + cake', 1.5, READY, 'Operational guidance: say clearly these are Fendora standards, not system checks', 2, 'B08')
l('B10', 'Parcel checklist, pickup and rider handover', VE,
  'Prepare a parcel for a courier partner and hand it over correctly',
  ['Complete the 8-step parcel checklist', 'Set your pickup area', 'Hand over only to an identified rider; keep evidence'],
  'B08', 'V11, V12', '/vendor/orders (Parcel checklist), /vendor/settings (Delivery pickup area)', 'Demo shipment (partner-neutral) + partner card insert', 2.5, AWAIT,
  'Logistics on but 0 live shipments; pickup origins unconfirmed; JAM-Forte terms v2 not published', 4, 'B16', True)
l('B11', 'Talk to customers safely', VE,
  'Use Messages well within the rules', ['Quick replies', 'Prices and quantities are fine; phone numbers are blocked', 'Report abuse'],
  'B03', 'V13', '/vendor/messages', 'Demo chat with Ngozi', 1.5, READY, '', 2, 'B09', True)
l('B12', 'Promo codes and flash sales', VE,
  'Run promotions you can afford', ['Create a flash sale', 'Create a promo code', 'Know who funds the discount'],
  'B05', 'V20', '/vendor/promotions', 'BLOOM10 (demo)', 1.5, READY, '', 3, 'B10')
l('B13', 'Read your sales dashboard', VE,
  'Understand sales numbers', ['Pick a date range', 'Read top products and orders', 'Know sales = product price × quantity on verified payments'],
  'B07', 'V15', '/vendor/sales', 'Demo sales data', 1, READY, '', 3, 'B11')
l('B14', 'Getting paid: earnings, commission and payouts', VE,
  'Understand exactly when and how you are paid',
  ['Accept the vendor agreement and add a bank account', 'Read earnings: sale, Fendora fee, you earn, status', 'Know payout is due 24 hours after verified delivery'],
  'B08', 'V16, V17, V18', '/vendor/payments, /vendor/settings', 'Demo earnings in each state', 3, AWAIT,
  'Paying vendors is off; release window set to 48 h (must be 24 h); provider arrangement unconfirmed. Setup part (agreement, bank) is live', 4, 'B12', True)
l('B15', 'Vendor troubleshooting and quick answers', VE,
  'Fix common problems yourself', ['Image, stock and version errors', 'Expired holds and late responses', 'Payment review and blocked messages'],
  'B07', 'various', 'various', 'Mixed', 3.5, READY, '', 2, 'B14, B15')
l('B16', 'Staying in good standing', VE,
  'Avoid take-downs and suspension', ['Close your store when away', 'Respond to take-down notes', 'What suspension means and how reinstatement works'],
  'B06', 'V21, V26, A05', '/vendor/settings, /vendor/products', 'Demo notices', 1, READY, '', 3, 'B17')

# ---------------- C. Administrators ----------------
l('C01', 'The operations console and safe operation', AD,
  'Navigate the console and respect privileged-action rules',
  ['Tour Overview and priority queues', 'Understand two-person and four-eyes rules', 'Know which actions are irreversible'],
  'Admin account', 'A01, A19', '/admin', 'Ada Okafor (demo admin), Bayo Adeyemi (demo admin)', 3, READY, '', 1, 'C00, C17')
l('C02', 'Vendor applications and vendor accounts', AD,
  'Review applications and manage vendor access',
  ['Approve, request changes, reject with a note', 'Suspend and reinstate', 'Approve verification documents and bank accounts'],
  'C01', 'A03, A04, A14, A17', '/admin/vendors, /admin/operations, /admin/payouts', 'Efe (demo applicant)', 2, READY, '', 2, 'C01', True)
l('C03', 'Product oversight: pause and take down', AD,
  'Act on problem listings fairly', ['Filter products', 'Pause or take down with a clear note', 'Know vendors self-publish'],
  'C01', 'A05', '/admin/products', 'Demo listings', 1.5, READY, '', 3, 'C02', True)
l('C04', 'Orders and finance: reading an order', AD,
  'Read any order and know the next action', ['Order states and versions', 'Quotes and acceptance', 'Payment review panel'],
  'C01', 'A06, A07', '/admin/orders', 'Demo orders in each state', 2, READY, '', 1, 'C03')
l('C05', 'Payments: verification, exceptions and financial holds', AD,
  'Handle payment confirmation and problems safely',
  ['How Paystack payments are verified automatically', 'Manual receipt record and second-admin verification', 'Resolve mismatches and financial holds'],
  'C04', 'A07, A14, C24', '/admin/orders, /admin/operations', 'Demo held order', 2.5, READY, '', 1, 'C04, C07', True)
l('C06', 'Fulfilment: dispatch, delivery, failure and verification', AD,
  'Move paid orders to verified delivery',
  ['Record dispatch (operator + tracking reference)', 'Record delivered with approved proof, or failed', 'Verify delivery as a second person'],
  'C04', 'A08, A02', '/admin/orders, /admin/operations, /admin/activity', 'Demo order ready for dispatch', 2, READY, '', 2, 'C05', True)
l('C07', 'Cancellations, returns and refunds', AD,
  'Decide remedies and record refunds correctly',
  ['Approve or reject a remedy', 'Pay refund in Paystack/bank, then record it (second admin)', 'Close the remedy with restock'],
  'C05', 'A09, A10', '/admin/orders', 'Demo remedy request', 2, READY, 'Never show the real Paystack dashboard; use a mock', 2, 'C06', True)
l('C08', 'Live activity and the delivery board', AD,
  'Keep the day moving', ['Read the four metrics', 'Use the delivery board', 'Filter the activity feed'],
  'C01', 'A02', '/admin/activity', 'Demo activity', 1, READY, '', 3, 'C08')
l('C09', 'Customer support cases', AD,
  'Resolve customer cases well', ['Reply vs internal note', 'Resolve', 'Escalate payment or delivery issues'],
  'C01', 'A11', '/admin/support', 'Demo case', 1, READY, '', 2, 'C09', True)
l('C10', 'Moderating reviews and reported chats', AD,
  'Moderate fairly and privately', ['Take down / restore reviews with notes', 'Read only reported chats', 'Dismiss, close, reopen'],
  'C01', 'A12, A13', '/admin/reviews, /admin/messages', 'Demo review + demo report', 1, READY, '', 3, 'C10')
l('C11', 'Prices and promotions', AD,
  'Maintain packaging and delivery prices and run platform promotions',
  ['Edit packaging and delivery area prices', 'Delivery areas without a price block checkout', 'Platform promo codes and flash sales'],
  'C01', 'A15, A16', '/admin/pricing, /admin/operations, /admin/promotions', D_PRICES, 1.5, READY, 'All prices on screen labelled demo', 3, 'C11, C12')
l('C12', 'Operations and audit: uploads, email and health', AD,
  'Keep the platform healthy', ['Approve or reject secure uploads', 'Retry email exceptions', 'Read audit events and system health'],
  'C01', 'A14, A22, A23', '/admin/operations, /admin', 'Demo uploads', 1, READY, '', 3, 'C13')
l('C13', 'Vendor payouts centre', AD,
  'Run payouts safely once switched on',
  ['Earnings states and holds', 'Verify bank accounts and delivery (four-eyes)', 'Approve, pay manually and reconcile'],
  'C06', 'A17', '/admin/payouts', 'Demo earnings', 2.5, AWAIT,
  'Paying vendors off; release window 48 h must become 24 h; provider arrangement unconfirmed; first verified payout needed', 4, 'C14', True)
l('C14', 'Logistics control centre: partners, bookings and handover', AD,
  'Book, track and verify courier deliveries with any partner',
  ['Partners, terms and rate cards (partner-agnostic)', 'Open shipment, quote, booking acceptance, rider assignment', 'Collection evidence, delivery code/signature, verification'],
  'C06', 'A18', '/admin/logistics', 'Demo shipment + JAM-Forte partner card', 3, AWAIT,
  'Logistics on, 0 live shipments; zone mapping 0; terms v2 + rate card agreed status pending', 4, 'C15', True)
l('C15', 'Logistics finance: charges, incidents and invoices', AD,
  'Control delivery costs and claims',
  ['Record and approve extra charges (waiting, cancellation)', 'Open and settle incidents within deadlines', 'Reconcile daily partner invoices'],
  'C14', 'A18', '/admin/logistics (Invoices, Performance & margin)', 'Demo invoice + demo waiting charge', 2, AWAIT,
  'Same as C14; payment term in system 7 days vs signed 3 days; incident deadlines not modelled; no approved pass-through policy', 4, 'new')
l('C16', 'Admin troubleshooting playbook', AD,
  'Resolve the 12 most common blocked actions', ['SELF_REVIEW and FOUR_EYES', 'STALE_VERSION, mismatches, FUNDS_REMAIN', 'Who to escalate to'],
  'C04', 'various', 'various', 'Mixed', 3.5, READY, '', 2, 'C16')
