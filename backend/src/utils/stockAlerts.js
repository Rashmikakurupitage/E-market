// "Tell me when it's back in stock": when a product has stock again, mark waiting alerts as sent
// and email the customers who have a verified email address. Everyone also sees a notice in their account.
// (Email is optional on this site, so the in-account notice is the main way people find out.)
const prisma = require('../config/db');
const { sendNotice, escapeHtml } = require('./mailer');

const siteUrl = () => {
  const first = String(process.env.CORS_ALLOWED_ORIGINS || '').split(',')[0].trim();
  return /^https?:\/\//.test(first) ? first.replace(/\/+$/, '') : '';
};

function backInStockEmail(title, businessName) {
  const link = siteUrl() ? `${siteUrl()}/store` : '';
  const subject = `Back in stock: ${title}`;
  const text = [
    'Good news!',
    '',
    `"${title}"${businessName ? ` from ${businessName}` : ''} is back in stock on Lanka Women E-Market.`,
    `"${title}" නැවත තොගයේ ඇත.`,
    `"${title}" மீண்டும் கையிருப்பில் உள்ளது.`,
    '',
    link ? `Order it here: ${link}` : 'Open the Store to order it.',
    '',
    'Lanka Women E-Market',
  ].join('\n');
  const safeTitle = escapeHtml(title);
  const html = `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#1e293b">
        <div style="background:#a3205f;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0">
          <strong style="font-size:18px">Lanka Women E-Market</strong>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:0;padding:24px;border-radius:0 0 12px 12px">
          <p style="font-size:18px"><strong>Good news!</strong></p>
          <p><strong>${safeTitle}</strong>${businessName ? ` from ${escapeHtml(businessName)}` : ''} is back in stock.</p>
          <p style="color:#475569">"${safeTitle}" නැවත තොගයේ ඇත.<br>"${safeTitle}" மீண்டும் கையிருப்பில் உள்ளது.</p>
          ${link ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#a3205f;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Open the Store</a></p>` : ''}
        </div>
      </div>`;
  return { subject, text, html };
}

// Call after anything that can add stock (seller edits stock, an order is cancelled).
// Safe to call with any product ids: only products that are published and have stock now are released.
async function releaseStockAlerts(productIds) {
  const ids = [...new Set((productIds || []).filter(Boolean).map(String))];
  if (!ids.length) return 0;
  try {
    const products = await prisma.product.findMany({
      where: { id: { in: ids }, isPublished: true, OR: [{ stock: null }, { stock: { gt: 0 } }] },
      select: { id: true, title: true, seller: { select: { businessName: true, removedAt: true } } },
    });
    let released = 0;
    for (const product of products) {
      if (product.seller?.removedAt) continue;
      const alerts = await prisma.stockAlert.findMany({
        where: { productId: product.id, notifiedAt: null },
        select: { id: true, customer: { select: { user: { select: { email: true, emailVerifiedAt: true, removedAt: true } } } } },
        take: 5000,
      });
      if (!alerts.length) continue;
      await prisma.stockAlert.updateMany({ where: { id: { in: alerts.map((alert) => alert.id) }, notifiedAt: null }, data: { notifiedAt: new Date() } });
      released += alerts.length;
      const email = backInStockEmail(product.title, product.seller?.businessName);
      for (const alert of alerts) {
        const user = alert.customer?.user;
        if (user?.email && user.emailVerifiedAt && !user.removedAt) await sendNotice({ to: user.email, ...email });
      }
    }
    return released;
  } catch (error) {
    // Never block a seller's stock update because a notice failed
    console.error('RELEASE_STOCK_ALERTS_ERROR:', error);
    return 0;
  }
}

module.exports = { releaseStockAlerts };
