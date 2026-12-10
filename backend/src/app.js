const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
require('dotenv').config();

if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET) < 32) {
  if (process.env.NODE_ENV === 'production') {
    console.error('JWT_SECRET must be configured with a random value of at least 32 bytes.');
    process.exit(1);
  } else {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'fallback_development_jwt_secret_32bytes_long_minimum!';
  }
}

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const adminRoutes = require('./routes/adminRoutes');
const orderRoutes = require('./routes/orderRoutes');
const complaintRoutes = require('./routes/complaintRoutes');
const siteRoutes = require('./routes/siteRoutes');
const profileRoutes = require('./routes/profileRoutes');
const customerRoutes = require('./routes/customerRoutes');
const sellerRoutes = require('./routes/sellerRoutes');
const learningRoutes = require('./routes/learningRoutes');
const ttsRoutes = require('./routes/ttsRoutes');
const { getEmailProvider, isEmailConfigured } = require('./utils/mailer');
const nicVault = require('./utils/nicVault');
const { encryptExistingPersonalData } = require('./utils/encryptExistingPersonalData');

const app = express();
try {
  nicVault.validateKey();
} catch (error) {
  if (process.env.NODE_ENV === 'production') {
    console.error(error.message);
    process.exit(1);
  } else {
    console.warn('NIC Vault warning:', error.message);
  }
}

const { COOKIE_SAME_SITE } = require('./utils/authCookies');
if (!['lax', 'strict', 'none'].includes(COOKIE_SAME_SITE)) {
  console.error('AUTH_COOKIE_SAME_SITE must be lax, strict, or none.');
  process.exit(1);
}
if (COOKIE_SAME_SITE === 'none' && process.env.NODE_ENV !== 'production') {
  console.error('AUTH_COOKIE_SAME_SITE=none requires NODE_ENV=production and HTTPS.');
  process.exit(1);
}
// Uploaded photo links are saved with this address, so production must not take it from the request's Host header
if (process.env.NODE_ENV === 'production') {
  let publicApiUrl;
  try {
    publicApiUrl = new URL(process.env.PUBLIC_API_URL || '');
  } catch {
    publicApiUrl = null;
  }
  if (!publicApiUrl || publicApiUrl.protocol !== 'https:') {
    console.error('PUBLIC_API_URL must be set to the HTTPS address of this API, e.g. https://api.example.com');
    process.exit(1);
  }
}

const proxyHops = process.env.TRUST_PROXY_HOPS;
if (proxyHops) {
  if (!/^[1-5]$/.test(proxyHops)) {
    console.error('TRUST_PROXY_HOPS must be a number from 1 to 5.');
    process.exit(1);
  }
  app.set('trust proxy', Number(proxyHops));
}

const allowedOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);
if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:3000');
  allowedOrigins.add('http://localhost:3001');
} else {
  for (const origin of allowedOrigins) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      console.error('CORS_ALLOWED_ORIGINS must contain exact HTTPS origins.');
      process.exit(1);
    }
    if (parsed.protocol !== 'https:' || parsed.origin !== origin) {
      console.error('CORS_ALLOWED_ORIGINS must contain exact HTTPS origins without paths or wildcards.');
      process.exit(1);
    }
  }
}

const createRateLimiter = (limit, windowMs, skip = () => false) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.method === 'OPTIONS' || skip(req),
  message: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
});

// Behind a reverse proxy (nginx, a load balancer, Cloudflare) every visitor seems to come from the proxy's address
// unless TRUST_PROXY_HOPS is set. Then all visitors share ONE rate limit and the whole site gets "Too many requests".
let proxyWarningShown = Boolean(proxyHops);
app.use((req, res, next) => {
  if (!proxyWarningShown && req.headers['x-forwarded-for']) {
    proxyWarningShown = true;
    console.warn(
      'WARNING: requests arrive through a proxy (X-Forwarded-For is set) but TRUST_PROXY_HOPS is not set. ' +
      'All visitors will share one rate limit. Set TRUST_PROXY_HOPS in backend/.env (usually 1) and restart.'
    );
  }
  next();
});

// Middlewares
app.disable('x-powered-by');
// Smaller replies on slow mobile data: product lists and other text are gzip-compressed (photos are already compressed)
app.use(compression());
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  frameguard: { action: 'deny' },
  hsts: process.env.NODE_ENV === 'production' ? undefined : false,
}));
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
// 15 MB: support NIC card photos, 3D face scans, and home page media
app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());

// When the server starts it first encrypts any personal data saved before encryption was added.
// Until that has finished, API requests get "please try again" so nobody is looked up half-way.
let personalDataReady = false;
app.use('/api', (req, res, next) => {
  if (personalDataReady) return next();
  res.set('Retry-After', '5');
  res.status(503).json({ code: 'STARTING_UP', message: 'The site is starting. Please try again in a few seconds.' });
});

// Routes
app.use('/api', createRateLimiter(600, 15 * 60 * 1000));
// Every page asks /auth/csrf and /auth/me, so those don't count here. The login, code and password routes keep their
// own stricter limits (authRoutes.js), and each account locks itself after 10 wrong passwords.
// Many phones on one mobile network share one internet address, so this limit can't be too small.
const isPageCheck = (req) => req.method === 'GET' && (req.path === '/csrf' || req.path === '/me');
app.use('/api/auth', createRateLimiter(200, 15 * 60 * 1000, isPageCheck));
app.use('/api', require('./middlewares/csrfProtection'));
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/sellers', sellerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/site', siteRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/learning', learningRoutes);
app.use('/api/tts', ttsRoutes);

app.get('/', (req, res) => {
  res.json({ message: 'Lanka Women E-Market API is Running Smoothly!' });
});

app.use('/api', (req, res) => {
  res.status(404).json({ code: 'NOT_FOUND', message: 'API route not found.' });
});
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status === 413 ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
  if (status === 500) console.error('API_REQUEST_ERROR:', error?.name || 'Unknown error');
  res.status(status).json({
    code: status === 413 ? 'REQUEST_TOO_LARGE' : status === 400 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR',
    message: status === 413 ? 'Request body is too large.' : status === 400 ? 'Request body is invalid.' : 'Request could not be processed.',
  });
});

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  encryptExistingPersonalData()
    .then(() => {
      personalDataReady = true;
    })
    .catch((error) => {
      console.error('PERSONAL_DATA: could not encrypt existing personal data:', error.message);
      if (process.env.NODE_ENV === 'production') process.exit(1);
      personalDataReady = true;
    });
  if (process.env.NODE_ENV === 'production' && allowedOrigins.size === 0) {
    console.warn('CORS: CORS_ALLOWED_ORIGINS is empty; browser requests from other origins are blocked.');
  }
  console.log(
    isEmailConfigured()
      ? `Email: login codes use the ${getEmailProvider()} provider`
      : 'Email: NOT set up - configure EMAIL_PROVIDER and its settings in backend/.env.'
  );
});

module.exports = { app, server };
