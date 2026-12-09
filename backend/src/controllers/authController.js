const crypto = require('crypto');
const dns = require('dns').promises;
const prisma = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const otpStore = require('../utils/otpStore');
const nicVault = require('../utils/nicVault');
const { parseNic } = require('../utils/nicInfo');
const { scanNicImage } = require('../utils/nicOcr');
const { sendLoginCode, explainMailError, isEmailConfigured } = require('../utils/mailer');
const { setSessionCookie, clearSessionCookies } = require('../utils/authCookies');
const auditLog = require('../utils/auditLog');
const personalData = require('../utils/personalData');
const sms = require('../utils/sms');

// Phone/email + password login: after this many wrong passwords in a row the account is paused for a while.
// This stops someone guessing passwords slowly from many different internet addresses.
const MAX_FAILED_LOGINS = 10;
const LOGIN_LOCK_MINUTES = 15;

// Catch a wrong email before anything is sent: bad shape, a likely typo of a popular domain, or a domain that cannot receive mail
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DOMAIN_TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gnail.com': 'gmail.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com'
};
const checkEmailAddress = async (email) => {
  if (!EMAIL_SHAPE.test(email) || email.length > 254) return { code: 'EMAIL_INVALID' };
  const domain = email.split('@')[1].toLowerCase();
  if (DOMAIN_TYPOS[domain]) return { code: 'EMAIL_TYPO', suggestion: email.split('@')[0] + '@' + DOMAIN_TYPOS[domain] };
  if ((process.env.EMAIL_PROVIDER || '').toLowerCase() === 'dev') return null; // local testing has no real mail domains
  try {
    const mx = await dns.resolveMx(domain);
    if (mx.length > 0) return null;
  } catch (error) {
    if (!['ENOTFOUND', 'ENODATA'].includes(error.code)) return null; // lookup trouble: do not block the person
  }
  try {
    await dns.resolve4(domain); // no MX record: mail falls back to the domain's own address
    return null;
  } catch (error) {
    return ['ENOTFOUND', 'ENODATA'].includes(error.code) ? { code: 'EMAIL_INVALID' } : null;
  }
};

// Admin accounts must never be created through public sign-up
const SELF_SERVICE_ROLES = ['CUSTOMER', 'SELLER'];
const SELLER_BUSINESS_TYPES = [
  'Handicrafts',
  'Textiles',
  'Agri-Products',
  'Food & Spices',
  'Beauty & Personal Care',
  'Other'
];

// Old NIC: 9 digits + V/X (e.g. 858470123V). New NIC: 12 digits (e.g. 198584700123)
const NIC_PATTERN = /^(\d{9}[VX]|\d{12})$/;
const SELF_SERVICE_PASSWORD_MIN_LENGTH = 8;
// At least 8 characters, one capital letter, and one number or symbol
const isStrongPassword = (password) =>
  typeof password === 'string' &&
  password.length >= SELF_SERVICE_PASSWORD_MIN_LENGTH &&
  /[A-Z]/.test(password) &&
  /[^A-Za-z]/.test(password);
const makeSelfServiceNic = (role) => `SELF-${role}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
const normalizeOptionalUrl = (value) => {
  if (!value) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
};
const PHONE_PATTERN = /^(?:\+94|94|0)\d{9}$/;
const normalizeSriLankanPhone = (value) => {
  const phone = String(value || '').replace(/[\s-]/g, '');
  return PHONE_PATTERN.test(phone) ? `+94${phone.slice(-9)}` : '';
};
const phoneLookupValues = (value) => {
  const phone = String(value || '').replace(/[\s-]/g, '');
  if (!PHONE_PATTERN.test(phone)) return [];
  const national = phone.slice(-9);
  return [...new Set([phone, `+94${national}`, `94${national}`, `0${national}`])];
};

const MAX_IDENTITY_IMAGE_BYTES = 1024 * 1024;
const parseIdentityImage = (value) => {
  if (typeof value !== 'string' || value.length > 1_400_000) return null;
  const match = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  const contentType = `image/${match[1]}`;
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > MAX_IDENTITY_IMAGE_BYTES || data.toString('base64') !== match[2]) return null;

  const validSignature =
    (contentType === 'image/jpeg' && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) ||
    (contentType === 'image/png' && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (contentType === 'image/webp' && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP');
  return validSignature ? { data: nicVault.encryptBytes(data), contentType } : null;
};

// Business Registration (BR) certificate: a photo (JPEG, PNG, WebP) or a PDF.
// Photos are made smaller in the browser first; a PDF is sent as it is, so it may be a little bigger.
const MAX_BR_PDF_BYTES = 4 * 1024 * 1024;
const BR_ERROR = {
  missing: { code: 'BUSINESS_REGISTRATION_REQUIRED', message: 'Upload a photo or PDF of your Business Registration (BR) certificate.' },
  invalid: { code: 'BUSINESS_REGISTRATION_INVALID', message: 'The Business Registration file could not be read. Use a JPEG, PNG, WebP photo or a PDF.' },
  tooLarge: { code: 'BUSINESS_REGISTRATION_TOO_LARGE', message: 'The Business Registration PDF is too large. Use a file smaller than 4 MB.' }
};
const cleanFileName = (value) => {
  const name = String(value || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>"]/g, '').trim();
  return name.slice(0, 120) || null;
};
const parseBusinessRegistration = (value, fileName) => {
  if (!value) return { error: BR_ERROR.missing };
  if (typeof value !== 'string') return { error: BR_ERROR.invalid };
  if (value.startsWith('data:image/')) {
    const image = parseIdentityImage(value);
    return image ? { ...image, fileName: cleanFileName(fileName) } : { error: BR_ERROR.invalid };
  }
  if (value.length > Math.ceil(MAX_BR_PDF_BYTES / 3) * 4 + 64) return { error: BR_ERROR.tooLarge };
  const match = value.match(/^data:application\/pdf;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return { error: BR_ERROR.invalid };
  const data = Buffer.from(match[1], 'base64');
  if (!data.length || data.toString('base64') !== match[1]) return { error: BR_ERROR.invalid };
  if (data.length > MAX_BR_PDF_BYTES) return { error: BR_ERROR.tooLarge };
  if (data.toString('ascii', 0, 5) !== '%PDF-') return { error: BR_ERROR.invalid };
  return { data: nicVault.encryptBytes(data), contentType: 'application/pdf', fileName: cleanFileName(fileName) };
};

// Never send passwordHash back to the browser
// NIC data (even encrypted) never leaves the server in a login or profile response
const withoutNic = (profile) => {
  if (!profile) return profile;
  const { nicNumber, nicHash, nicEncrypted, ...safe } = profile;
  return safe;
};

const toPublicUser = (user) => ({
  id: user.id,
  email: user.email,
  phone: user.phone,
  role: user.role,
  emailVerified: Boolean(user.emailVerifiedAt),
  profile: withoutNic(user.sellerProfile || user.customerProfile || user.adminProfile),
  // Changes whenever the profile photo changes (null = no photo), so browsers reload it
  photoVersion: user.profilePhoto ? user.profilePhoto.updatedAt.getTime() : null
});

// Auto-capitalize the first letter of each word in names (e.g. "kamal" -> "Kamal")
const capitalizeName = (value) => {
  if (!value) return '';
  return String(value)
    .trim()
    .split(/(\s+|[-'])/)
    .map((part) => {
      if (!part || /^\s+$/.test(part) || part === '-' || part === "'") return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
};

// 1. User Registration
exports.register = async (req, res) => {
  try {
    const {
      email: emailInput,
      phone: phoneInput,
      password,
      fullName,
      firstName,
      lastName,
      businessName,
      businessType,
      district,
      whatsappNo,
      description,
      messengerUrl,
      facebookUrl,
      nicFront,
      nicBack,
      facePhoto
    } = req.body;
    const email = String(emailInput || '').trim().toLowerCase() || null;
    const normalizedEmail = email;
    const phone = normalizeSriLankanPhone(phoneInput);
    const role = req.body.role || 'CUSTOMER';
    const nicNumberInput = req.body.nicNumber?.trim().toUpperCase();
    const rawProvidedFullName = String(req.body.customerFullName || fullName || '').trim();
    let rawFirstName = String(firstName || '').trim();
    let rawLastName = String(lastName || '').trim();
    if (!rawFirstName && !rawLastName && rawProvidedFullName) {
      const parts = rawProvidedFullName.split(/\s+/);
      rawFirstName = parts[0] || '';
      rawLastName = parts.slice(1).join(' ') || '';
    }
    const profileFirstName = capitalizeName(rawFirstName);
    const profileLastName = capitalizeName(rawLastName);
    const customerFullName = [profileFirstName, profileLastName].filter(Boolean).join(' ') || (rawProvidedFullName ? capitalizeName(rawProvidedFullName) : 'Customer');

    if (!phone) {
      return res.status(400).json({ code: 'INVALID_PHONE', message: 'Enter a valid Sri Lankan phone number.' });
    }

    if (!SELF_SERVICE_ROLES.includes(role)) {
      return res.status(400).json({ message: 'අවලංගු ගිණුම් වර්ගයකි.' });
    }

    if (normalizedEmail) {
      const emailProblem = await checkEmailAddress(normalizedEmail);
      if (emailProblem) {
        return res.status(400).json({ ...emailProblem, message: 'The email address looks incorrect.' });
      }
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        code: 'WEAK_PASSWORD',
        message: 'Password must have at least 8 characters, one capital letter, and one number or symbol.'
      });
    }

    if ((firstName !== undefined || lastName !== undefined) && (!profileFirstName || !profileLastName)) {
      return res.status(400).json({ message: 'First name සහ Last name අවශ්‍ය වේ.' });
    }
    if (role === 'SELLER' && !SELLER_BUSINESS_TYPES.includes(businessType)) {
      return res.status(400).json({ code: 'INVALID_BUSINESS_TYPE', message: 'Choose a valid business type.' });
    }

    // Sellers must upload both front & back NIC photos and provide a valid NIC (it is stored encrypted).
    let nicInfo = null;
    if (role === 'SELLER') {
      if (!nicFront || typeof nicFront !== 'string' || !nicFront.startsWith('data:image/')) {
        return res.status(400).json({
          code: 'NIC_FRONT_REQUIRED',
          message: 'Front side photo of your NIC is essential for seller registration.'
        });
      }
      if (!nicBack || typeof nicBack !== 'string' || !nicBack.startsWith('data:image/')) {
        return res.status(400).json({
          code: 'NIC_BACK_REQUIRED',
          message: 'Back side photo of your NIC is essential for seller registration.'
        });
      }
      if (!facePhoto || typeof facePhoto !== 'string' || !facePhoto.startsWith('data:image/')) {
        return res.status(400).json({
          code: 'FACE_VERIFICATION_REQUIRED',
          message: '3D Face identification and liveness verification is required for high security.'
        });
      }
      if (!nicVault.isValidNic(nicNumberInput)) {
        return res.status(400).json({ code: 'INVALID_NIC', message: 'Enter a valid NIC number: 12 digits, or 9 digits followed by V or X.' });
      }
      // Only women can sell here: the NIC number shows the gender and the birth date
      nicInfo = parseNic(nicNumberInput);
      if (!nicInfo.valid) {
        return res.status(400).json({ code: 'INVALID_NIC', message: 'This NIC number is not valid. Please check it.' });
      }
      if (nicInfo.gender === 'male') {
        return res.status(403).json({
          code: 'WOMEN_ONLY',
          message: 'Only female entrepreneurs can register as sellers on Lanka Women E-Market. Male users are welcome to register as customers to support our sellers.'
        });
      }
    }
    let identityDocuments = null;
    if (role === 'SELLER') {
      if (req.body.identityConsent !== true) {
        return res.status(400).json({ code: 'IDENTITY_CONSENT_REQUIRED', message: 'Consent is required to submit identity documents for review.' });
      }
      const front = parseIdentityImage(req.body.identityDocuments?.front);
      const back = parseIdentityImage(req.body.identityDocuments?.back);
      const selfie = parseIdentityImage(req.body.identityDocuments?.selfie);
      if (!front || !back || !selfie) {
        return res.status(400).json({ code: 'IDENTITY_DOCUMENTS_REQUIRED', message: 'Submit valid images of the NIC front and back and a live selfie.' });
      }
      // Every seller must upload her Business Registration (BR) certificate.
      const businessRegistration = parseBusinessRegistration(req.body.businessRegistration, req.body.businessRegistrationName);
      if (businessRegistration.error) {
        return res.status(400).json(businessRegistration.error);
      }
      identityDocuments = {
        identityDocuments: {
          create: {
            frontImage: front.data,
            frontType: front.contentType,
            backImage: back.data,
            backType: back.contentType,
            selfie: selfie.data,
            selfieType: selfie.contentType,
            businessRegistration: businessRegistration.data,
            businessRegistrationType: businessRegistration.contentType,
            businessRegistrationName: businessRegistration.fileName,
            businessRegistrationAt: new Date()
          }
        }
      };
    }
    const normalizedNicNumber = makeSelfServiceNic(role);
    const sellerMessengerUrl = normalizeOptionalUrl(messengerUrl);
    const sellerFacebookUrl = normalizeOptionalUrl(facebookUrl);

    // Email is optional; only require mail delivery when the registrant provides an address.
    if (email && !isEmailConfigured()) {
      return res.status(503).json({ code: 'SMTP_NOT_CONFIGURED', message: 'Email delivery is not configured on the server.' });
    }

    // Email checking is optional and every new account is logged in and usable straight away, so an account
    // with an unchecked email is a real account (it may already have orders or a shop). It must never be
    // deleted here: a phone number or email that is already used simply can't be used again.
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          ...(phoneLookupValues(phone).length ? [{ phoneHash: personalData.phoneLookup(phone) }] : []),
          ...(email ? [{ emailHash: personalData.emailLookup(email) }] : [])
        ]
      },
      select: { id: true }
    });
    if (existingUser) {
      return res.status(400).json({ message: 'Email හෝ Phone අංකය දැනටමත් ලියාපදිංචි වී ඇත.' });
    }

    const nicData = role === 'SELLER' ? nicVault.protect(nicNumberInput) : null;
    if (nicData) {
      const holder = await prisma.sellerProfile.findFirst({
        where: { OR: [{ nicHash: nicData.nicHash }, { nicNumber: nicNumberInput }] },
        select: { id: true }
      });
      if (holder) {
        return res.status(409).json({ code: 'NIC_TAKEN', message: 'This NIC number is already registered.' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const profile =
      role === 'SELLER'
        ? {
            sellerProfile: {
              create: {
                businessName: businessName || 'My Business',
                businessType,
                district: district || 'Colombo',
                // Every new seller waits for an admin to review her NIC and selfie, with or without an email.
                status: 'PENDING',
                // The real NIC is kept only encrypted (nicData); this unique column gets a placeholder.
                nicNumber: `SELF-SELLER-${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
                ...nicData,
                dateOfBirth: nicInfo ? new Date(`${nicInfo.birthDate}T00:00:00.000Z`) : null,
                firstName: profileFirstName || null,
                lastName: profileLastName || null,
                whatsappNo: whatsappNo || phoneInput,
                messengerUrl: sellerMessengerUrl,
                facebookUrl: sellerFacebookUrl,
                description: description || null,
                // NIC photos are stored only in encrypted form (identityDocuments), never as plain images.
                ...identityDocuments
              }
            }
          }
        : {
            customerProfile: {
              create: { fullName: customerFullName, nicNumber: normalizedNicNumber }
            }
          };

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        phone,
        passwordHash,
        role,
        // The liveness selfie is an identity document (kept encrypted in identityDocuments).
        // It is not used as the public profile photo; sellers choose their own profile photo later.
        ...profile
      },
      include: { sellerProfile: true, customerProfile: true, profilePhoto: true }
    });

    // Email verification is optional: if an email was provided and SMTP is configured, send code best-effort
    let emailSent = false;
    let issued = null;
    if (normalizedEmail && isEmailConfigured()) {
      issued = otpStore.issue(verifyKey(user.id));
      if (!issued.error) {
        try {
          const delivery = await sendLoginCode({
            to: user.email,
            businessName: user.sellerProfile ? [profileFirstName, profileLastName].filter(Boolean).join(' ') || user.sellerProfile.businessName : customerFullName,
            code: issued.code,
            minutes: issued.expiresInMinutes,
            purpose: 'verify-email'
          });
          emailSent = delivery?.emailed !== false;
        } catch (mailError) {
          otpStore.discard(verifyKey(user.id));
          console.warn('OPTIONAL_VERIFY_EMAIL_SEND_WARN:', mailError.message);
        }
      }
    }

    setSessionCookie(res, user);

    res.status(201).json({
      message: 'ලියාපදිංචි වීම සාර්ථකයි!',
      verificationRequired: false,
      emailVerificationOptional: true,
      emailSent,
      email: user.email || null,
      sentTo: emailSent && user.email ? maskEmail(user.email) : null,
      expiresInMinutes: issued?.expiresInMinutes || 10,
      resendAfterSeconds: issued?.resendAfterSeconds || 60,
      user: toPublicUser(user),
      ...(emailSent && process.env.EMAIL_DEV_LOG_CODES === 'true' && issued?.code ? { devCode: issued.code } : {})
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ message: 'Email, Phone හෝ NIC අංකය දැනටමත් ලියාපදිංචි වී ඇත.' });
    }
    console.error('REGISTRATION_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// 2. User Login (supports Email or Phone Number + Password)
exports.login = async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.phone || req.body.email || '').trim();
    const password = req.body.password;

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Enter your phone number (or existing email) and password.' });
    }

    const accountFilters = identifier.includes('@')
      ? [{ emailHash: personalData.emailLookup(identifier.toLowerCase()) }]
      : phoneLookupValues(identifier).length ? [{ phoneHash: personalData.phoneLookup(identifier) }] : [];
    if (accountFilters.length === 0) {
      return res.status(400).json({ code: 'INVALID_CREDENTIALS', message: 'Phone/email or password is incorrect.' });
    }
    const user = await prisma.user.findFirst({
      where: { OR: accountFilters },
      include: { sellerProfile: true, customerProfile: true, profilePhoto: { select: { updatedAt: true } } }
    });

    // Admins must use the admin login (email + NIC + emailed code)
    if (!user || user.role === 'SUPER_ADMIN') {
      return res.status(400).json({ code: 'INVALID_CREDENTIALS', message: 'Phone/email or password is incorrect.' });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
      return res.status(429).json({
        code: 'ACCOUNT_LOCKED',
        retryAfterMinutes: minutes,
        message: `Too many wrong passwords. For your safety, this account is paused. Try again in ${minutes} minutes, or use "Forgot password".`
      });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      // Count the wrong password in the database (safe when several attempts arrive at once)
      const counted = await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true }
      });
      if (counted.failedLoginCount >= MAX_FAILED_LOGINS) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOGIN_LOCK_MINUTES * 60000) }
        });
        return res.status(429).json({
          code: 'ACCOUNT_LOCKED',
          retryAfterMinutes: LOGIN_LOCK_MINUTES,
          message: `Too many wrong passwords. For your safety, this account is paused. Try again in ${LOGIN_LOCK_MINUTES} minutes, or use "Forgot password".`
        });
      }
      return res.status(400).json({ code: 'INVALID_CREDENTIALS', message: 'Phone/email or password is incorrect.' });
    }
    if (user.failedLoginCount || user.lockedUntil) {
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }

    if (user.sellerProfile?.removedAt) {
      return res.status(403).json({ code: 'ACCOUNT_REMOVED', message: 'This seller account has been removed.' });
    }
    if (user.removedAt) {
      return res.status(403).json({ code: 'ACCOUNT_REMOVED', message: 'This account has been removed.' });
    }

    setSessionCookie(res, user);

    res.json({
      message: 'සාර්ථකව Log විය!',
      user: toPublicUser(user)
    });
  } catch (error) {
    console.error('LOGIN_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// --- Login with email + NIC, then a one-time code sent to that email (sellers, customers and admins) ---

// Shows "su****@gmail.com" so the user knows where the code went
const maskEmail = (email) => {
  if (!email || !email.includes('@')) return null;
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(name.length - 2, 2))}@${domain}`;
};

const findByEmailAndNic = (role, profile) => (email, nicNumber) => {
  const nicFilter = profile === 'sellerProfile'
    ? { OR: [{ nicNumber: { equals: nicNumber, mode: 'insensitive' } }, ...(nicVault.isValidNic(nicNumber) ? [{ nicHash: nicVault.hash(nicNumber) }] : [])] }
    : { nicNumberHash: personalData.nicLookup(nicNumber) };

  return prisma.user.findFirst({
    where: {
      role,
      removedAt: null,
      emailHash: personalData.emailLookup(email),
      [profile]: { is: nicFilter }
    },
    include: { [profile]: true, profilePhoto: { select: { updatedAt: true } } }
  });
};

const LOGIN_TYPES = {
  seller: {
    role: 'SELLER',
    find: findByEmailAndNic('SELLER', 'sellerProfile'),
    displayName: (user) => user.sellerProfile?.businessName || user.email || 'Seller',
    notFound: { code: 'SELLER_NOT_FOUND', message: 'මෙම Email සහ NIC අංකයට ගැළපෙන ව්‍යවසායිකා ගිණුමක් නොමැත.' },
    sessionLength: '7d'
  },
  customer: {
    role: 'CUSTOMER',
    find: findByEmailAndNic('CUSTOMER', 'customerProfile'),
    displayName: (user) => user.customerProfile?.fullName || user.email || 'Customer',
    notFound: { code: 'CUSTOMER_NOT_FOUND', message: 'මෙම Email සහ NIC අංකයට ගැළපෙන පාරිභෝගික ගිණුමක් නොමැත.' },
    sessionLength: '7d'
  },
  admin: {
    role: 'SUPER_ADMIN',
    find: findByEmailAndNic('SUPER_ADMIN', 'adminProfile'),
    displayName: (user) => user.adminProfile?.fullName || user.email || 'Admin',
    notFound: { code: 'ADMIN_NOT_FOUND', message: 'මෙම Email සහ NIC අංකයට ගැළපෙන පරිපාලක ගිණුමක් නොමැත.' },
    sessionLength: '8h' // admin sessions last one working day
  }
};

const readLoginDetails = (body) => ({
  email: body.email?.trim(),
  nicNumber: body.nicNumber?.trim().toUpperCase()
});

// Step 1 - check email + NIC and email a 6-digit code
const requestLoginCode = (type) => async (req, res) => {
  try {
    const { email, nicNumber } = readLoginDetails(req.body);

    if (!email || !nicNumber) {
      return res.status(400).json({ code: 'MISSING_DETAILS', message: 'Email සහ NIC අංකය ඇතුළත් කරන්න.' });
    }

    const user = await type.find(email, nicNumber);
    if (!user) {
      if (type.role === 'SUPER_ADMIN') {
        await auditLog.record({ req, adminEmail: email, action: 'ADMIN_LOGIN_UNKNOWN_ACCOUNT' });
      }
      return res.status(404).json(type.notFound);
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        code: 'SMTP_NOT_CONFIGURED',
        message: 'Email delivery is not configured on the server.'
      });
    }

    const issued = otpStore.issue(user.id);
    if (issued.error === 'RESEND_TOO_SOON') {
      return res.status(429).json({ code: issued.error, retryAfter: issued.retryAfter, message: `තත්පර ${issued.retryAfter}කින් නැවත උත්සාහ කරන්න.` });
    }
    if (issued.error === 'TOO_MANY_CODES') {
      return res.status(429).json({ code: issued.error, message: 'ඉල්ලීම් වැඩියි. පැයකින් පසු නැවත උත්සාහ කරන්න.' });
    }

    let delivery;
    try {
      delivery = await sendLoginCode({
        to: user.email,
        businessName: type.displayName(user),
        code: issued.code,
        minutes: issued.expiresInMinutes
      });
    } catch (mailError) {
      otpStore.discard(user.id);
      console.error('LOGIN_CODE_EMAIL_ERROR:', mailError.message);
      console.error('HINT:', explainMailError(mailError));
      return res.status(502).json({ code: 'EMAIL_FAILED', message: 'Email එක යැවීමට නොහැකි විය. පසුව නැවත උත්සාහ කරන්න.' });
    }

    res.json({
      message: 'Login කේතය ඔබේ email වෙත යවන ලදී.',
      sentTo: delivery.emailed ? maskEmail(user.email) : null,
      emailed: delivery.emailed,
      expiresInMinutes: issued.expiresInMinutes,
      resendAfterSeconds: issued.resendAfterSeconds
    });
  } catch (error) {
    console.error('LOGIN_CODE_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// Step 2 - check the code and log in
const verifyLoginCode = (type) => async (req, res) => {
  try {
    const { email, nicNumber } = readLoginDetails(req.body);
    const code = String(req.body.code || '').trim();

    if (!email || !nicNumber || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'ඉලක්කම් 6ක කේතය ඇතුළත් කරන්න.' });
    }

    const user = await type.find(email, nicNumber);
    if (!user) {
      return res.status(404).json(type.notFound);
    }

    const result = otpStore.verify(user.id, code);
    const isAdmin = type.role === 'SUPER_ADMIN';
    if (result !== 'OK' && isAdmin) {
      await auditLog.record({ req, adminUserId: user.id, adminEmail: user.email, action: 'ADMIN_LOGIN_FAILED', details: { reason: result } });
    }
    if (result !== 'OK') {
      const messages = {
        NO_CODE: 'කරුණාකර නව කේතයක් ඉල්ලන්න.',
        CODE_EXPIRED: 'කේතය කල් ඉකුත් වී ඇත. නව කේතයක් ඉල්ලන්න.',
        WRONG_CODE: 'කේතය වැරදියි. නැවත උත්සාහ කරන්න.',
        TOO_MANY_ATTEMPTS: 'වැරදි උත්සාහයන් වැඩියි. නව කේතයක් ඉල්ලන්න.'
      };
      return res.status(400).json({ code: result, message: messages[result] });
    }

    if (isAdmin) {
      // Start the inactivity clock (an admin is logged out after 30 minutes without activity)
      await prisma.adminProfile.update({ where: { userId: user.id }, data: { lastActiveAt: new Date() } });
      await auditLog.record({ req, adminUserId: user.id, adminEmail: user.email, action: 'ADMIN_LOGIN' });
    }
    setSessionCookie(res, user, type.sessionLength);

    res.json({
      message: 'සාර්ථකව Log විය!',
      user: toPublicUser(user)
    });
  } catch (error) {
    console.error('LOGIN_VERIFY_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// --- Email verification: the code emailed at sign-up proves the email address is the person's own ---

const verifyKey = (userId) => `verify:${userId}`;

const findUnverifiedUser = (email) =>
  prisma.user.findFirst({
    where: { emailHash: personalData.emailLookup(email), role: { in: SELF_SERVICE_ROLES }, emailVerifiedAt: null, removedAt: null },
    include: { sellerProfile: true, customerProfile: true }
  });

// Check the code, mark the email as verified, approve the account, and log the new user in
exports.verifyEmail = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'Enter the 6-digit code.' });
    }

    const user = await findUnverifiedUser(email);
    if (!user) {
      const alreadyVerified = await prisma.user.findFirst({ where: { emailHash: personalData.emailLookup(email), emailVerifiedAt: { not: null } }, select: { id: true } });
      return res.status(alreadyVerified ? 409 : 400).json({ code: alreadyVerified ? 'ALREADY_VERIFIED' : 'WRONG_CODE', message: alreadyVerified ? 'This email is already verified. Please log in.' : 'The code is not valid.' });
    }

    const result = otpStore.verify(verifyKey(user.id), code);
    if (result !== 'OK') {
      return res.status(400).json({ code: result, message: 'The code is not valid. Please ask for a new one.' });
    }

    const isSeller = user.role === 'SELLER';
    // Verifying an email only proves the address. Seller approval stays with the admin identity review.
    const verified = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
      include: { sellerProfile: true, customerProfile: true, profilePhoto: { select: { updatedAt: true } } }
    });

    setSessionCookie(res, verified);

    res.json({
      message: isSeller
        ? 'Your email is verified. Your seller account will be active once an admin has checked your NIC and photo.'
        : 'Your email is verified.',
      user: toPublicUser(verified)
    });
  } catch (error) {
    console.error('VERIFY_EMAIL_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Send the code again (the same answer whether or not a waiting account exists)
exports.resendVerification = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim();
    if (!email) {
      return res.status(400).json({ code: 'MISSING_DETAILS', message: 'Enter your email.' });
    }
    if (!isEmailConfigured()) {
      return res.status(503).json({ code: 'SMTP_NOT_CONFIGURED', message: 'Email delivery is not configured on the server.' });
    }

    const user = await findUnverifiedUser(email);
    if (user) {
      const issued = otpStore.issue(verifyKey(user.id));
      if (!issued.error) {
        try {
          await sendLoginCode({
            to: user.email,
            businessName: user.customerProfile?.fullName || [user.sellerProfile?.firstName, user.sellerProfile?.lastName].filter(Boolean).join(' ') || user.sellerProfile?.businessName,
            code: issued.code,
            minutes: issued.expiresInMinutes,
            purpose: 'verify-email'
          });
        } catch (mailError) {
          otpStore.discard(verifyKey(user.id));
          console.error('VERIFY_EMAIL_RESEND_ERROR:', mailError.message);
          console.error('HINT:', explainMailError(mailError));
        }
      }
    }

    res.json({ message: 'If this email is waiting to be verified, a new code has been sent.', expiresInMinutes: 10, resendAfterSeconds: 60 });
  } catch (error) {
    console.error('RESEND_VERIFICATION_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// --- Forgot password: a 6-digit code by email, or by SMS for people who have no email ---

// Reset codes are kept apart from login codes
const resetKey = (userId) => `reset:${userId}`;

// The account is found by email or by phone number (the phone works for everyone, with or without email)
const readResetIdentity = (body = {}) => {
  const email = String(body.email || '').trim().toLowerCase();
  if (email) return { email };
  const phone = normalizeSriLankanPhone(body.phone);
  if (phone) return { phone };
  return body.phone ? { invalidPhone: true } : {};
};
const resetLookup = (identity) =>
  identity.email ? { emailHash: personalData.emailLookup(identity.email) } : { phoneHash: personalData.phoneLookup(identity.phone) };

// Customers and sellers only (admins use their own login). Removed accounts cannot reset.
const findResettableUser = async (identity, role) => {
  if (!identity.email && !identity.phone) return null;
  const roleFilter = role && ['CUSTOMER', 'SELLER'].includes(role) ? { role } : { role: { in: ['CUSTOMER', 'SELLER'] } };
  const user = await prisma.user.findFirst({
    where: { ...resetLookup(identity), ...roleFilter, removedAt: null },
    include: { sellerProfile: true, customerProfile: true }
  });
  return user && !user.sellerProfile?.removedAt ? user : null;
};

// Step 1 - send a 6-digit code to the registered email, or by SMS to the registered phone
exports.requestPasswordReset = async (req, res) => {
  try {
    const identity = readResetIdentity(req.body);
    const byPhone = Boolean(identity.phone);
    const requestedRole = req.body?.role ? String(req.body.role).toUpperCase() : null;

    if (identity.invalidPhone) {
      return res.status(400).json({ code: 'INVALID_PHONE', message: 'Enter a valid Sri Lankan phone number.' });
    }
    if (!identity.email && !identity.phone) {
      return res.status(400).json({ code: 'MISSING_DETAILS', message: 'Enter your phone number or email address.' });
    }
    if (!byPhone && !isEmailConfigured()) {
      return res.status(503).json({ code: 'SMTP_NOT_CONFIGURED', message: 'Email delivery is not configured on the server.' });
    }
    if (byPhone && !sms.canSendResetCodes()) {
      return res.status(503).json({ code: 'SMS_NOT_CONFIGURED', message: 'Codes by SMS are not set up yet. Please contact the Ministry to reset your password.' });
    }

    let user = await findResettableUser(identity, requestedRole);

    // If not found in the selected role, check if registered in the other role
    if (!user) {
      const otherUser = await findResettableUser(identity, null);
      if (otherUser) {
        const correctRoleName = otherUser.role === 'SELLER' ? 'Seller' : 'Customer';
        return res.status(400).json({
          code: 'WRONG_ROLE',
          role: correctRoleName,
          message: `This ${byPhone ? 'phone number' : 'email'} is registered as a ${correctRoleName}. Please switch to the ${correctRoleName} tab above.`
        });
      }
      return res.status(404).json({
        code: byPhone ? 'PHONE_NOT_FOUND' : 'ACCOUNT_NOT_FOUND',
        message: byPhone
          ? 'No account is registered with this phone number.'
          : 'No registered account found with this email. You can only recover your account through the original email address you registered with.'
      });
    }

    const issued = otpStore.issue(resetKey(user.id));
    if (issued.error === 'RESEND_TOO_SOON') {
      return res.status(429).json({ code: issued.error, retryAfter: issued.retryAfter });
    }
    if (issued.error === 'TOO_MANY_CODES') {
      return res.status(429).json({ code: issued.error });
    }

    if (byPhone) {
      const lang = ['si', 'ta', 'en'].includes(req.body?.lang) ? req.body.lang : 'si';
      const result = await sms.sendPasswordResetCode(user.phone, issued.code, issued.expiresInMinutes, lang);
      if (result !== 'sent' && result !== 'logged') {
        otpStore.discard(resetKey(user.id));
        return res.status(502).json({ code: 'SMS_FAILED', message: 'Could not send the SMS. Please try again later.' });
      }
      return res.json({
        success: true,
        message: 'A 6-digit code has been sent by SMS.',
        via: 'sms',
        sentTo: sms.maskPhone(user.phone),
        // false only in local development, where the code is printed in the backend terminal
        emailed: result === 'sent',
        expiresInMinutes: issued.expiresInMinutes,
        resendAfterSeconds: issued.resendAfterSeconds
      });
    }

    let delivery;
    const recipientName =
      [user.sellerProfile?.firstName, user.sellerProfile?.lastName].filter(Boolean).join(' ') ||
      user.sellerProfile?.businessName ||
      user.customerProfile?.fullName ||
      (user.role === 'CUSTOMER' ? 'Customer' : 'Seller');
    try {
      delivery = await sendLoginCode({
        to: user.email,
        businessName: recipientName,
        code: issued.code,
        minutes: issued.expiresInMinutes,
        purpose: 'password-reset'
      });
    } catch (mailError) {
      otpStore.discard(resetKey(user.id));
      console.error('PASSWORD_RESET_EMAIL_ERROR:', mailError.message);
      console.error('HINT:', explainMailError(mailError));
      return res.status(502).json({ code: 'EMAIL_FAILED', message: 'Could not send the password reset email.' });
    }

    return res.json({
      success: true,
      message: 'A 6-digit verification code has been sent to your registered Gmail.',
      via: 'email',
      sentTo: maskEmail(user.email),
      email: user.email,
      emailed: delivery.emailed,
      expiresInMinutes: issued.expiresInMinutes,
      resendAfterSeconds: issued.resendAfterSeconds,
      ...(process.env.EMAIL_DEV_LOG_CODES === 'true' ? { devCode: issued.code } : {})
    });
  } catch (error) {
    console.error('PASSWORD_RESET_REQUEST_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Step 2 - verify whether the 6-digit OTP code is correct before showing the new password form
exports.verifyPasswordResetCode = async (req, res) => {
  try {
    const identity = readResetIdentity(req.body);
    const code = String(req.body?.code || '').trim();
    const role = req.body?.role ? String(req.body.role).toUpperCase() : null;

    if ((!identity.email && !identity.phone) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'Enter the 6-digit code.' });
    }

    const user = await findResettableUser(identity, role);
    if (!user) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'The code is not valid. Please ask for a new one.' });
    }

    const result = otpStore.verify(resetKey(user.id), code);
    if (result !== 'OK') {
      return res.status(400).json({ code: result, message: 'The code is not valid. Please ask for a new one.' });
    }

    // Generate a temporary JWT reset token valid for 15 minutes
    const resetToken = jwt.sign(
      // sessionVersion makes the token work only once: saving a new password increases it
      // via: a code sent by email also proves the email address is the person's own
      { userId: user.id, purpose: 'PASSWORD_RESET', sessionVersion: user.sessionVersion, via: identity.email ? 'email' : 'sms' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    return res.json({
      success: true,
      verified: true,
      resetToken,
      message: 'Code verified successfully.'
    });
  } catch (error) {
    console.error('VERIFY_PASSWORD_RESET_CODE_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Step 3 - check the resetToken (or code fallback) and save the new password
exports.resetPassword = async (req, res) => {
  try {
    const identity = readResetIdentity(req.body);
    const code = String(req.body?.code || '').trim();
    const resetToken = req.body?.resetToken;
    let provedEmail = Boolean(identity.email);
    const newPassword = req.body?.newPassword;

    if (!isStrongPassword(newPassword)) {
      return res.status(400).json({
        code: 'WEAK_PASSWORD',
        message: 'Password must have at least 8 characters, one capital letter, and one number or symbol.'
      });
    }

    let user = null;

    if (resetToken) {
      let decodedSessionVersion;
      try {
        const decoded = jwt.verify(resetToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (decoded.purpose !== 'PASSWORD_RESET') {
          return res.status(400).json({ code: 'INVALID_TOKEN', message: 'Invalid or expired session. Please request a new code.' });
        }
        decodedSessionVersion = decoded.sessionVersion ?? 0;
        provedEmail = decoded.via !== 'sms';
        user = await prisma.user.findFirst({
          where: { id: decoded.userId, removedAt: null },
          include: { sellerProfile: true, customerProfile: true }
        });
      } catch (tokenErr) {
        return res.status(400).json({ code: 'CODE_EXPIRED', message: 'Verification session expired. Please request a new code.' });
      }
      if (user && decodedSessionVersion !== user.sessionVersion) {
        return res.status(400).json({ code: 'CODE_EXPIRED', message: 'Verification session expired. Please request a new code.' });
      }
    } else {
      if ((!identity.email && !identity.phone) || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ code: 'WRONG_CODE', message: 'Enter the 6-digit code.' });
      }
      user = await findResettableUser(identity);
      const result = user ? otpStore.verify(resetKey(user.id), code) : 'WRONG_CODE';
      if (result !== 'OK') {
        return res.status(400).json({ code: result, message: 'The code is not valid. Please ask for a new one.' });
      }
    }

    if (!user) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'User not found or code expired.' });
    }

    // Changing a password never changes a seller's approval status.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(newPassword, 10),
        // Only a code that went to the email proves the email is theirs; an SMS code proves the phone
        emailVerifiedAt: user.emailVerifiedAt || (provedEmail && user.email ? new Date() : null),
        sessionVersion: { increment: 1 },
        failedLoginCount: 0,
        lockedUntil: null
      }
    });
    clearSessionCookies(res);
    res.json({ message: 'Your password was changed. You can log in now.' });
  } catch (error) {
    console.error('PASSWORD_RESET_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.requestSellerLoginCode = requestLoginCode(LOGIN_TYPES.seller);
exports.verifySellerLoginCode = verifyLoginCode(LOGIN_TYPES.seller);
exports.requestCustomerLoginCode = requestLoginCode(LOGIN_TYPES.customer);
exports.verifyCustomerLoginCode = verifyLoginCode(LOGIN_TYPES.customer);
exports.requestAdminLoginCode = requestLoginCode(LOGIN_TYPES.admin);
exports.verifyAdminLoginCode = verifyLoginCode(LOGIN_TYPES.admin);

// The logged-in user's latest details (e.g. approval status for the dashboard)
exports.me = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      include: { sellerProfile: true, customerProfile: true, adminProfile: true, profilePhoto: { select: { updatedAt: true } } }
    });

    if (!user) {
      return res.status(401).json({ message: 'ගිණුම සොයාගත නොහැක. නැවත Log වන්න.' });
    }

    res.json({ user: toPublicUser(user) });
  } catch (error) {
    console.error('ME_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// --- Change your own email or phone number (logged-in sellers and customers) ---

const ALL_PROFILES = { sellerProfile: true, customerProfile: true, adminProfile: true };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanPhone = (value) => String(value || '').replace(/[\s-]/g, '');
const nameOf = (user) =>
  user.sellerProfile?.businessName || user.customerProfile?.fullName || user.adminProfile?.fullName;

// The new email waiting for its code. The code itself is kept by otpStore under its own key,
// so login codes and email-change codes never mix, and the same "1 per minute, 5 per hour" limits apply.
const pendingEmails = new Map(); // userId -> new email
const emailChangeKey = (userId) => `email-change:${userId}`;

// Phone number, and for sellers the WhatsApp number customers order on.
// No code is needed: the user is logged in, and nothing here is used to log in.
exports.updatePhone = async (req, res) => {
  try {
    const phone = normalizeSriLankanPhone(req.body.phone);
    if (!phone) {
      return res.status(400).json({ code: 'INVALID_PHONE', message: 'දුරකථන අංකය වලංගු නොවේ.' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.userId }, include: ALL_PROFILES });
    if (!user) {
      return res.status(401).json({ message: 'ගිණුම සොයාගත නොහැක. නැවත Log වන්න.' });
    }

    const data = { phone };
    if (user.role === 'SELLER') {
      const whatsappNo = req.body.whatsappNo === undefined ? phone : cleanPhone(req.body.whatsappNo);
      if (!PHONE_PATTERN.test(whatsappNo)) {
        return res.status(400).json({ code: 'INVALID_WHATSAPP', message: 'WhatsApp අංකය වලංගු නොවේ.' });
      }

      const messengerUrl = normalizeOptionalUrl(req.body.messengerUrl);
      const facebookUrl = normalizeOptionalUrl(req.body.facebookUrl);
      data.sellerProfile = {
        update: {
          whatsappNo,
          ...(messengerUrl !== null ? { messengerUrl } : {}),
          ...(facebookUrl !== null ? { facebookUrl } : {})
        }
      };
    }

    if (
      phone !== normalizeSriLankanPhone(user.phone) &&
      (await prisma.user.findFirst({ where: { phoneHash: personalData.phoneLookup(phone), NOT: { id: user.id } } }))
    ) {
      return res.status(400).json({ code: 'PHONE_TAKEN', message: 'මෙම දුරකථන අංකය වෙනත් ගිණුමක් භාවිත කරයි.' });
    }

    const updated = await prisma.user.update({ where: { id: user.id }, data, include: ALL_PROFILES });
    res.json({ message: 'දුරකථන අංකය යාවත්කාලීන කරන ලදී.', user: toPublicUser(updated) });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ code: 'PHONE_TAKEN', message: 'මෙම දුරකථන අංකය වෙනත් ගිණුමක් භාවිත කරයි.' });
    }
    console.error('UPDATE_PHONE_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// Email step 1 - send a code to the NEW address, so a typo can't lock anyone out of their account
exports.requestEmailChangeCode = async (req, res) => {
  try {
    const newEmail = req.body.newEmail?.trim();
    if (!newEmail || !EMAIL_PATTERN.test(newEmail)) {
      return res.status(400).json({ code: 'INVALID_EMAIL', message: 'වලංගු email ලිපිනයක් ඇතුළත් කරන්න.' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.userId }, include: ALL_PROFILES });
    if (!user) {
      return res.status(401).json({ message: 'ගිණුම සොයාගත නොහැක. නැවත Log වන්න.' });
    }
    if (user.email && newEmail.toLowerCase() === user.email.toLowerCase()) {
      return res.status(400).json({ code: 'SAME_EMAIL', message: 'මෙය දැනටමත් ඔබේ email ලිපිනයයි.' });
    }
    const taken = await prisma.user.findFirst({
      where: { emailHash: personalData.emailLookup(newEmail), NOT: { id: user.id } }
    });
    if (taken) {
      return res.status(400).json({ code: 'EMAIL_TAKEN', message: 'මෙම email ලිපිනය වෙනත් ගිණුමක් භාවිත කරයි.' });
    }

    const key = emailChangeKey(user.id);
    const issued = otpStore.issue(key);
    if (issued.error === 'RESEND_TOO_SOON') {
      return res.status(429).json({ code: issued.error, retryAfter: issued.retryAfter, message: `තත්පර ${issued.retryAfter}කින් නැවත උත්සාහ කරන්න.` });
    }
    if (issued.error === 'TOO_MANY_CODES') {
      return res.status(429).json({ code: issued.error, message: 'ඉල්ලීම් වැඩියි. පැයකින් පසු නැවත උත්සාහ කරන්න.' });
    }

    let delivery;
    try {
      delivery = await sendLoginCode({
        to: newEmail,
        businessName: nameOf(user),
        code: issued.code,
        minutes: issued.expiresInMinutes,
        purpose: 'email-change'
      });
    } catch (mailError) {
      otpStore.discard(key);
      console.error('EMAIL_CHANGE_CODE_ERROR:', mailError.message);
      console.error('HINT:', explainMailError(mailError));
      return res.status(502).json({ code: 'EMAIL_FAILED', message: 'Email එක යැවීමට නොහැකි විය. පසුව නැවත උත්සාහ කරන්න.' });
    }

    pendingEmails.set(user.id, newEmail);
    res.json({
      message: 'තහවුරු කිරීමේ කේතය නව email ලිපිනයට යවන ලදී.',
      emailed: delivery.emailed,
      sentTo: delivery.emailed ? maskEmail(newEmail) : null,
      expiresInMinutes: issued.expiresInMinutes,
      resendAfterSeconds: issued.resendAfterSeconds
    });
  } catch (error) {
    console.error('EMAIL_CHANGE_REQUEST_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// Email step 2 - check the code, then switch the account to the new address
exports.verifyEmailChange = async (req, res) => {
  try {
    const userId = req.user.userId;
    const newEmail = req.body.newEmail?.trim();
    const code = String(req.body.code || '').trim();

    if (!newEmail || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ code: 'WRONG_CODE', message: 'ඉලක්කම් 6ක කේතය ඇතුළත් කරන්න.' });
    }

    // The code only works for the address it was sent to
    const pending = pendingEmails.get(userId);
    if (!pending || pending.toLowerCase() !== newEmail.toLowerCase()) {
      return res.status(400).json({ code: 'NO_CODE', message: 'කරුණාකර නව කේතයක් ඉල්ලන්න.' });
    }

    const result = otpStore.verify(emailChangeKey(userId), code);
    if (result !== 'OK') {
      if (result !== 'WRONG_CODE') pendingEmails.delete(userId);
      const messages = {
        NO_CODE: 'කරුණාකර නව කේතයක් ඉල්ලන්න.',
        CODE_EXPIRED: 'කේතය කල් ඉකුත් වී ඇත. නව කේතයක් ඉල්ලන්න.',
        WRONG_CODE: 'කේතය වැරදියි. නැවත උත්සාහ කරන්න.',
        TOO_MANY_ATTEMPTS: 'වැරදි උත්සාහයන් වැඩියි. නව කේතයක් ඉල්ලන්න.'
      };
      return res.status(400).json({ code: result, message: messages[result] });
    }
    pendingEmails.delete(userId);

    // Someone may have registered with this address while the code was on its way
    const taken = await prisma.user.findFirst({
      where: { emailHash: personalData.emailLookup(pending), NOT: { id: userId } }
    });
    if (taken) {
      return res.status(400).json({ code: 'EMAIL_TAKEN', message: 'මෙම email ලිපිනය වෙනත් ගිණුමක් භාවිත කරයි.' });
    }

    const updated = await prisma.user.update({ where: { id: userId }, data: { email: pending }, include: ALL_PROFILES });
    // A login code still waiting was sent to the old address; the next one goes to the new address
    otpStore.forget(userId);
    res.json({ message: 'Email ලිපිනය වෙනස් කරන ලදී.', user: toPublicUser(updated) });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ code: 'EMAIL_TAKEN', message: 'මෙම email ලිපිනය වෙනත් ගිණුමක් භාවිත කරයි.' });
    }
    if (error.code === 'P2025') {
      return res.status(401).json({ message: 'ගිණුම සොයාගත නොහැක. නැවත Log වන්න.' });
    }
    console.error('EMAIL_CHANGE_VERIFY_ERROR:', error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// Scan NIC photos via OCR and extract NIC number and Date of Birth
// At most this many NIC photos are read at the same time, so sign-ups can't tie up the whole server.
const MAX_CONCURRENT_NIC_SCANS = 2;
const MAX_NIC_SCAN_IMAGE_BYTES = 3 * 1024 * 1024;
let activeNicScans = 0;

// A NIC photo for OCR: a JPEG, PNG or WebP data URL of a sensible size, or null
const readScanImage = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const match = value.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  const bytes = Buffer.from(match[1], 'base64');
  return bytes.length > 0 && bytes.length <= MAX_NIC_SCAN_IMAGE_BYTES ? bytes : null;
};

exports.scanNic = async (req, res) => {
  const front = readScanImage(req.body?.frontImage ?? req.body?.image);
  const back = readScanImage(req.body?.backImage);
  if (front === null || back === null) {
    return res.status(400).json({ success: false, code: 'INVALID_IMAGE', message: 'Upload a JPG, PNG or WebP photo of up to 3 MB.' });
  }
  if (!front && !back) {
    return res.status(400).json({ success: false, message: 'Image data is required.' });
  }
  if (activeNicScans >= MAX_CONCURRENT_NIC_SCANS) {
    return res.status(503).json({ success: false, code: 'SCANNER_BUSY', message: 'The NIC reader is busy. Please try again in a moment or type your NIC number.' });
  }

  activeNicScans += 1;
  try {

    let result = null;
    let combinedText = '';

    // 1. Try front photo first
    if (front) {
      try {
        const frontRes = await scanNicImage(front);
        combinedText += (frontRes.rawText || '') + '\n';
        if (frontRes.extracted) {
          result = frontRes.extracted;
        }
      } catch (frontErr) {
        console.warn('Front OCR scan error:', frontErr.message);
      }
    }

    // 2. If front did not yield NIC, try back photo
    if (!result && back) {
      try {
        const backRes = await scanNicImage(back);
        combinedText += (backRes.rawText || '') + '\n';
        if (backRes.extracted) {
          result = backRes.extracted;
        }
      } catch (backErr) {
        console.warn('Back OCR scan error:', backErr.message);
      }
    }

    if (!result) {
      return res.json({
        success: false,
        message: 'Could not detect a valid Sri Lankan NIC number in the uploaded photos.',
        rawText: combinedText.trim()
      });
    }

    const isFemale = result.info.gender === 'female';
    return res.json({
      success: true,
      nicNumber: result.nic,
      gender: result.info.gender,
      isFemale,
      birthDate: result.info.birthDate,
      message: isFemale
        ? 'NIC number and Date of Birth successfully extracted.'
        : 'Male NIC detected. Only female entrepreneurs can register as sellers on Lanka Women E-Market.'
    });
  } catch (error) {
    console.error('SCAN_NIC_ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to process NIC image.' });
  } finally {
    activeNicScans -= 1;
  }
};
