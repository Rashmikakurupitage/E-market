const prisma = require('../config/db');
const personalData = require('./personalData');

// Admin search over encrypted personal data.
// Phone numbers and emails are matched in full (through their lookup hash), e.g. 0771234567 or name@gmail.com.
// Customer names are decrypted and matched here, because the database only holds them encrypted.

const PHONE_PATTERN = /^(?:\+94|94|0)\d{9}$/;

// User filters for a search word that is a whole phone number or email address
function accountMatches(search) {
  const text = String(search || '').trim();
  const matches = [];
  if (text.includes('@')) matches.push({ emailHash: personalData.emailLookup(text) });
  if (PHONE_PATTERN.test(text.replace(/[\s-]/g, ''))) matches.push({ phoneHash: personalData.phoneLookup(text) });
  return matches;
}

// Ids of customers whose name contains the search word
async function customerIdsByName(search) {
  const text = String(search || '').trim().toLowerCase();
  if (!text) return [];
  const customers = await prisma.customerProfile.findMany({ select: { id: true, fullName: true } });
  return customers.filter((customer) => customer.fullName?.toLowerCase().includes(text)).map((customer) => customer.id);
}

module.exports = { accountMatches, customerIdsByName };
