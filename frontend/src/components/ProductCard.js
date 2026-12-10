'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, MapPin, Star } from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';
import MessengerIcon from './MessengerIcon';
import { useCanContact } from './ContactGate';
import PriceTag, { DiscountBurst } from './DiscountBadge';
import SellerStatusBadge from './SellerStatusBadge';
import FadeImage from './FadeImage';
import { Lotus } from './Art';
import API from '../lib/api';
import { fill, useLanguage } from '../lib/i18n';
import { districtName } from '../lib/districts';
import { useHydrated } from '../lib/auth';
import { getSeller, messengerLink, toWhatsAppNumber, formatPhone, initials } from '../lib/catalog';
import { profilePhotoUrl } from '../lib/profilePhoto';
import { HeartButton, StockAlertButton } from './SaveProductButtons';
import { addRecentProduct } from '../lib/recentProducts';
import { photoSize } from '../lib/photoSize';

const FLAG_URL = 'https://upload.wikimedia.org/wikipedia/commons/1/11/Flag_of_Sri_Lanka.svg';

// Counts the click for the seller's dashboard. Sample products (no sellerId) are skipped.
export function trackContactClick(product, platform = 'WHATSAPP') {
  if (!product.sellerId) return;
  API.post('/products/track-click', { productId: product.id, platform }).catch(() => {});
}

export const trackWhatsAppClick = (product) => trackContactClick(product, 'WHATSAPP');

export default function ProductCard({ product, onOpen, note = null }) {
  const { t, lang } = useLanguage();
  const [imageFailed, setImageFailed] = useState(false);
  const { canContact } = useCanContact();
  const router = useRouter();
  const hydrated = useHydrated();
  const photoRef = useRef(null);

  // Product details are open to everyone; customer registration is only needed to contact a seller.
  const openInStore = () => {
    if (!hydrated) return;
    addRecentProduct(product.id);
    if (onOpen) {
      // The photo box is passed on so the pop-up can grow out of it (src/lib/morph.js)
      onOpen(product, photoRef.current);
      return;
    }
    const target = `/store?product=${encodeURIComponent(product.id)}`;
    router.push(target);
  };

  const seller = getSeller(product);
  const sellerPhoto = profilePhotoUrl(seller);
  const example = !product.sellerId;
  const image = photoSize(product.images?.[0], 480);
  const outOfStock = product.stock === 0;
  const whatsapp = example || outOfStock ? '' : toWhatsAppNumber(seller.whatsappNo);
  const messenger = example || outOfStock ? null : messengerLink(product);
  const whatsappLink = !example && whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(
        `Hello! I'm interested in "${product.title}" on Lanka Women E-Market.`
      )}`
    : null;

  return (
    <>
      <article
        data-tilt
        className="group relative flex h-full min-w-0 flex-col rounded-[22px] border border-ink/8 bg-white p-2 shadow-sm sm:rounded-[28px] sm:p-3 shadow-ink/5 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-ink/10 hover:border-ink/15"
      >
        <button
          type="button"
          onClick={openInStore}
          aria-label={`${t.store.viewProduct}: ${product.title}`}
          className="flex w-full flex-1 flex-col rounded-[18px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-magenta"
        >
          {/* Image */}
          <div ref={photoRef} data-product-photo={product.id} className="shine photo-placeholder relative aspect-square overflow-hidden rounded-[20px]">
            {image && !imageFailed ? (
              <FadeImage
                src={image}
                loading="lazy"
                decoding="async"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-108"
              />
            ) : (
              // No photo yet: a soft lotus with the product's category
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-3 text-center">
                <Lotus className="h-auto w-2/5 max-w-28 opacity-80 transition-transform duration-700 ease-out group-hover:scale-105" />
                {product.category && (
                  <span className="text-xs font-semibold text-magenta-dark/80 dark:text-magenta-light/80">
                    {t.categories[product.category] || product.category}
                  </span>
                )}
              </div>
            )}
            {example ? (
              <span className="absolute left-3 top-3 rounded-full bg-ink/75 px-3 py-1.5 text-[10px] font-bold text-white shadow-sm ring-1 ring-white/35 backdrop-blur-md">
                {t.store.exampleBadge}
              </span>
            ) : product.seller?.status === 'APPROVED' ? (
              <span className="seller-badge absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-magenta px-3 py-1 text-[11px] font-semibold text-white shadow-md">
                <BadgeCheck className="h-3.5 w-3.5" />
                {t.verifiedSeller}
              </span>
            ) : (
              <span className="absolute right-2 top-2">
                <SellerStatusBadge status={product.seller?.status} />
              </span>
            )}
            {product.discount && (
              <DiscountBurst
                percent={product.discount.percent}
                className={`absolute top-3 ${example ? 'right-3' : 'left-3'}`}
              />
            )}
          </div>

          {/* Details */}
          <div className="flex flex-1 flex-col px-2 pb-1 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="line-clamp-1 font-semibold text-ink transition-colors duration-200 group-hover:text-magenta">{product.title}</h3>
              {product.reviewCount > 0 ? (
                <div className="flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  <span>{product.averageRating.toFixed(1)}</span>
                </div>
              ) : null}
            </div>
            <p className="mt-1 line-clamp-1 text-xs leading-5 text-ink/55 sm:line-clamp-2 sm:min-h-[2.5rem] sm:text-sm">
              {product.description}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
              <PriceTag product={product} />
              {product.category && (
                <span className="truncate max-w-[110px] sm:max-w-[140px] rounded-full bg-sand/70 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-ink/80">
                  {t.categories[product.category] || product.category}
                </span>
              )}
            </div>
            {product.stock != null && (
              <p className={`mt-2 text-xs font-semibold ${outOfStock ? 'text-red-600' : 'text-ink/55'}`}>
                {outOfStock ? t.cart.outOfStock : fill(t.cart.stockLeft, { count: product.stock })}
              </p>
            )}

            {/* Seller */}
            <div className="mt-3 flex items-center gap-2.5 border-t border-ink/5 pt-3">
              {sellerPhoto ? (
                <img src={sellerPhoto} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-magenta/20 shadow-xs" />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-magenta to-saffron text-xs font-bold text-white">
                  {initials(seller.businessName) || '?'}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-ink">{seller.businessName || '—'}</p>
                  {seller.reviewCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                      {seller.averageRating.toFixed(1)}
                    </span>
                  )}
                </div>
                {seller.district && (
                  <p className="flex items-center gap-1 text-xs text-ink/55">
                    <MapPin className="h-3 w-3 text-red-500 shrink-0" />
                    {districtName(seller.district, lang)}
                  </p>
                )}
                {note && <p className="mt-0.5 text-[11px] font-bold text-leaf sm:text-xs">{note}</p>}
              </div>
              <img src={FLAG_URL} alt="Sri Lanka" loading="lazy" decoding="async" className="hidden h-3.5 w-auto shrink-0 rounded-[2px] shadow-sm sm:block" />
            </div>
          </div>
        </button>

        {/* Save heart: sits over the photo's bottom-right corner (same box as the photo) */}
        {!example && (
          <div className="pointer-events-none absolute inset-x-2 top-2 aspect-square sm:inset-x-3 sm:top-3">
            <HeartButton product={product} className="pointer-events-auto absolute bottom-2 right-2" />
          </div>
        )}

        {outOfStock && !example && <StockAlertButton product={product} compact className="mt-3" />}

        {/* Order button */}
        {canContact && !example && (
          <div className="mt-4 flex flex-1 items-end gap-2">
            {whatsappLink ? (
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackWhatsAppClick(product)}
                className="group/order flex min-w-0 flex-1 items-center justify-center gap-2.5 rounded-full border border-emerald-600/30 bg-emerald-50/50 px-3 py-2 text-ink transition-all duration-200 hover:border-emerald-600 hover:bg-emerald-600 hover:text-white hover:shadow-md hover:shadow-emerald-600/25 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
              >
                <WhatsAppIcon className="h-5 w-5 shrink-0 text-emerald-600 transition-transform duration-300 group-hover/order:-rotate-12 group-hover/order:scale-110 group-hover/order:text-white" />
                <span className="flex flex-col items-start leading-tight">
                  <span className="text-sm font-semibold">{t.orderWhatsapp}</span>
                  <span className="hidden text-[11px] font-medium tabular-nums opacity-70 sm:block">{formatPhone(whatsapp)}</span>
                </span>
              </a>
            ) : (
              <span className="flex w-full items-center justify-center gap-2 rounded-full bg-sand/70 px-3 py-3 text-sm font-semibold text-ink/40">
                <WhatsAppIcon className="h-5 w-5" />
                {outOfStock ? (t.cart?.outOfStock || 'Out of Stock') : t.whatsappUnavailable}
              </span>
            )}
            {messenger && (
              <a
                href={messenger}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackContactClick(product, 'MESSENGER')}
                aria-label={t.store.chatMessenger}
                title={t.store.chatMessenger}
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border border-ink/15 text-[#0084ff] transition-colors hover:border-[#0084ff] hover:bg-[#0084ff] hover:text-white"
              >
                <MessengerIcon className="h-5 w-5" />
              </a>
            )}
          </div>
        )}
      </article>
    </>
  );
}
