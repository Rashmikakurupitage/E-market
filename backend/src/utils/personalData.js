const crypto = require('crypto');

// Personal data (names, phone numbers, emails, addresses, customer/admin NIC numbers) is saved ENCRYPTED.
//
// Why encrypted and not hashed: a hash can never be turned back into the original, so the site could no longer
// show a customer's name, give a seller the delivery address, or let an admin call someone. Encryption keeps the
// data unreadable in the database (and in any stolen copy or backup) but lets this server read it with the key.
// Passwords are still HASHED (bcrypt), because nobody ever needs to read a password back.
//
// To still find an account by phone, email or NIC (for login and "already registered" checks) a keyed hash of the
// value is saved next to it (phoneHash, emailHash, nicNumberHash). The same phone always gives the same hash, but
// the hash cannot be turned back into the phone number without the key.
//
// Both keys are worked out from NIC_ENCRYPTION_KEY in backend/.env. Keep a safe offline copy of that key:
// without it the personal data cannot be read.

const PREFIX = 'pd1:';
const PHONE_PATTERN = /^(?:\+94|94|0)\d{9}$/;

let keys = null;
const getKeys = () => {
  if (keys) return keys;
  const raw = String(process.env.NIC_ENCRYPTION_KEY || '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('NIC_ENCRYPTION_KEY is missing or not 64 hex characters. Add it to backend/.env.');
  }
  const master = Buffer.from(raw, 'hex');
  const derive = (label) => Buffer.from(crypto.hkdfSync('sha256', master, Buffer.alloc(0), `lanka-emarket:${label}`, 32));
  keys = { encryption: derive('personal-data-encryption:v1'), lookup: derive('personal-data-lookup:v1') };
  return keys;
};

const isEncrypted = (value) => typeof value === 'string' && value.startsWith(PREFIX);

const encrypt = (value) => {
  if (value === null || value === undefined || isEncrypted(value)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKeys().encryption, iv);
  const data = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `${PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')}`;
};

const decrypt = (value) => {
  if (!isEncrypted(value)) return value;
  const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKeys().encryption, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
};

// 0771234567, +94 77 123 4567 and 94771234567 are the same phone, so they must give the same hash
const normalizePhone = (value) => {
  const phone = String(value ?? '').replace(/[\s-]/g, '');
  return PHONE_PATTERN.test(phone) ? `+94${phone.slice(-9)}` : phone;
};
const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();
const normalizeNic = (value) => String(value ?? '').trim().toUpperCase();

// Never returns null for a value that was given: a search for an empty email must not match accounts without email
const lookupHash = (kind, normalized) => {
  return crypto.createHmac('sha256', getKeys().lookup).update(`${kind}:${normalized}`).digest('hex');
};

const phoneHash = (value) => (value === null || value === undefined ? null : lookupHash('phone', normalizePhone(value)));
const emailHash = (value) => (value === null || value === undefined ? null : lookupHash('email', normalizeEmail(value)));
const nicHash = (value) => (value === null || value === undefined ? null : lookupHash('nic', normalizeNic(value)));

// For searches: a missing value gives a hash that matches nothing (never null, which would match every account
// without an email)
const NO_MATCH = 'no-match';
const phoneLookup = (value) => phoneHash(value) ?? NO_MATCH;
const emailLookup = (value) => emailHash(value) ?? NO_MATCH;
const nicLookup = (value) => nicHash(value) ?? NO_MATCH;

const validateKey = () => getKeys();

module.exports = {
  PREFIX,
  isEncrypted,
  encrypt,
  decrypt,
  normalizePhone,
  normalizeEmail,
  normalizeNic,
  phoneHash,
  emailHash,
  nicHash,
  phoneLookup,
  emailLookup,
  nicLookup,
  validateKey,
};
