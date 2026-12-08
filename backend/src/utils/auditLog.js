const prisma = require('../config/db');

// Admin audit log: a permanent record of what admins do (see AdminAuditLog in prisma/schema.prisma).
// The database refuses to change or delete rows, so the history can be trusted later.
// Writing a log row must never break the admin's request, so failures are only printed.

const MAX_TEXT = 300;
// Only these request fields are copied into the log, never photos, documents, passwords or codes
const DETAIL_KEYS = ['status', 'decision', 'published', 'isPublished', 'reason', 'note', 'adminNote', 'resolution', 'priority', 'adminRole'];
// Viewing these shows personal data, so reading them is logged too (other GET requests are not)
const SENSITIVE_READS = [
  /^\/sellers$/,
  /^\/sellers\/[^/]+\/(identity-documents|business-registration|verification)$/,
  /^\/customers$/,
  /^\/admins$/,
  /^\/audit-log$/,
];

const clip = (value) => {
  if (value === undefined || value === null) return null;
  const text = String(value);
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
};

const pickDetails = (body) => {
  if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) return undefined;
  const details = {};
  for (const key of DETAIL_KEYS) {
    if (body[key] !== undefined && (typeof body[key] !== 'object' || body[key] === null)) {
      details[key] = typeof body[key] === 'string' ? clip(body[key]) : body[key];
    }
  }
  return Object.keys(details).length ? details : undefined;
};

const requestInfo = (req) => ({
  ip: clip(req?.ip),
  userAgent: clip(req?.get?.('user-agent')),
});

async function record({ req, adminUserId, adminEmail, action, targetType, targetId, method, path, statusCode, details }) {
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminUserId: adminUserId || null,
        adminEmail: clip(adminEmail),
        action: clip(action) || 'UNKNOWN',
        targetType: clip(targetType),
        targetId: clip(targetId),
        method: method || null,
        path: clip(path),
        statusCode: statusCode ?? null,
        details: details || undefined,
        ...requestInfo(req),
      },
    });
  } catch (error) {
    console.error('AUDIT_LOG_WRITE_ERROR:', error?.message || error);
  }
}

// Turns /api/admin/sellers/3f2a.../status into { path: '/sellers/:id/status', targetType: 'sellers', targetId: '3f2a...' }
const NOT_IDS = new Set(['wallpapers', 'wallpaper-settings', 'translate']);
const describeAdminPath = (originalUrl) => {
  const path = String(originalUrl || '').split('?')[0].replace(/^\/api\/admin/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  const hasId = parts[1] && !NOT_IDS.has(parts[1]);
  return {
    path,
    pattern: hasId ? ['', ...parts.map((part, i) => (i === 1 ? ':id' : part))].join('/') : path,
    targetType: parts[0] || null,
    targetId: hasId ? parts[1] : null,
  };
};

// Router middleware for /api/admin (use after authmiddleware and requireAdmin).
// Every change an admin makes is logged, plus every look at personal data.
function auditAdminRequests(req, res, next) {
  const { path, pattern, targetType, targetId } = describeAdminPath(req.originalUrl);
  const isRead = ['GET', 'HEAD'].includes(req.method);
  if (isRead && !SENSITIVE_READS.some((rule) => rule.test(path))) return next();

  const details = isRead ? undefined : pickDetails(req.body);
  res.on('finish', () => {
    record({
      req,
      adminUserId: req.user?.userId,
      adminEmail: req.admin?.email,
      action: `${isRead ? 'VIEW' : req.method} ${pattern}`,
      targetType,
      targetId,
      method: req.method,
      path,
      statusCode: res.statusCode,
      details,
    });
  });
  next();
}

module.exports = { record, auditAdminRequests, describeAdminPath };
