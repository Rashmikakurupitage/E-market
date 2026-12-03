const jwt = require('jsonwebtoken');
const prisma = require('../config/db');
const auditLog = require('../utils/auditLog');

// An admin who does nothing in the portal for this long is logged out (on every device).
const ADMIN_IDLE_LIMIT_MS = 30 * 60 * 1000;
// lastActiveAt is saved at most once a minute, to keep database writes low
const ADMIN_ACTIVITY_WRITE_MS = 60 * 1000;

module.exports = async (req, res, next) => {
  let token = req.cookies?.lw_session;
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'ඇතුළු වීමට අවසර නැත. Session එක නොමැත.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    return res.status(401).json({ message: 'අවලංගු හෝ කල්ඉකුත් වූ Token එකකි.' });
  }
  // Only login tokens are accepted here (a password-reset token has a "purpose" and is not a login)
  if (!decoded || typeof decoded !== 'object' || decoded.purpose || !decoded.userId || !decoded.role) {
    return res.status(401).json({ message: 'අවලංගු හෝ කල්ඉකුත් වූ Token එකකි.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { role: true, removedAt: true, sessionVersion: true, email: true, adminProfile: { select: { lastActiveAt: true } } },
    });
    if (
      !user ||
      user.role !== decoded.role ||
      (decoded.sessionVersion ?? 0) !== user.sessionVersion ||
      user.removedAt
    ) {
      return res.status(401).json({ message: 'Your session is no longer valid. Please log in again.' });
    }

    // A seller removed by an administrator cannot keep using an earlier session.
    if (decoded.role === 'SELLER') {
      const seller = await prisma.sellerProfile.findUnique({ where: { userId: decoded.userId }, select: { removedAt: true } });
      if (seller?.removedAt) {
        return res.status(403).json({ code: 'ACCOUNT_REMOVED', message: 'This seller account has been removed.' });
      }
    }

    if (decoded.role === 'CUSTOMER') {
      if (user.removedAt) {
        return res.status(403).json({ code: 'ACCOUNT_REMOVED', message: 'This customer account has been removed.' });
      }
    }

    if (decoded.role === 'SUPER_ADMIN') {
      const now = Date.now();
      const lastActiveAt = user.adminProfile?.lastActiveAt?.getTime();
      if (!lastActiveAt || now - lastActiveAt > ADMIN_IDLE_LIMIT_MS) {
        // End the session everywhere, so a laptop left open stops working
        await prisma.user.updateMany({
          where: { id: decoded.userId, sessionVersion: user.sessionVersion },
          data: { sessionVersion: { increment: 1 } },
        });
        await auditLog.record({ req, adminUserId: decoded.userId, adminEmail: user.email, action: 'ADMIN_SESSION_IDLE_TIMEOUT' });
        return res.status(401).json({ code: 'SESSION_IDLE', message: 'You were logged out after 30 minutes without activity. Please log in again.' });
      }
      // Automatic refreshes (the dashboard reloads its numbers every minute) don't count as activity
      if (req.get('x-background-refresh') !== '1' && now - lastActiveAt > ADMIN_ACTIVITY_WRITE_MS) {
        await prisma.adminProfile.update({ where: { userId: decoded.userId }, data: { lastActiveAt: new Date(now) } });
      }
      req.admin = { id: decoded.userId, email: user.email };
    }

    req.user = decoded;
    next();
  } catch (error) {
    console.error('AUTH_REMOVED_CHECK_ERROR:', error);
    return res.status(500).json({ message: 'Server error.' });
  }
};
