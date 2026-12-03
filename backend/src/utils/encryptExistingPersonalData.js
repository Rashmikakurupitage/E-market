// Encrypts personal data saved before encryption was added, and fills in the lookup hashes.
// Safe to run any number of times: rows that are already done are skipped.
// The backend runs this by itself when it starts; `npm run encrypt-personal-data` runs it by hand.

const { unencryptedClient: db, ENCRYPTED_FIELDS, LOOKUP_HASHES } = require('../config/db');
const personalData = require('./personalData');
const { Prisma } = require('@prisma/client');

const DELEGATES = { User: 'user', CustomerProfile: 'customerProfile', SellerProfile: 'sellerProfile', AdminProfile: 'adminProfile', Order: 'order' };
const BATCH = 500;
const REQUIRED = Object.fromEntries(
  Prisma.dmmf.datamodel.models.map((m) => [m.name, new Set(m.fields.filter((f) => f.isRequired).map((f) => f.name))])
);

async function encryptModel(model, log) {
  const delegate = db[DELEGATES[model]];
  const fields = ENCRYPTED_FIELDS[model];
  const lookups = LOOKUP_HASHES[model] || {};
  const select = { id: true };
  for (const field of fields) select[field] = true;
  for (const [hashField] of Object.values(lookups)) select[hashField] = true;

  // Rows that still need work: a plain (not yet encrypted) value, or a lookup hash still missing.
  // (NOT startsWith skips empty values by itself, because SQL never matches NULL.)
  const isRequired = (field) => REQUIRED[model].has(field);
  const needsWork = {
    OR: [
      ...fields.map((field) => ({ NOT: { [field]: { startsWith: personalData.PREFIX } } })),
      ...Object.entries(lookups).map(([field, [hashField]]) => (
        isRequired(field) ? { [hashField]: null } : { AND: [{ [hashField]: null }, { NOT: { [field]: null } }] }
      )),
    ],
  };

  let done = 0;
  let failed = 0;
  let cursor;
  for (;;) {
    const rows = await delegate.findMany({
      where: needsWork,
      select,
      orderBy: { id: 'asc' },
      take: BATCH,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const data = {};
      for (const field of fields) {
        if (row[field] !== null && !personalData.isEncrypted(row[field])) data[field] = personalData.encrypt(row[field]);
      }
      for (const [field, [hashField, hash]] of Object.entries(lookups)) {
        if (row[field] !== null && !row[hashField]) data[hashField] = hash(personalData.decrypt(row[field]));
      }
      try {
        await delegate.update({ where: { id: row.id }, data });
        done += 1;
      } catch (error) {
        failed += 1;
        // Usually two accounts with the same phone written differently (0771234567 and +94771234567)
        log(`PERSONAL_DATA: could not encrypt ${model} ${row.id} (${error.code || error.message}). Check it for a duplicate phone, email or NIC.`);
      }
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < BATCH) break;
  }
  return { done, failed };
}

async function encryptExistingPersonalData(log = console.log) {
  personalData.validateKey();
  const summary = {};
  for (const model of Object.keys(ENCRYPTED_FIELDS)) {
    summary[model] = await encryptModel(model, log);
  }
  const changed = Object.entries(summary).filter(([, s]) => s.done || s.failed);
  if (changed.length) {
    log(`PERSONAL_DATA: encrypted existing rows: ${changed.map(([m, s]) => `${m} ${s.done}${s.failed ? ` (${s.failed} failed)` : ''}`).join(', ')}`);
  }
  return summary;
}

module.exports = { encryptExistingPersonalData };
