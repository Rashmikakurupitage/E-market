// Text messages (SMS) to customers' and sellers' phones: order updates.
// Choose the company in backend/.env:
//   SMS_PROVIDER=notifylk   NOTIFYLK_USER_ID=...  NOTIFYLK_API_KEY=...  NOTIFYLK_SENDER_ID=...   (https://notify.lk)
//   SMS_PROVIDER=log        (the default, also when empty) no SMS is sent; each message is printed in the server log,
//                           so you can see what customers would get until an SMS company is chosen
//   SMS_PROVIDER=off        no messages and nothing logged
// Sending never stops an order from going through: a failed SMS is logged and skipped.
// Phone numbers are never written to the log.

const getProvider = () => {
  const value = String(process.env.SMS_PROVIDER || 'log').trim().toLowerCase();
  return value === 'dev' ? 'log' : value; // "dev" is the old name for "log"
};

// 0771234567 / +94771234567 / 94771234567 -> 94771234567 (Sri Lankan mobiles only)
function toInternational(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  const local = digits.startsWith('94') ? digits.slice(2) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^7\d{8}$/.test(local) ? `94${local}` : null;
}

const SITE = 'Lanka Women E-Market';
const masked = (number) => `94*****${String(number).slice(-3)}`;
const isUnicode = (text) => /[^\x00-\x7F]/.test(text);

async function sendWithNotifyLk(to, message) {
  const { NOTIFYLK_USER_ID, NOTIFYLK_API_KEY, NOTIFYLK_SENDER_ID } = process.env;
  if (!NOTIFYLK_USER_ID || !NOTIFYLK_API_KEY || !NOTIFYLK_SENDER_ID) throw new Error('Notify.lk is not set up: add NOTIFYLK_USER_ID, NOTIFYLK_API_KEY and NOTIFYLK_SENDER_ID.');
  const body = new URLSearchParams({ user_id: NOTIFYLK_USER_ID, api_key: NOTIFYLK_API_KEY, sender_id: NOTIFYLK_SENDER_ID, to, message });
  if (isUnicode(message)) body.set('type', 'unicode');
  const response = await fetch('https://app.notify.lk/api/v1/send', { method: 'POST', body, signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.status !== 'success') throw new Error(`Notify.lk refused the message (${response.status}${data.message ? `: ${data.message}` : ''})`);
}

const PROVIDERS = { notifylk: sendWithNotifyLk };

const isSmsEnabled = () => getProvider() === 'log' || Boolean(PROVIDERS[getProvider()]);

// What happened to one message: 'sent' (handed to the SMS company), 'logged' (no SMS company yet, printed in
// the server log), 'off', 'bad-number' or 'failed'
async function deliverSms(phone, message) {
  const provider = getProvider();
  const to = toInternational(phone);
  if (!to) return 'bad-number';
  if (!message || provider === 'off') return 'off';
  try {
    if (provider === 'log') {
      console.info(`[SMS not sent: no SMS company set up yet] to ${masked(to)}: ${message}`);
      return 'logged';
    }
    const send = PROVIDERS[provider];
    if (!send) {
      console.warn(`SMS_PROVIDER "${provider}" is not supported. Use notifylk, log or off.`);
      return 'failed';
    }
    await send(to, message.slice(0, 600));
    return 'sent';
  } catch (error) {
    console.warn(`SMS_FAILED to ${masked(to)}: ${error.message}`);
    return 'failed';
  }
}

// Returns true when the message was handed to the SMS company
async function sendSms(phone, message) {
  return (await deliverSms(phone, message)) === 'sent';
}

// Password reset codes by SMS, for people who have no email.
// A real SMS company is needed on the hosted site. While SMS_PROVIDER=log, codes are printed in the server log, which
// is only allowed in local development (on the hosted site that would put working codes in the log).
const canSendResetCodes = () => {
  const provider = getProvider();
  if (PROVIDERS[provider]) return true;
  return provider === 'log' && process.env.NODE_ENV !== 'production';
};

const RESET_TEXT = {
  si: (code, minutes) => `${SITE}: ඔබේ මුරපදය වෙනස් කිරීමේ කේතය ${code}. මිනිත්තු ${minutes}ක් වලංගුයි. මෙය කිසිවෙකුට නොකියන්න.`,
  ta: (code, minutes) => `${SITE}: உங்கள் கடவுச்சொல் மாற்றக் குறியீடு ${code}. ${minutes} நிமிடங்கள் செல்லும். இதை யாரிடமும் சொல்லாதீர்கள்.`,
  en: (code, minutes) => `${SITE}: Your password reset code is ${code}. It works for ${minutes} minutes. Never share it with anyone.`,
};

// Returns 'sent', 'logged' or a failure ('off', 'bad-number', 'failed')
function sendPasswordResetCode(phone, code, minutes, lang) {
  if (!canSendResetCodes()) return Promise.resolve('off');
  return deliverSms(phone, (RESET_TEXT[lang] || RESET_TEXT.si)(code, minutes));
}

// --- Order messages (short, so they fit in one or two SMS) ---
const ORDER_TEXT = {
  si: {
    placed: (o) => `${SITE}: ඔබේ ඇණවුම ${o.reference} ලැබුණා. ${o.seller} ඉක්මනින් තහවුරු කරයි.`,
    CONFIRMED: (o) => `${SITE}: ${o.seller} ඔබේ ඇණවුම ${o.reference} තහවුරු කළා.`,
    SHIPPED: (o) => `${SITE}: ඔබේ ඇණවුම ${o.reference} යැව්වා.${o.tracking ? ` ${o.tracking}` : ''}`,
    DELIVERED: (o) => `${SITE}: ඇණවුම ${o.reference} බාරදුන්නා. ස්තූතියි!`,
    CANCELLED: (o) => `${SITE}: ඇණවුම ${o.reference} අවලංගු කළා.`,
    seller: (o) => `${SITE}: නව ඇණවුමක්! ${o.reference}, භාණ්ඩ ${o.items}, LKR ${o.total}. ඔබේ Dashboard එකේ Orders බලන්න.`,
  },
  ta: {
    placed: (o) => `${SITE}: உங்கள் ஆர்டர் ${o.reference} கிடைத்தது. ${o.seller} விரைவில் உறுதிப்படுத்துவார்.`,
    CONFIRMED: (o) => `${SITE}: ${o.seller} உங்கள் ஆர்டர் ${o.reference} ஐ உறுதிப்படுத்தினார்.`,
    SHIPPED: (o) => `${SITE}: உங்கள் ஆர்டர் ${o.reference} அனுப்பப்பட்டது.${o.tracking ? ` ${o.tracking}` : ''}`,
    DELIVERED: (o) => `${SITE}: ஆர்டர் ${o.reference} வழங்கப்பட்டது. நன்றி!`,
    CANCELLED: (o) => `${SITE}: ஆர்டர் ${o.reference} ரத்து செய்யப்பட்டது.`,
    seller: (o) => `${SITE}: புதிய ஆர்டர்! ${o.reference}, ${o.items} பொருட்கள், LKR ${o.total}. Dashboard இல் Orders பார்க்கவும்.`,
  },
  en: {
    placed: (o) => `${SITE}: We got your order ${o.reference}. ${o.seller} will confirm it soon.`,
    CONFIRMED: (o) => `${SITE}: ${o.seller} confirmed your order ${o.reference}.`,
    SHIPPED: (o) => `${SITE}: Your order ${o.reference} is on the way.${o.tracking ? ` ${o.tracking}` : ''}`,
    DELIVERED: (o) => `${SITE}: Order ${o.reference} was delivered. Thank you!`,
    CANCELLED: (o) => `${SITE}: Order ${o.reference} was cancelled.`,
    seller: (o) => `${SITE}: New order! ${o.reference}, ${o.items} item(s), LKR ${o.total}. See Orders in your dashboard.`,
  },
};

const orderFacts = (order) => ({
  reference: order.reference,
  seller: order.seller?.businessName || 'The seller',
  tracking: [order.trackingCarrier, order.trackingNumber].filter(Boolean).join(' '),
  items: (order.items || []).reduce((sum, item) => sum + item.quantity, 0),
  total: Number(order.total || 0).toLocaleString('en-LK'),
});

const textFor = (lang) => ORDER_TEXT[lang] || ORDER_TEXT.si;

// Customer: "placed" or a status (CONFIRMED, SHIPPED, DELIVERED, CANCELLED). Uses the delivery phone of the order.
function smsOrderUpdate(order, kind) {
  if (!isSmsEnabled() || process.env.SMS_ORDER_UPDATES === 'false') return;
  const build = textFor(order.language)[kind];
  if (build) sendSms(order.deliveryPhone, build(orderFacts(order)));
}

// Seller: a new order arrived. Sent to the seller's login phone, in Sinhala unless another language is given.
function smsSellerNewOrder(order, sellerPhone, lang = 'si') {
  if (!isSmsEnabled() || process.env.SMS_ORDER_UPDATES === 'false') return;
  sendSms(sellerPhone, textFor(lang).seller(orderFacts(order)));
}

module.exports = { sendSms, sendPasswordResetCode, canSendResetCodes, maskPhone: (phone) => (toInternational(phone) ? masked(toInternational(phone)) : null), smsOrderUpdate, smsSellerNewOrder, isSmsEnabled, toInternational, getProvider };
