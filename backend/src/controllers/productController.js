const prisma = require('../config/db');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { cleanMessengerUrl } = require('../utils/messengerUrl');
const { withDiscount, readDiscount } = require('../utils/discount');
const { releaseStockAlerts } = require('../utils/stockAlerts');
const { resizedPhoto } = require('../utils/photoSizes');

// Up to 5 photos per product. Each one is a web link (https://...) or an uploaded picture sent as a data URL.
// Uploaded pictures are saved in the database and replaced by the address they are served from.
const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 600 * 1024;
const MAX_STOCK = 1000000;
const PHOTO_DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

const MAX_PRICE = 10000000;
const MAX_TITLE_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_CATEGORY_LENGTH = 60;
const CLICK_PLATFORMS = new Set(['WHATSAPP', 'MESSENGER', 'FACEBOOK']);

// Address the API is reached at, used in saved photo links. Production must set PUBLIC_API_URL
// (checked at start-up): the request's Host header can be spoofed and would be saved into product data.
const publicBase = (req) => (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

// Price in rupees: empty or 0 means no price shown; otherwise more than 0, at most 10 million, up to 2 decimals.
// Returns { price } (a number or null) or { error }
const readPrice = (input) => {
  if (input === undefined || input === null || input === '') return { price: null };
  const text = String(input).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return { error: true };
  const price = Number(text);
  if (price === 0) return { price: null }; // 0 has always meant "no price shown"
  if (!Number.isFinite(price) || price > MAX_PRICE) return { error: true };
  return { price };
};

// Returns { urls, uploads } or { error }
const readPhotos = (input, req) => {
  const list = Array.isArray(input) ? input.map((item) => String(item || '').trim()).filter(Boolean) : [];
  if (list.length > MAX_PHOTOS) return { error: { code: 'TOO_MANY_IMAGES', message: `At most ${MAX_PHOTOS} photos for one product.` } };
  const urls = [];
  const uploads = [];
  for (const item of list) {
    const match = PHOTO_DATA_URL.exec(item);
    if (match) {
      const bytes = Buffer.from(match[2], 'base64');
      if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) {
        return { error: { code: 'INVALID_IMAGE', message: 'A photo is too large or not a valid picture.' } };
      }
      const id = crypto.randomUUID();
      uploads.push({ id, data: item });
      urls.push(`${publicBase(req)}/api/products/images/${id}`);
      continue;
    }
    let parsed;
    try {
      parsed = new URL(item);
    } catch {
      return { error: { code: 'INVALID_IMAGE', message: 'A photo link is not a valid web address.' } };
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || item.length > 1000) {
      return { error: { code: 'INVALID_IMAGE', message: 'A photo link must start with http:// or https://.' } };
    }
    urls.push(item);
  }
  return { urls, uploads };
};

// 1. Add a new product (sellers only).
exports.createProduct = async (req, res) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim() : '';
    const { images } = req.body;
    const priceInput = readPrice(req.body.price);
    if (priceInput.error) {
      return res.status(400).json({
        code: 'INVALID_PRICE',
        message: `Price must be a number above 0 and up to ${MAX_PRICE.toLocaleString('en-US')} rupees, or empty.`
      });
    }
    const { price } = priceInput;
    const stockInput = req.body.stock;
    const stock = stockInput === '' || stockInput === undefined || stockInput === null ? null : Number(stockInput);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK)) {
      return res.status(400).json({ code: 'INVALID_STOCK', message: `Stock must be a whole number from 0 to ${MAX_STOCK}, or empty to leave tracking off.` });
    }

    // Optional Messenger chat link specific to this product
    const messengerUrl = cleanMessengerUrl(req.body.messengerUrl);
    if (req.body.messengerUrl && !messengerUrl) {
      return res.status(400).json({
        code: 'INVALID_MESSENGER_LINK',
        message: 'Enter a valid m.me link (e.g. m.me/yourpage) or a full Facebook / Messenger web address.'
      });
    }

    // Optional introductory discount
    const discount = readDiscount(req.body.discountPercent, req.body.discountEndsAt);
    if (discount.error) {
      return res.status(400).json(discount.error);
    }
    if (discount.percent && !price) {
      return res.status(400).json({
        code: 'DISCOUNT_NEEDS_PRICE',
        message: 'A product needs a price before you can give it a discount.'
      });
    }

    if (!title || !description || !category) {
      return res.status(400).json({ message: 'Title, Description සහ Category ඇතුළත් කිරීම අනිවාර්යයි.' });
    }
    if (title.length > MAX_TITLE_LENGTH || description.length > MAX_DESCRIPTION_LENGTH || category.length > MAX_CATEGORY_LENGTH) {
      return res.status(400).json({
        code: 'TEXT_TOO_LONG',
        message: `Keep the title under ${MAX_TITLE_LENGTH} characters and the description under ${MAX_DESCRIPTION_LENGTH}.`
      });
    }

    // Photos: 0 to 5 links or uploaded pictures
    const photos = readPhotos(images, req);
    if (photos.error) {
      return res.status(400).json(photos.error);
    }

    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.user.userId }
    });

    if (!sellerProfile) {
      return res.status(404).json({ message: 'Seller Profile එකක් හමු නොවීය.' });
    }

    // A seller an admin has removed can neither see nor add products
    if (sellerProfile.removedAt) {
      return res.status(403).json({
        code: 'ACCOUNT_REMOVED',
        message: 'This seller account has been removed.'
      });
    }

    // Only approved sellers can publish products
    if (sellerProfile.status !== 'APPROVED') {
      return res.status(403).json({
        code: 'SELLER_NOT_APPROVED',
        message: 'ඔබේ අලෙවිකරු ගිණුම තවමත් අනුමත වී නොමැත. අනුමැතිය ලැබීමෙන් පසු භාණ්ඩ එකතු කළ හැකිය.'
      });
    }

    const product = await prisma.product.create({
      data: {
        sellerId: sellerProfile.id,
        title,
        description,
        category,
        images: photos.urls,
        stock,
        productImages: { create: photos.uploads },
        price,
        messengerUrl: messengerUrl || null,
        discountPercent: discount.percent,
        discountEndsAt: discount.endsAt
      }
    });

    const { productImages, ...saved } = product;
    res.status(201).json({ message: 'භාණ්ඩය සාර්ථකව එකතු කරන ලදී!', product: withDiscount(saved) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// 2. Get all products (public search/filter).
// True when the request carries a valid login token of a registered customer. Everyone else gets no seller contact details.
const isCustomer = (req) => {
  let token = req.cookies?.lw_session;
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }
  if (!token) return false;
  try {
    return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }).role === 'CUSTOMER';
  } catch {
    return false;
  }
};

// A product photo that was uploaded (links to other websites are not stored here)
exports.getProductImage = async (req, res) => {
  try {
    const id = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ message: 'Not found.' });
    const row = await prisma.productImage.findUnique({ where: { id } });
    const match = row && PHOTO_DATA_URL.exec(row.data);
    if (!match) return res.status(404).json({ message: 'Not found.' });
    const original = Buffer.from(match[2], 'base64');
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    // ?w=480 asks for a smaller copy (product cards, lists); the answer depends on whether the browser takes WebP
    if (req.query.w) {
      res.set('Vary', 'Accept');
      const small = await resizedPhoto(id, original, req.query.w, req.get('accept'));
      if (small) {
        res.set('Content-Type', small.type);
        return res.send(small.buffer);
      }
    }
    res.set('Content-Type', match[1]);
    res.send(original);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getAllProducts = async (req, res) => {
  try {
    const { category, search } = req.query;

    const products = await prisma.product.findMany({
      where: {
        isPublished: true,
        seller: { status: 'APPROVED', removedAt: null },
        ...(category && { category }),
        ...(search && {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } }
          ]
        })
      },
      include: {
        seller: {
          select: {
            id: true,
            userId: true,
            businessName: true,
            description: true,
            district: true,
            status: true,
            whatsappNo: true,
            facebookUrl: true,
            messengerUrl: true,
            reviews: { select: { rating: true } },
            user: { select: { profilePhoto: { select: { updatedAt: true } } } }
          }
        },
        reviews: { select: { rating: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const isCust = isCustomer(req);
    const transformed = products.map((product) => {
      const pReviews = product.reviews || [];
      const pReviewCount = pReviews.length;
      const pAverageRating = pReviewCount
        ? Math.round((pReviews.reduce((sum, r) => sum + r.rating, 0) / pReviewCount) * 10) / 10
        : 0;

      let formattedSeller = null;
      if (product.seller) {
        const sReviews = product.seller.reviews || [];
        const sReviewCount = sReviews.length;
        const sAverageRating = sReviewCount
          ? Math.round((sReviews.reduce((sum, r) => sum + r.rating, 0) / sReviewCount) * 10) / 10
          : 0;
        const photoVersion = product.seller.user?.profilePhoto ? product.seller.user.profilePhoto.updatedAt.getTime() : null;

        formattedSeller = {
          id: product.seller.id,
          userId: product.seller.userId,
          businessName: product.seller.businessName,
          district: product.seller.district,
          status: product.seller.status,
          whatsappNo: isCust ? product.seller.whatsappNo : null,
          facebookUrl: isCust ? product.seller.facebookUrl : null,
          messengerUrl: isCust ? product.seller.messengerUrl : null,
          reviewCount: sReviewCount,
          averageRating: sAverageRating,
          photoVersion,
          ...(photoVersion ? { photoUrl: `${publicBase(req)}/api/profile/photo/${product.seller.userId}?v=${photoVersion}` } : {})
        };
      }

      const { reviews: _r, ...rest } = product;
      return withDiscount({
        ...rest,
        messengerUrl: isCust ? rest.messengerUrl : null,
        averageRating: pAverageRating,
        reviewCount: pReviewCount,
        seller: formattedSeller
      });
    });

    res.json(transformed);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// 3. Get products for the logged-in seller (seller dashboard).
// Numbers for the seller dashboard's overview: 14 days of enquiries, orders, and the most contacted products
const dayKey = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

exports.getSellerOverview = async (req, res) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.user.userId }, select: { id: true } });
    if (!seller) return res.status(403).json({ message: 'Only seller accounts have this.' });

    const DAYS = 14;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (DAYS - 1));

    const [clicks, ordersByStatus, delivered, topRaw, recentOrders, allSellerReviews, reviewAgg] = await Promise.all([
      prisma.clickAnalytics.findMany({ where: { sellerId: seller.id, timestamp: { gte: start } }, select: { timestamp: true }, take: 20000 }),
      prisma.order.groupBy({ by: ['status'], where: { sellerId: seller.id }, _count: { _all: true } }),
      prisma.order.aggregate({ where: { sellerId: seller.id, status: 'DELIVERED' }, _sum: { total: true } }),
      prisma.clickAnalytics.groupBy({ by: ['productId'], where: { sellerId: seller.id, productId: { not: null } }, _count: { _all: true }, orderBy: { _count: { productId: 'desc' } }, take: 5 }),
      prisma.order.findMany({
        where: { sellerId: seller.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, reference: true, status: true, total: true, createdAt: true, deliveryName: true, items: { select: { quantity: true } } }
      }),
      prisma.sellerReview.findMany({
        where: { sellerId: seller.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, rating: true, comment: true, createdAt: true, customer: { select: { fullName: true } } }
      }),
      prisma.sellerReview.aggregate({
        where: { sellerId: seller.id },
        _count: { id: true },
        _avg: { rating: true }
      })
    ]);

    const perDay = new Map();
    clicks.forEach((click) => perDay.set(dayKey(click.timestamp), (perDay.get(dayKey(click.timestamp)) || 0) + 1));
    const clicksByDay = Array.from({ length: DAYS }, (_, index) => {
      const day = new Date(start);
      day.setDate(start.getDate() + index);
      return { date: dayKey(day), count: perDay.get(dayKey(day)) || 0 };
    });

    const titles = await prisma.product.findMany({ where: { id: { in: topRaw.map((row) => row.productId) } }, select: { id: true, title: true } });
    const topProducts = topRaw
      .map((row) => {
        const product = titles.find((item) => item.id === row.productId);
        return product && { id: product.id, title: product.title, count: row._count._all };
      })
      .filter(Boolean);

    const byStatus = { PENDING: 0, CONFIRMED: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 };
    ordersByStatus.forEach((row) => {
      byStatus[row.status] = row._count._all;
    });

    const sReviewCount = reviewAgg._count.id || 0;
    const sAverageRating = sReviewCount ? Math.round((reviewAgg._avg.rating || 0) * 10) / 10 : 0;

    res.json({
      clicksByDay,
      topProducts,
      orders: { byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0), deliveredValue: Number(delivered._sum.total || 0) },
      recentOrders: recentOrders.map(({ items, total, ...order }) => ({ ...order, total: Number(total), itemCount: items.reduce((sum, item) => sum + item.quantity, 0) })),
      reviews: {
        averageRating: sAverageRating,
        reviewCount: sReviewCount,
        recent: allSellerReviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt,
          reviewerName: r.customer?.fullName || 'Verified Buyer'
        }))
      }
    });
  } catch (error) {
    console.error('SELLER_OVERVIEW_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Seller sales report: money earned month by month and the products that sell the most.
// Months follow Sri Lanka time (UTC+5:30). An order counts in the month it was placed.
// "Earned" is delivered orders only; "on the way" is orders that are placed but not yet delivered.
const SL_OFFSET_MS = 330 * 60 * 1000;
const slMonthKey = (date) => {
  const d = new Date(new Date(date).getTime() + SL_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const REPORT_MONTHS = [3, 6, 12];

exports.getSellerSalesReport = async (req, res) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.user.userId }, select: { id: true } });
    if (!seller) return res.status(403).json({ message: 'Only seller accounts have this.' });

    const months = REPORT_MONTHS.includes(Number(req.query.months)) ? Number(req.query.months) : 6;
    // First day of the oldest month in the report, at midnight Sri Lanka time
    const nowSl = new Date(Date.now() + SL_OFFSET_MS);
    const start = new Date(Date.UTC(nowSl.getUTCFullYear(), nowSl.getUTCMonth() - (months - 1), 1) - SL_OFFSET_MS);

    const orders = await prisma.order.findMany({
      where: { sellerId: seller.id, createdAt: { gte: start }, status: { not: 'CANCELLED' } },
      select: { status: true, total: true, createdAt: true, items: { select: { productId: true, title: true, quantity: true, price: true } } },
      take: 20000
    });

    const monthKeys = Array.from({ length: months }, (_, index) => {
      const d = new Date(Date.UTC(nowSl.getUTCFullYear(), nowSl.getUTCMonth() - (months - 1) + index, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    });
    const byMonth = new Map(monthKeys.map((key) => [key, { month: key, earned: 0, onTheWay: 0, orders: 0, units: 0 }]));
    const byProduct = new Map();
    let earned = 0;
    let onTheWay = 0;
    let deliveredOrders = 0;

    for (const order of orders) {
      const row = byMonth.get(slMonthKey(order.createdAt));
      const total = Number(order.total || 0);
      const delivered = order.status === 'DELIVERED';
      if (delivered) {
        earned += total;
        deliveredOrders += 1;
      } else {
        onTheWay += total;
      }
      if (row) {
        row.orders += 1;
        if (delivered) row.earned += total;
        else row.onTheWay += total;
      }
      for (const item of order.items) {
        if (row) row.units += item.quantity;
        const key = item.productId || `title:${item.title}`;
        const product = byProduct.get(key) || { id: item.productId, title: item.title, units: 0, earned: 0 };
        product.units += item.quantity;
        if (delivered) product.earned += Number(item.price || 0) * item.quantity;
        byProduct.set(key, product);
      }
    }

    const round = (value) => Math.round(value * 100) / 100;
    const monthly = monthKeys.map((key) => {
      const row = byMonth.get(key);
      return { ...row, earned: round(row.earned), onTheWay: round(row.onTheWay) };
    });
    const bestSellers = [...byProduct.values()]
      .sort((a, b) => b.units - a.units || b.earned - a.earned)
      .slice(0, 5)
      .map((product) => ({ ...product, earned: round(product.earned) }));
    const thisMonth = monthly[monthly.length - 1];
    const lastMonth = monthly[monthly.length - 2] || null;

    res.json({
      months,
      monthly,
      bestSellers,
      totals: {
        earned: round(earned),
        onTheWay: round(onTheWay),
        orders: orders.length,
        units: monthly.reduce((sum, row) => sum + row.units, 0),
        averageOrder: deliveredOrders ? Math.round(earned / deliveredOrders) : 0
      },
      thisMonth: { earned: thisMonth.earned, orders: thisMonth.orders },
      lastMonth: lastMonth && { earned: lastMonth.earned, orders: lastMonth.orders }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not load the sales report.' });
  }
};

// All products belonging to the logged-in seller, including their view and enquiry counts
exports.getMyProducts = async (req, res) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.user.userId }
    });

    if (!sellerProfile) {
      return res.status(404).json({ message: 'Seller Profile එකක් හමු නොවීය.' });
    }

    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [products, recentClicks] = await Promise.all([
      prisma.product.findMany({
        where: { sellerId: sellerProfile.id },
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { analytics: true } }
        }
      }),
      prisma.clickAnalytics.groupBy({
        by: ['productId'],
        where: { sellerId: sellerProfile.id, timestamp: { gte: weekAgo } },
        _count: { _all: true }
      })
    ]);

    const weekCounts = new Map(recentClicks.map((row) => [row.productId, row._count._all]));

    // The dashboard shows clickCount (total) and clicksThisWeek (last 7 days).
    res.json(
      products.map(({ _count, ...product }) =>
        withDiscount({
          ...product,
          clickCount: _count.analytics,
          clicksThisWeek: weekCounts.get(product.id) || 0
        })
      )
    );
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// A seller sets, changes or removes the discount on one of their own products ({ percent: null } removes it)
exports.setDiscount = async (req, res) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.userId } });
    if (!sellerProfile) {
      return res.status(403).json({ message: 'Only seller accounts can set a discount.' });
    }
    if (sellerProfile.status !== 'APPROVED') {
      return res.status(403).json({ code: 'SELLER_NOT_APPROVED', message: 'Only approved sellers can set a discount.' });
    }

    const product = await prisma.product.findFirst({ where: { id: String(req.params.id), sellerId: sellerProfile.id } });
    if (!product) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found.' });
    }

    const discount = readDiscount(req.body?.percent, req.body?.endsAt);
    if (discount.error) {
      return res.status(400).json(discount.error);
    }
    if (discount.percent && product.price === null) {
      return res.status(400).json({ code: 'DISCOUNT_NEEDS_PRICE', message: 'Set a price before giving a discount.' });
    }

    const saved = await prisma.product.update({
      where: { id: product.id },
      data: { discountPercent: discount.percent, discountEndsAt: discount.endsAt }
    });
    res.json({ product: withDiscount(saved) });
  } catch (error) {
    console.error('SET_DISCOUNT_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Sellers can opt into inventory tracking for one of their own products. Null turns tracking off.
exports.setStock = async (req, res) => {
  try {
    const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.user.userId }, select: { id: true } });
    if (!seller) return res.status(403).json({ code: 'NOT_SELLER', message: 'Only sellers can update stock.' });
    const input = req.body?.stock;
    const stock = input === null || input === '' ? null : Number(input);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK)) {
      return res.status(400).json({ code: 'INVALID_STOCK', message: `Stock must be a whole number from 0 to ${MAX_STOCK}, or empty to leave tracking off.` });
    }
    const updated = await prisma.product.updateMany({ where: { id: String(req.params.id), sellerId: seller.id }, data: { stock } });
    if (updated.count === 0) return res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found.' });
    const product = await prisma.product.findUnique({ where: { id: String(req.params.id) } });
    res.json({ product: withDiscount(product) });
    // Customers waiting for this product hear about it once it has stock again
    if (stock === null || stock > 0) releaseStockAlerts([product.id]);
  } catch (error) {
    console.error('SET_PRODUCT_STOCK_ERROR:', error);
    res.status(500).json({ message: 'Could not update product stock.' });
  }
};

// 4. Delete a seller's product (only their own products).
exports.deleteProduct = async (req, res) => {
  try {
    const sellerProfile = await prisma.sellerProfile.findUnique({
      where: { userId: req.user.userId }
    });

    if (!sellerProfile) {
      return res.status(404).json({ message: 'Seller Profile එකක් හමු නොවීය.' });
    }

    // A seller an admin has removed cannot delete products
    if (sellerProfile.removedAt) {
      return res.status(403).json({
        code: 'ACCOUNT_REMOVED',
        message: 'This seller account has been removed.'
      });
    }

    // A seller can only delete a product they own
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.id,
        sellerId: sellerProfile.id
      }
    });

    if (!product) {
      return res.status(404).json({ message: 'භාණ්ඩය හමු නොවීය, නැතහොත් එය මකා දැමීමට ඔබට අවසර නැත.' });
    }

    await prisma.product.delete({
      where: { id: req.params.id }
    });

    res.json({ message: 'භාණ්ඩය සාර්ථකව ඉවත් කරන ලදී.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server එකේ දෝෂයක් සිදුවිය.' });
  }
};

// Track when a logged-in customer taps a seller's WhatsApp / Messenger / Facebook button.
// Contact buttons are only shown to customers, so only customer sessions are counted.
// The seller is taken from the product, so a request can't credit clicks to any seller it likes.
exports.trackClick = async (req, res) => {
  try {
    if (req.user.role !== 'CUSTOMER') {
      return res.status(403).json({ code: 'NOT_CUSTOMER', message: 'Only customer clicks are counted.' });
    }
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
    const platform = String(req.body?.platform || req.body?.type || '').toUpperCase();
    if (!productId || productId.length > 64 || !CLICK_PLATFORMS.has(platform)) {
      return res.status(400).json({ code: 'INVALID_CLICK', message: 'A product and a contact platform are required.' });
    }

    const product = await prisma.product.findFirst({
      where: { id: productId, isPublished: true, seller: { status: 'APPROVED', removedAt: null } },
      select: { id: true, sellerId: true }
    });
    if (!product) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found.' });
    }

    await prisma.clickAnalytics.create({
      data: {
        productId: product.id,
        sellerId: product.sellerId,
        type: platform
      }
    });

    res.status(201).json({ success: true });
  } catch (error) {
    console.error('TRACK_CLICK_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
