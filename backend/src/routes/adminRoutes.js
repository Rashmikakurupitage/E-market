const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authmiddleware');
const requireAdmin = require('../middlewares/requireAdmin');
const {
  createAdmin,
  listAdmins,
  removeAdmin,
  getStats,
  getOverview,
  listCustomers,
  removeCustomer,
  listSellers,
  getSellerIdentityDocuments,
  getSellerBusinessRegistration,
  reviewSellerIdentity,
  getSellerProducts,
  getSellerVerification,
  updateSellerPhotos,
  setSellerStatus,
  removeSeller,
  listProducts,
  setProductPublished,
  deleteProduct,
  listAuditLog,
  getMyAdminAccess,
  setAdminRole
} = require('../controllers/adminController');
const { auditAdminRequests } = require('../utils/auditLog');
const { allow, onlyPrimary } = require('../utils/adminRoles');
const { listComplaints, updateComplaint } = require('../controllers/complaintController');
const { addWallpaper, removeWallpaper, saveWallpaperSettings, resetWallpapers } = require('../controllers/siteController');
const {
  listAdminCourses,
  createCourse,
  updateCourse,
  setCoursePublished,
  translateCourseContent,
  uploadCourseMedia,
  deleteCourseMedia,
  getAdminCourseMedia,
} = require('../controllers/learningCourseController');

// Every admin route needs a logged-in admin
// and every change (plus every look at personal data) is written to the admin activity log
router.use(authMiddleware, requireAdmin, auditAdminRequests);

// What the logged-in admin may use (the portal shows only these tabs)
router.get('/me', getMyAdminAccess);

// Overview: every admin
router.get('/stats', allow('overview'), getStats);
router.get('/overview', allow('overview'), getOverview);

// Admins and the activity log: primary admin only
router.get('/audit-log', onlyPrimary, listAuditLog);
router.get('/admins', onlyPrimary, listAdmins);
router.post('/admins', onlyPrimary, createAdmin);
router.patch('/admins/:id/role', onlyPrimary, setAdminRole);
router.delete('/admins/:id', onlyPrimary, removeAdmin);

// Customers and complaints: support
router.get('/customers', allow('customers'), listCustomers);
router.delete('/customers/:id', allow('customers'), removeCustomer);
router.get('/complaints', allow('complaints'), listComplaints);
router.patch('/complaints/:id', allow('complaints'), updateComplaint);

// Sellers, their NIC/BR documents and products: seller reviewers
const sellers = allow('sellers');
router.get('/sellers', sellers, listSellers);
router.get('/sellers/:id/verification', sellers, getSellerVerification);
router.patch('/sellers/:id/photos', sellers, updateSellerPhotos);
router.get('/sellers/:id/identity-documents', sellers, getSellerIdentityDocuments);
router.get('/sellers/:id/business-registration', sellers, getSellerBusinessRegistration);
router.patch('/sellers/:id/identity-review', sellers, reviewSellerIdentity);
router.get('/sellers/:id/products', sellers, getSellerProducts);
router.patch('/sellers/:id/status', sellers, setSellerStatus);
router.delete('/sellers/:id', sellers, removeSeller);
router.get('/products', sellers, listProducts);
router.patch('/products/:id', sellers, setProductPublished);
router.delete('/products/:id', sellers, deleteProduct);

// Home page pictures and e-learning courses: content editors
const content = allow('content');
router.post('/site/wallpapers', content, addWallpaper);
router.delete('/site/wallpapers/:id', content, removeWallpaper);
router.put('/site/wallpaper-settings', content, saveWallpaperSettings);
router.delete('/site/wallpapers', content, resetWallpapers);

router.get('/learning-courses', content, listAdminCourses);
router.post('/learning-courses/translate', content, translateCourseContent);
router.post('/learning-courses', content, createCourse);
router.put('/learning-courses/:courseId', content, updateCourse);
router.patch('/learning-courses/:courseId/published', content, setCoursePublished);
router.get('/learning-courses/:courseId/media/:slot', content, getAdminCourseMedia);
router.put(
  '/learning-courses/:courseId/media/:slot',
  content,
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm'],
    limit: '100mb',
  }),
  uploadCourseMedia
);
router.delete('/learning-courses/:courseId/media/:slot', content, deleteCourseMedia);

module.exports = router;
