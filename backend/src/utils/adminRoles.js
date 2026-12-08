// Admin roles: which parts of the admin portal each admin may use (least privilege).
// The primary admin always has full access and is the only one who manages admins and reads the activity log.

const AREAS = {
  overview: 'overview', // totals and charts on the first page
  sellers: 'sellers', // seller list, NIC/BR documents, approvals, products
  customers: 'customers', // customer list
  complaints: 'complaints', // complaints and replies
  content: 'content', // e-learning courses and home page pictures
};

const ROLE_AREAS = {
  FULL_ACCESS: ['overview', 'sellers', 'customers', 'complaints', 'content'],
  SELLER_REVIEWER: ['overview', 'sellers'],
  SUPPORT: ['overview', 'customers', 'complaints'],
  CONTENT_EDITOR: ['overview', 'content'],
};

const ROLES = Object.keys(ROLE_AREAS);
const isValidRole = (role) => ROLES.includes(role);

const areasFor = (adminProfile) =>
  adminProfile?.isPrimary ? ROLE_AREAS.FULL_ACCESS : ROLE_AREAS[adminProfile?.adminRole] || [];

// Route guard: use after requireAdmin, which sets req.admin.areas
const allow = (area) => (req, res, next) => {
  if (req.admin?.areas?.includes(area)) return next();
  return res.status(403).json({ code: 'ROLE_NOT_ALLOWED', message: 'Your admin role does not include this part of the portal.' });
};

const onlyPrimary = (req, res, next) => {
  if (req.admin?.isPrimary) return next();
  return res.status(403).json({ code: 'PRIMARY_ADMIN_ONLY', message: 'Only the primary admin can do this.' });
};

module.exports = { AREAS, ROLE_AREAS, ROLES, isValidRole, areasFor, allow, onlyPrimary };
