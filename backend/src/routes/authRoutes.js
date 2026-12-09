const express = require('express');
const router = express.Router();
const { rateLimit } = require('express-rate-limit');
const {
  register,
  login,
  verifyEmail,
  resendVerification,
  requestPasswordReset,
  verifyPasswordResetCode,
  resetPassword,
  requestSellerLoginCode,
  verifySellerLoginCode,
  requestCustomerLoginCode,
  verifyCustomerLoginCode,
  requestAdminLoginCode,
  verifyAdminLoginCode,
  me,
  updatePhone,
  requestEmailChangeCode,
  verifyEmailChange,
  scanNic
} = require('../controllers/authController');
const jwt = require('jsonwebtoken');
const prisma = require('../config/db');
const authMiddleware = require('../middlewares/authmiddleware');
const { clearSessionCookies, getCsrfToken } = require('../utils/authCookies');
const auditLog = require('../utils/auditLog');

const createAuthLimiter = (limit, windowMs) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.' },
});
const authAttemptLimiter = createAuthLimiter(20, 15 * 60 * 1000);
const registerLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const resendVerificationLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const passwordResetLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const sellerLoginCodeLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const customerLoginCodeLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const adminLoginCodeLimiter = createAuthLimiter(20, 60 * 60 * 1000);
const emailChangeCodeLimiter = createAuthLimiter(20, 60 * 60 * 1000);
// NIC photo reading (OCR) is slow and CPU-heavy, and it runs before login during seller sign-up,
// so each visitor gets a small number of scans. Typing the NIC by hand always works.
const scanNicLimiter = createAuthLimiter(10, 15 * 60 * 1000);

router.get('/csrf', getCsrfToken);
// Logging out ends the session on the server too: the account's session version goes up, so the old
// login cookie (or a copy of it) stops working straight away, on every device where the account was logged in.
router.post('/logout', async (req, res) => {
  let token = req.cookies?.lw_session;
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7);
  }
  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      await prisma.user.updateMany({
        where: { id: decoded.userId, sessionVersion: decoded.sessionVersion ?? 0 },
        data: { sessionVersion: { increment: 1 } }
      });
      if (decoded.role === 'SUPER_ADMIN') {
        await auditLog.record({ req, adminUserId: decoded.userId, action: 'ADMIN_LOGOUT' });
      }
    } catch (error) {
      // An expired or invalid token is already unusable; just clear the cookies.
      if (error.name !== 'JsonWebTokenError' && error.name !== 'TokenExpiredError' && error.name !== 'NotBeforeError') {
        console.error('LOGOUT_ERROR:', error);
      }
    }
  }
  clearSessionCookies(res);
  res.json({ message: 'Logged out.' });
});

router.post('/scan-nic', scanNicLimiter, scanNic);
router.post('/register', registerLimiter, register);
router.post('/login', authAttemptLimiter, login);
router.post('/verify-email', authAttemptLimiter, verifyEmail);
router.post('/resend-verification', resendVerificationLimiter, resendVerification);
router.post('/forgot-password', passwordResetLimiter, requestPasswordReset);
router.post('/verify-reset-code', authAttemptLimiter, verifyPasswordResetCode);
router.post('/reset-password', authAttemptLimiter, resetPassword);

// Seller login: email + NIC, then the 6-digit code sent by email
router.post('/seller-login/request-code', sellerLoginCodeLimiter, requestSellerLoginCode);
router.post('/seller-login/verify-code', authAttemptLimiter, verifySellerLoginCode);

// Customer login works the same way
router.post('/customer-login/request-code', customerLoginCodeLimiter, requestCustomerLoginCode);
router.post('/customer-login/verify-code', authAttemptLimiter, verifyCustomerLoginCode);

// Admins log in like sellers. New admin accounts are added on the server with `npm run add-admin`.
router.post('/admin-login/request-code', adminLoginCodeLimiter, requestAdminLoginCode);
router.post('/admin-login/verify-code', authAttemptLimiter, verifyAdminLoginCode);

router.get('/me', authMiddleware, me);

router.patch('/update-phone', authMiddleware, updatePhone);
router.post('/request-email-change', authMiddleware, emailChangeCodeLimiter, requestEmailChangeCode);
router.post('/verify-email-change', authMiddleware, authAttemptLimiter, verifyEmailChange);
// The "My contact details" box on the account and seller dashboard pages uses these addresses
router.patch('/me/phone', authMiddleware, updatePhone);
router.post('/me/email/request-code', authMiddleware, emailChangeCodeLimiter, requestEmailChangeCode);
router.post('/me/email/verify-code', authMiddleware, authAttemptLimiter, verifyEmailChange);

module.exports = router;
