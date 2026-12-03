const { PrismaClient, Prisma } = require('@prisma/client');
const personalData = require('../utils/personalData');

// Personal data is encrypted on its way into the database and decrypted on its way out (see utils/personalData.js).
// The rest of the code reads and writes these fields as normal text.
//
// Searching: an encrypted column can't be searched with equals/contains. Find accounts with the lookup hashes
// instead, e.g. where: { phoneHash: personalData.phoneHash(phone) }. A search on an encrypted field throws an
// error here, so a mistake shows up straight away instead of silently finding nothing.

const ENCRYPTED_FIELDS = {
  User: ['phone', 'email'],
  CustomerProfile: ['fullName', 'nicNumber', 'savedDeliveryName', 'savedDeliveryPhone', 'savedDeliveryAddress'],
  SellerProfile: ['firstName', 'lastName', 'whatsappNo'],
  AdminProfile: ['fullName', 'nicNumber'],
  Order: ['deliveryName', 'deliveryPhone', 'deliveryAddress', 'note'],
};

// Saving one of these fields also saves its lookup hash
const LOOKUP_HASHES = {
  User: { phone: ['phoneHash', personalData.phoneHash], email: ['emailHash', personalData.emailHash] },
  CustomerProfile: { nicNumber: ['nicNumberHash', personalData.nicHash] },
  AdminProfile: { nicNumber: ['nicNumberHash', personalData.nicHash] },
};

// Lookup hashes are only for finding rows; they are never sent out with the results
const HIDDEN_RESULT_FIELDS = new Set(['phoneHash', 'emailHash', 'nicNumberHash']);

// model name -> { fieldName -> related model name } (from the Prisma schema)
const RELATIONS = {};
for (const model of Prisma.dmmf.datamodel.models) {
  RELATIONS[model.name] = {};
  for (const field of model.fields) {
    if (field.kind === 'object') RELATIONS[model.name][field.name] = field.type;
  }
}

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) &&
  !Buffer.isBuffer(value) && !(value instanceof Uint8Array) && !Prisma.Decimal.isDecimal(value);

// --- writing ---

const encryptScalar = (model, key, value, out) => {
  const lookup = LOOKUP_HASHES[model]?.[key];
  if (isPlainObject(value) && 'set' in value) {
    out[key] = { ...value, set: personalData.encrypt(value.set) };
    if (lookup) out[lookup[0]] = lookup[1](personalData.decrypt(value.set));
    return;
  }
  out[key] = personalData.encrypt(value);
  if (lookup && value !== undefined) out[lookup[0]] = lookup[1](personalData.decrypt(value));
};

const mapOne = (value, fn) => (Array.isArray(value) ? value.map(fn) : fn(value));

function encryptNested(model, ops) {
  if (!isPlainObject(ops)) return ops;
  const out = { ...ops };
  if (ops.create) out.create = mapOne(ops.create, (d) => encryptData(model, d));
  if (ops.createMany) out.createMany = { ...ops.createMany, data: mapOne(ops.createMany.data, (d) => encryptData(model, d)) };
  if (ops.connectOrCreate) out.connectOrCreate = mapOne(ops.connectOrCreate, (c) => ({ ...c, create: encryptData(model, c.create) }));
  if (ops.update) {
    out.update = mapOne(ops.update, (u) => (u && u.where && u.data ? { ...u, data: encryptData(model, u.data) } : encryptData(model, u)));
  }
  if (ops.updateMany) out.updateMany = mapOne(ops.updateMany, (u) => ({ ...u, data: encryptData(model, u.data) }));
  if (ops.upsert) {
    out.upsert = mapOne(ops.upsert, (u) => ({
      ...u,
      create: encryptData(model, u.create),
      update: u.update && u.update.where && u.update.data ? { ...u.update, data: encryptData(model, u.update.data) } : encryptData(model, u.update),
    }));
  }
  return out;
}

function encryptData(model, data) {
  if (Array.isArray(data)) return data.map((item) => encryptData(model, item));
  if (!isPlainObject(data)) return data;
  const out = {};
  const encrypted = ENCRYPTED_FIELDS[model] || [];
  const relations = RELATIONS[model] || {};
  for (const [key, value] of Object.entries(data)) {
    if (relations[key]) out[key] = encryptNested(relations[key], value);
    else if (encrypted.includes(key)) encryptScalar(model, key, value, out);
    else out[key] = value;
  }
  return out;
}

// --- searching ---

const isNullCheck = (value) =>
  value === null || (isPlainObject(value) && Object.keys(value).length === 1 &&
    (('not' in value && value.not === null) || ('equals' in value && value.equals === null)));

function checkWhere(model, where) {
  if (Array.isArray(where)) return where.forEach((w) => checkWhere(model, w));
  if (!isPlainObject(where)) return;
  const encrypted = ENCRYPTED_FIELDS[model] || [];
  const relations = RELATIONS[model] || {};
  for (const [key, value] of Object.entries(where)) {
    if (['AND', 'OR', 'NOT'].includes(key)) checkWhere(model, value);
    else if (relations[key]) {
      const target = relations[key];
      if (isPlainObject(value) && ['is', 'isNot', 'some', 'every', 'none'].some((k) => k in value)) {
        for (const k of ['is', 'isNot', 'some', 'every', 'none']) if (value[k]) checkWhere(target, value[k]);
      } else checkWhere(target, value);
    } else if (encrypted.includes(key) && !isNullCheck(value)) {
      throw new Error(`${model}.${key} is encrypted and can't be searched. Use its lookup hash (see utils/personalData.js).`);
    }
  }
}

// --- reading ---

function decryptResult(value) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) value[i] = decryptResult(value[i]);
    return value;
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (HIDDEN_RESULT_FIELDS.has(key)) delete value[key];
      else value[key] = decryptResult(value[key]);
    }
    return value;
  }
  return personalData.isEncrypted(value) ? personalData.decrypt(value) : value;
}

const base = new PrismaClient();

const prisma = base.$extends({
  name: 'personal-data-encryption',
  query: {
    $allModels: {
      async $allOperations({ model, args, query }) {
        if (args && isPlainObject(args)) {
          args = { ...args };
          if (args.where) checkWhere(model, args.where);
          if (args.data) args.data = encryptData(model, args.data);
          if (args.create) args.create = encryptData(model, args.create);
          if (args.update) args.update = encryptData(model, args.update);
        }
        return decryptResult(await query(args));
      },
    },
  },
});

module.exports = prisma;
module.exports.unencryptedClient = base;
module.exports.ENCRYPTED_FIELDS = ENCRYPTED_FIELDS;
module.exports.LOOKUP_HASHES = LOOKUP_HASHES;
