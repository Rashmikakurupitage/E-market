const crypto = require('crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/db');
const { smsOrderUpdate, smsSellerNewOrder } = require('../utils/sms');
const { releaseStockAlerts } = require('../utils/stockAlerts');
const { discountOf } = require('../utils/discount');

// Errors carry a `code` so the website can show the message in Sinhala, Tamil or English.

const PHONE_PATTERN = /^(?:\+94|94|0)\d{9}$/;
const MAX_QUANTITY = 99;
const MAX_LINES = 50;
const MAX_TRACKING_URL_LENGTH = 2048;

// What a seller may change an order to, from each status
const SELLER_NEXT_STATUS = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

// Order reference shown to customers and sellers, e.g. LW-7K3Q9P (no 0/O or 1/I to avoid mix-ups)
const REFERENCE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeReference() {
  const bytes = crypto.randomBytes(6);
  return 'LW-' + Array.from(bytes, (b) => REFERENCE_LETTERS[b % REFERENCE_LETTERS.length]).join('');
}

const ITEMS = { items: { orderBy: { title: 'asc' } } };

const findCustomer = (userId) => prisma.customerProfile.findUnique({ where: { userId } });
const findSeller = (userId) => prisma.sellerProfile.findUnique({ where: { userId } });
const checkoutConflict = (code, fields = {}) => Object.assign(new Error(code), { checkoutResponse: { code, ...fields } });

function getShipmentDetails(body = {}) {
  const trackingCarrier = String(body.trackingCarrier || '').trim();
  const trackingNumber = String(body.trackingNumber || '').trim();
  const trackingUrl = String(body.trackingUrl || '').trim();
  const deliveryDate = String(body.estimatedDeliveryAt || '').trim();

  if (trackingCarrier.length > 100 || trackingNumber.length > 100 || trackingUrl.length > MAX_TRACKING_URL_LENGTH) {
    return { error: 'INVALID_SHIPMENT_DETAILS' };
  }

  if (trackingUrl) {
    try {
      const url = new URL(trackingUrl);
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
        return { error: 'INVALID_TRACKING_URL' };
      }
    } catch {
      return { error: 'INVALID_TRACKING_URL' };
    }
  }

  let estimatedDeliveryAt = null;
  if (deliveryDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return { error: 'INVALID_SHIPMENT_DETAILS' };
    estimatedDeliveryAt = new Date(`${deliveryDate}T00:00:00.000Z`);
    if (!Number.isFinite(estimatedDeliveryAt.getTime()) || estimatedDeliveryAt.toISOString().slice(0, 10) !== deliveryDate) {
      return { error: 'INVALID_SHIPMENT_DETAILS' };
    }
  }

  return {
    data: {
      trackingCarrier: trackingCarrier || null,
      trackingNumber: trackingNumber || null,
      trackingUrl: trackingUrl || null,
      estimatedDeliveryAt,
    },
  };
}

async function restoreOrderStock(tx, orderId) {
  const lines = await tx.orderItem.findMany({ where: { orderId, productId: { not: null } }, select: { productId: true, quantity: true } });
  for (const line of lines) {
    await tx.product.updateMany({ where: { id: line.productId, stock: { not: null } }, data: { stock: { increment: line.quantity } } });
  }
}

// 1. Customer places an order from the cart (one order per seller, all with the same reference)
exports.placeOrder = async (req, res) => {
  try {
    const customer = await findCustomer(req.user.userId);
    if (!customer) {
      return res.status(403).json({ code: 'NOT_CUSTOMER', message: 'Only customer accounts can place orders.' });
    }

    const { items, delivery = {}, note, lang } = req.body || {};
    const language = ['si', 'ta', 'en'].includes(lang) ? lang : 'si';
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_LINES) {
      return res.status(400).json({ code: 'EMPTY_CART', message: 'The cart is empty.' });
    }

    // Same product twice in the request counts as one line
    const quantities = new Map();
    const expectedPrices = new Map();
    for (const item of items) {
      const productId = String(item?.productId || '');
      const quantity = Number(item?.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        return res.status(400).json({ code: 'BAD_QUANTITY', message: `Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.` });
      }
      quantities.set(productId, Math.min(MAX_QUANTITY, (quantities.get(productId) || 0) + quantity));
      if (item?.expectedPrice !== undefined && item?.expectedPrice !== null) {
        const expectedPrice = Number(item.expectedPrice);
        if (!Number.isFinite(expectedPrice) || expectedPrice < 0) {
          return res.status(400).json({ code: 'BAD_CART_ITEM', message: 'Cart prices are invalid.' });
        }
        if (!expectedPrices.has(productId)) expectedPrices.set(productId, expectedPrice);
      }
    }

    const name = String(delivery.name || '').trim();
    const phone = String(delivery.phone || '').replace(/[\s-]/g, '');
    const address = String(delivery.address || '').trim();
    const district = String(delivery.district || '').trim();
    const cleanNote = String(note || '').trim();

    if (!name || name.length > 100) return res.status(400).json({ code: 'NAME', message: 'Enter the name for delivery.' });
    if (!PHONE_PATTERN.test(phone)) return res.status(400).json({ code: 'PHONE', message: 'Enter a valid phone number.' });
    if (!address || address.length > 500) return res.status(400).json({ code: 'ADDRESS', message: 'Enter the delivery address.' });
    if (!district || district.length > 60) return res.status(400).json({ code: 'DISTRICT', message: 'Choose the district.' });
    if (cleanNote.length > 500) return res.status(400).json({ code: 'NOTE', message: 'The note is too long.' });

    const reference = makeReference();
    const orders = await prisma.$transaction(async (tx) => {
      const ids = [...quantities.keys()];
      // Lock all requested rows while checking current price/stock and creating the order.
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" IN (${Prisma.join(ids)}) FOR UPDATE`;
      const products = await tx.product.findMany({
        where: { id: { in: ids }, isPublished: true, seller: { status: 'APPROVED', removedAt: null } },
        select: { id: true, title: true, images: true, price: true, stock: true, discountPercent: true, discountEndsAt: true, sellerId: true }
      });

      const available = new Set(products.filter((product) => product.price !== null).map((product) => product.id));
      const unavailable = ids.filter((id) => !available.has(id));
      if (unavailable.length) throw checkoutConflict('UNAVAILABLE', { productIds: unavailable });

      const priceUpdates = products.flatMap((product) => {
        if (!expectedPrices.has(product.id)) return [];
        const currentPrice = discountOf(product)?.salePrice ?? Number(product.price);
        if (Math.abs(currentPrice - expectedPrices.get(product.id)) < 0.005) return [];
        return [{ productId: product.id, price: currentPrice, stock: product.stock }];
      });
      if (priceUpdates.length) throw checkoutConflict('PRICE_CHANGED', { productUpdates: priceUpdates });

      const stockUpdates = products.flatMap((product) => {
        const requested = quantities.get(product.id);
        if (product.stock === null || requested <= product.stock) return [];
        return [{ productId: product.id, stock: product.stock }];
      });
      if (stockUpdates.length) throw checkoutConflict('OUT_OF_STOCK', { productUpdates: stockUpdates });

      const bySeller = new Map();
      for (const product of products) {
        if (!bySeller.has(product.sellerId)) bySeller.set(product.sellerId, []);
        bySeller.get(product.sellerId).push(product);
      }

      for (const product of products) {
        if (product.stock === null) continue;
        const reservation = await tx.product.updateMany({
          where: { id: product.id, stock: { gte: quantities.get(product.id) } },
          data: { stock: { decrement: quantities.get(product.id) } }
        });
        if (reservation.count !== 1) throw checkoutConflict('OUT_OF_STOCK', { productUpdates: [{ productId: product.id, stock: 0 }] });
      }

      return Promise.all([...bySeller.entries()].map(([sellerId, list]) => {
        const lines = list.map((product) => ({
          productId: product.id,
          title: product.title,
          image: product.images[0] || null,
          price: discountOf(product) ? new Prisma.Decimal(discountOf(product).salePrice) : product.price,
          quantity: quantities.get(product.id)
        }));
        const total = lines.reduce((sum, line) => sum.add(line.price.mul(line.quantity)), new Prisma.Decimal(0));
        return tx.order.create({
          data: {
            reference,
            customerId: customer.id,
            sellerId,
            total,
            deliveryName: name,
            deliveryPhone: phone,
            deliveryAddress: address,
            deliveryDistrict: district,
            note: cleanNote || null,
            language,
            items: { create: lines }
          },
          include: { ...ITEMS, seller: { select: { id: true, businessName: true, district: true, whatsappNo: true } } }
        });
      }));
    });

    res.status(201).json({ reference, orders });

    // Text messages: one to the customer, one to each seller (only when SMS is set up)
    if (orders.length) {
      try {
        const sellerNames = orders.map((o) => o.seller?.businessName).filter(Boolean).join(', ');
        smsOrderUpdate({ ...orders[0], seller: { businessName: sellerNames } }, 'placed');
        const sellers = await prisma.sellerProfile.findMany({ where: { id: { in: orders.map((o) => o.sellerId) } }, select: { id: true, user: { select: { phone: true } } } });
        for (const order of orders) smsSellerNewOrder(order, sellers.find((s) => s.id === order.sellerId)?.user?.phone);
      } catch (smsError) {
        console.warn('ORDER_SMS_ERROR:', smsError.message);
      }
    }
  } catch (error) {
    if (error.checkoutResponse) return res.status(409).json(error.checkoutResponse);
    console.error('PLACE_ORDER_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// 2. The logged-in customer's orders (newest first)
exports.getMyOrders = async (req, res) => {
  try {
    const customer = await findCustomer(req.user.userId);
    if (!customer) return res.status(403).json({ code: 'NOT_CUSTOMER', message: 'Only customer accounts have orders.' });

    const orders = await prisma.order.findMany({
      where: { customerId: customer.id },
      include: { ...ITEMS, seller: { select: { id: true, businessName: true, district: true, whatsappNo: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json(orders);
  } catch (error) {
    console.error('MY_ORDERS_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// 3. A customer can cancel their own order while the seller hasn't confirmed it yet
exports.cancelMyOrder = async (req, res) => {
  try {
    const customer = await findCustomer(req.user.userId);
    if (!customer) return res.status(403).json({ code: 'NOT_CUSTOMER', message: 'Only customer accounts have orders.' });

    const order = await prisma.order.findFirst({ where: { id: String(req.params.id), customerId: customer.id } });
    if (!order) return res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found.' });
    if (order.status !== 'PENDING') {
      return res.status(409).json({ code: 'TOO_LATE', message: 'This order can no longer be cancelled.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      if (changed.count !== 1) return null;
      await restoreOrderStock(tx, order.id);
      return tx.order.findUnique({
        where: { id: order.id },
        include: { ...ITEMS, seller: { select: { businessName: true, district: true, whatsappNo: true } } }
      });
    });
    if (!updated) return res.status(409).json({ code: 'TOO_LATE', message: 'This order can no longer be cancelled.' });
    res.json(updated);
    releaseStockAlerts(updated.items?.map((item) => item.productId));
  } catch (error) {
    console.error('CANCEL_ORDER_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// 4. Orders for the logged-in seller's products (newest first)
exports.getSellerOrders = async (req, res) => {
  try {
    const seller = await findSeller(req.user.userId);
    if (!seller) return res.status(403).json({ code: 'NOT_SELLER', message: 'Only sellers have this page.' });

    const orders = await prisma.order.findMany({
      where: { sellerId: seller.id },
      include: { ...ITEMS, customer: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json(orders);
  } catch (error) {
    console.error('SELLER_ORDERS_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// The column that records when an order reached each status
const STEP_TIME = { CONFIRMED: 'confirmedAt', SHIPPED: 'shippedAt', DELIVERED: 'deliveredAt', CANCELLED: 'cancelledAt' };

// 5. The seller moves an order along: confirm, ship, mark delivered, or cancel
exports.updateOrderStatus = async (req, res) => {
  try {
    const seller = await findSeller(req.user.userId);
    if (!seller) return res.status(403).json({ code: 'NOT_SELLER', message: 'Only sellers can update orders.' });

    const order = await prisma.order.findFirst({ where: { id: String(req.params.id), sellerId: seller.id } });
    if (!order) return res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found.' });

    const status = String(req.body?.status || '');
    const isTrackingUpdate = order.status === 'SHIPPED' && status === 'SHIPPED';
    const isShippingOrder = order.status === 'CONFIRMED' && status === 'SHIPPED';
    if (!SELLER_NEXT_STATUS[order.status].includes(status) && !isTrackingUpdate) {
      return res.status(409).json({ code: 'BAD_STATUS', message: `A ${order.status} order cannot be changed to ${status || 'that'}.` });
    }

    let shipmentData = {};
    if (isShippingOrder || isTrackingUpdate) {
      const shipment = getShipmentDetails(req.body);
      if (shipment.error) {
        return res.status(400).json({ code: shipment.error, message: 'Check the courier details and try again.' });
      }
      shipmentData = shipment.data;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: { id: order.id, sellerId: seller.id, status: order.status },
        data: { status, ...shipmentData, ...(isTrackingUpdate ? {} : { [STEP_TIME[status]]: new Date() }) },
      });
      if (changed.count !== 1) return null;
      if (status === 'CANCELLED') await restoreOrderStock(tx, order.id);
      return tx.order.findUnique({ where: { id: order.id }, include: { ...ITEMS, customer: { select: { fullName: true } } } });
    });
    if (!updated) return res.status(409).json({ code: 'BAD_STATUS', message: 'This order has already changed. Refresh and try again.' });
    res.json(updated);
    if (status === 'CANCELLED') releaseStockAlerts(updated.items?.map((item) => item.productId));
    if (!isTrackingUpdate) smsOrderUpdate({ ...updated, seller: { businessName: seller.businessName } }, status);
  } catch (error) {
    console.error('UPDATE_ORDER_ERROR:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
