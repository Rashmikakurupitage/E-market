'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck, BookOpen, Info, LayoutDashboard, MapPin, Package, PackageSearch, PackagePlus,
  Palette, Search, Layers, SlidersHorizontal, CookingPot, Flower2, Sparkles, Wheat, Star, Store, Tag, X, ArrowRight, Share2, WifiOff, ShoppingCart, Check,
} from 'lucide-react';
import API from '../../src/lib/api';
import { useLanguage, fill } from '../../src/lib/i18n';
import { useSession, useHydrated } from '../../src/lib/auth';
import { CATEGORIES, SHOW_SAMPLE_PRODUCTS, formatDate, formatPrice, getSeller, initials, messengerLink, whatsappOrderLink, withSampleProducts } from '../../src/lib/catalog';
import ProductCard, { trackContactClick } from '../../src/components/ProductCard';
import SearchAutocomplete from '../../src/components/SearchAutocomplete';
import VoiceSearchButton from '../../src/components/VoiceSearchButton';
import { matchesSearch } from '../../src/lib/searchWords';
import PriceTag from '../../src/components/DiscountBadge';
import SellerStatusBadge from '../../src/components/SellerStatusBadge';
import { useCanContact } from '../../src/components/ContactGate';
import WhatsAppIcon from '../../src/components/WhatsAppIcon';
import MessengerIcon from '../../src/components/MessengerIcon';
import CountUp from '../../src/components/CountUp';
import Reveal from '../../src/components/Reveal';
import { DotGrid, PageArt, Sparkle, Squiggle } from '../../src/components/Art';
import { inputClass } from '../../src/components/form';
import Portal from '../../src/components/Portal';
import ProductReviews from '../../src/components/ProductReviews';
import { joinForSpeech } from '../../src/lib/speech';
import ListenButton from '../../src/components/ListenButton';
import NearMeBar from '../../src/components/NearMeBar';
import { canonicalDistrict, districtDistance, districtName, loadHomeDistrict, saveHomeDistrict } from '../../src/lib/districts';
import { HeartButton, StockAlertButton } from '../../src/components/SaveProductButtons';
import ReviewModal from '../../src/components/ReviewModal';
import { profilePhotoUrl } from '../../src/lib/profilePhoto';
import { addRecentProduct } from '../../src/lib/recentProducts';
import { loadCatalog, saveCatalog } from '../../src/lib/offlineCatalog';
import { addToCart, openCart } from '../../src/lib/cart';
import { flyToCart } from '../../src/lib/flyToCart';
import { morphPhoto } from '../../src/lib/morph';
import { photoSize } from '../../src/lib/photoSize';

const FLAG_URL = 'https://upload.wikimedia.org/wikipedia/commons/1/11/Flag_of_Sri_Lanka.svg';

// Icon and logo colour for each category
const CATEGORY_LOOK = {
  Handicrafts: { icon: Palette, tile: 'bg-rose-500 text-white' },
  Textiles: { icon: Layers, tile: 'bg-indigo-600 text-white' },
  'Agri-Products': { icon: Wheat, tile: 'bg-emerald-600 text-white' },
  'Food & Spices': { icon: CookingPot, tile: 'bg-amber-600 text-white' },
  'Beauty & Personal Care': { icon: Flower2, tile: 'bg-purple-600 text-white' },
};
const DEFAULT_LOOK = { icon: Tag, tile: 'bg-ink text-white' };

const SORTS = {
  newest: (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
  priceLow: (a, b) => priceOf(a) - priceOf(b),
  priceHigh: (a, b) => priceOf(b) - priceOf(a),
  name: (a, b) => String(a.title).localeCompare(String(b.title)),
};
// "Near me": same district first, then the closest districts, newest first within each
const nearestFirst = (home) => (a, b) => {
  const da = districtDistance(home, getSeller(a).district) ?? 9999;
  const db = districtDistance(home, getSeller(b).district) ?? 9999;
  return da - db || SORTS.newest(a, b);
};
// Products without a price go last when sorting by price
function priceOf(product) {
  const value = Number(product.price);
  return product.price === null || product.price === undefined || Number.isNaN(value) ? Number.MAX_SAFE_INTEGER : value;
}

// Sample products have no seller id; they are shown only while the database has no products to sell
const isExample = (product) => !product.sellerId;

function SellerLine({ product }) {
  const { lang } = useLanguage();
  const seller = getSeller(product);
  const sellerPhoto = profilePhotoUrl(seller);
  return (
    <div className="flex items-center gap-3">
      {sellerPhoto ? (
        <img src={sellerPhoto} alt="" loading="lazy" decoding="async" className="h-10 w-10 shrink-0 rounded-full object-cover shadow-sm ring-2 ring-white" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-magenta to-saffron text-xs font-bold text-white shadow-sm ring-2 ring-white">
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
      </div>
      <img src={FLAG_URL} alt="Sri Lanka" loading="lazy" decoding="async" className="h-4 w-auto shrink-0 rounded-[3px] shadow-sm ring-1 ring-ink/5" />
    </div>
  );
}





// Full details in a pop-up: big picture, description, seller and contact actions
function QuickView({ product, onClose, morphed = false }) {
  const { t, lang } = useLanguage();
  const session = useSession();
  const s = t.store;
  const example = isExample(product);
  const seller = getSeller(product);
  const [showSellerReviews, setShowSellerReviews] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const photos = (product.images || []).filter(Boolean);
  const [photoIndex, setPhotoIndex] = useState(0);
  const image = photos[photoIndex] || photos[0];
  const { canContact } = useCanContact();
  const whatsapp = canContact && !example ? whatsappOrderLink(product) : null;
  const messenger = canContact && !example ? messengerLink(product) : null;
  const dialogRef = useRef(null);
  const [justAdded, setJustAdded] = useState(false);
  const role = session?.user?.role;
  // Customers and visitors can add to the cart; sellers and staff cannot buy
  const canBuy = !example && product.stock !== 0 && product.price !== null && product.price !== undefined && (!role || role === 'CUSTOMER');
  const addProductToCart = (event) => {
    const button = event.currentTarget;
    addToCart(product);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2200);
    // The photo flies from the button into the cart, then the cart opens
    flyToCart(button, image, () => window.setTimeout(openCart, 250));
  };
  const shareProduct = async () => {
    const url = new URL(`/store?product=${encodeURIComponent(product.id)}`, window.location.origin).toString();
    const shareData = { title: product.title, text: product.description, url };
    setShareStatus('');
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        setShareStatus(s.shareSuccess);
      } catch (error) {
        if (error.name !== 'AbortError') setShareStatus(s.shareError);
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareStatus(s.shareCopied);
    } catch {
      setShareStatus(s.shareError);
    }
  };

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const getFocusable = () => [...(dialog?.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ) || [])].filter((element) => element.getClientRects().length > 0);
    const focusable = getFocusable();
    (focusable[0] || dialog)?.focus();

    const onKey = (event) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const currentFocusable = getFocusable();
      if (currentFocusable.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = currentFocusable[0];
      const last = currentFocusable[currentFocusable.length - 1];
      if (!dialog?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (previousFocus instanceof HTMLElement && previousFocus !== document.body && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [onClose]);

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" className="glass-backdrop absolute inset-0 animate-page-in" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-view-title"
        tabIndex={-1}
        className={`glass-panel no-glass relative grid max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-t-[32px] bg-white shadow-2xl focus:outline-none sm:rounded-[32px] md:grid-cols-2 ${morphed ? '' : 'animate-zoom-in'}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={s.close}
          className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-ink shadow-md backdrop-blur transition-colors hover:bg-ink hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        {/* On computers the photo stays in view while the details beside it scroll */}
        <div className="qv-photo relative aspect-square bg-sand md:sticky md:top-0 md:aspect-auto md:h-[min(92vh,680px)] md:min-h-[460px] md:self-start">
          {image ? (
            <img src={photoSize(image, 800)} alt={product.title} decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-ink/20">
              <Package className="h-16 w-16" />
            </span>
          )}
          {photos.length > 1 && (
            <div className="absolute inset-x-0 bottom-0 flex gap-2 overflow-x-auto bg-linear-to-t from-black/55 to-transparent p-3 pt-8">
              {photos.map((src, index) => (
                <button
                  key={src + index}
                  type="button"
                  onClick={() => setPhotoIndex(index)}
                  aria-label={`${product.title} ${index + 1} / ${photos.length}`}
                  aria-current={index === photoIndex}
                  className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg ring-2 transition-all ${index === photoIndex ? 'ring-white' : 'opacity-70 ring-white/30 hover:opacity-100'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col p-4 sm:p-8 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {product.category && (
              <span className="rounded-full bg-sand/70 px-3 py-1 text-xs font-semibold text-ink/80">
                {t.categories[product.category] || product.category}
              </span>
            )}
            {example ? (
              <span className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white">{s.exampleBadge}</span>
            ) : product.seller?.status === 'APPROVED' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-magenta/10 px-3 py-1 text-xs font-semibold text-magenta">
                <BadgeCheck className="h-3.5 w-3.5" />
                {t.verifiedSeller}
              </span>
            ) : (
              <SellerStatusBadge status={product.seller?.status} />
            )}
          </div>

          <h2 id="quick-view-title" className="mt-4 pr-10 text-2xl sm:text-3xl font-bold leading-tight text-ink break-words">{product.title}</h2>
          <div className="mt-3">
            <PriceTag product={product} large />
          </div>
          {product.stock != null && (
            <p className={`mt-2 text-sm font-semibold ${product.stock === 0 ? 'text-red-600' : 'text-ink/60'}`}>
              {product.stock === 0 ? t.cart.outOfStock : fill(t.cart.stockLeft, { count: product.stock })}
            </p>
          )}
          {!example && <StockAlertButton product={product} className="mt-3" />}
          <ListenButton
            className="mt-4"
            label={product.title}
            text={() => {
              // "LKR 2,800" is read as "2800 rupees" in the chosen language (see cleanForSpeech)
              const price = formatPrice(product.discount?.salePrice ?? product.price) || t.priceOnRequest;
              return joinForSpeech([product.title, price, product.description, seller.businessName && `${s.soldBy}: ${seller.businessName}`, districtName(seller.district, lang)]);
            }}
          />
          <p className="mt-4 text-sm leading-relaxed text-ink/70">{product.description}</p>

          <div className="mt-6 rounded-[22px] bg-cream p-4 ring-1 ring-ink/5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold text-ink/50">{s.soldBy}</p>
              {seller.id && (
                <button
                  type="button"
                  onClick={() => setShowSellerReviews(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-500/20"
                >
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  <span>
                    {seller.reviewCount > 0
                      ? `${seller.averageRating.toFixed(1)} (${seller.reviewCount})`
                      : t.store?.sellerReviews?.title || 'Seller Reviews'}
                  </span>
                </button>
              )}
            </div>
            <SellerLine product={product} />
          </div>

          {!example && <ProductReviews productId={product.id} session={session} />}

          {showSellerReviews && seller.id && (
            <ReviewModal
              isOpen={showSellerReviews}
              onClose={() => setShowSellerReviews(false)}
              type="seller"
              targetId={seller.id}
              title={seller.businessName}
              subtitle={districtName(seller.district, lang)}
              session={session}
            />
          )}

          <div className="mt-auto pt-6">
            {canBuy && (
              <button
                type="button"
                onClick={addProductToCart}
                className="mb-2.5 flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-ink px-5 py-3.5 text-base font-bold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-magenta"
              >
                {justAdded ? <Check className="h-5 w-5" /> : <ShoppingCart className="h-5 w-5" />}
                <span aria-live="polite">{justAdded ? s.added : s.addToCart}</span>
              </button>
            )}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              {!example && <HeartButton product={product} className="h-[50px] w-full shrink-0 bg-white sm:w-[50px]" />}
              <button
                type="button"
                onClick={shareProduct}
                className="flex items-center justify-center gap-2 rounded-full border border-ink/15 px-5 py-3.5 text-sm font-semibold text-ink transition-colors hover:border-magenta hover:bg-magenta/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-magenta"
              >
                <Share2 className="h-4 w-4" />
                {s.shareProduct}
              </button>
              {example ? (
                <span className="flex flex-1 items-center justify-center rounded-full bg-sand/70 px-4 py-3 text-sm font-semibold text-ink/40">{s.exampleButton}</span>
              ) : null}
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackContactClick(product, 'WHATSAPP')}
                  className="flex items-center justify-center gap-2 rounded-full border border-ink/15 px-5 py-3.5 text-sm font-semibold text-ink transition-colors hover:border-leaf hover:bg-leaf hover:text-white"
                >
                  <WhatsAppIcon className="h-5 w-5 text-leaf" />
                  {t.orderWhatsapp}
                </a>
              )}
              {messenger && (
                <a
                  href={messenger}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackContactClick(product, 'MESSENGER')}
                  className="flex items-center justify-center gap-2 rounded-full border border-ink/15 px-5 py-3.5 text-sm font-semibold text-ink transition-colors hover:border-[#0084ff] hover:bg-[#0084ff] hover:text-white"
                >
                  <MessengerIcon className="h-5 w-5 text-[#0084ff]" />
                  {t.store.chatMessenger}
                </a>
              )}
            </div>
            {!canContact && !example && (
              <div className="mt-4 rounded-2xl border border-brand-200/70 bg-brand-50/70 p-4 text-center">
                <p className="text-sm font-semibold text-ink">{s.guestContactPrompt}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Link href="/register?as=customer" className="rounded-full bg-magenta px-4 py-2 text-xs font-bold text-white transition hover:bg-magenta-dark">
                    {s.guestContactCta}
                  </Link>
                  <Link href="/login?as=customer" className="rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-semibold text-ink transition hover:border-magenta hover:text-magenta">
                    {t.login}
                  </Link>
                </div>
              </div>
            )}
            {shareStatus && <p role="status" className="mt-2 text-center text-xs text-ink/65">{shareStatus}</p>}
            {!example && product.price !== null && product.price !== undefined && whatsapp && <p className="mt-3 text-center text-xs text-ink/50">{s.payNote}</p>}
          </div>
        </div>
      </div>
    </div>
</Portal>
  );
}

function StoreCardSkeleton() {
  return (
    <div className="rounded-[28px] border border-ink/5 bg-white p-3">
      <div className="skeleton aspect-square rounded-[22px]" />
      <div className="space-y-3 px-2 pb-1 pt-4">
        <div className="skeleton h-4 w-3/4 rounded-full" />
        <div className="skeleton h-3 w-full rounded-full" />
        <div className="skeleton h-9 w-full rounded-full" />
        <div className="skeleton h-11 w-full rounded-full" />
      </div>
    </div>
  );
}

export default function StorePage() {
  const { t, lang } = useLanguage();
  const s = t.store;
  const session = useSession();
  const hydrated = useHydrated();
  const isSeller = session?.user?.role === 'SELLER';

  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | examples
  const [savedCopyAt, setSavedCopyAt] = useState(null); // set when showing the phone's saved copy (offline)
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [district, setDistrict] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('newest');
  const [homeDistrict, setHomeDistrict] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState(null);
  const [morphed, setMorphed] = useState(false);
  const selectedRef = useRef(null);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  // Let visitors inspect products; registration is requested only when they want to contact a seller.
  // The photo grows from the card into the pop-up (src/lib/morph.js).
  const openProduct = (product, photo) => {
    addRecentProduct(product.id);
    morphPhoto(photo, () => {
      setMorphed(Boolean(photo));
      setSelected(product);
    }, '.qv-photo');
  };

  const closeProduct = useCallback(() => {
    const current = selectedRef.current;
    const done = () => {
      setSelected(null);
      setMorphed(false);
    };
    // ...and shrinks back into its card when the pop-up closes
    if (current) morphPhoto(document.querySelector('.qv-photo'), done, `[data-product-photo="${CSS.escape(String(current.id))}"]`);
    else done();
    if (new URLSearchParams(window.location.search).has('product')) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  useEffect(() => {
    let ignore = false;
    // Weak signal: show the copy saved on this phone straight away, then swap in the fresh list
    const saved = loadCatalog();
    if (saved) {
      /* eslint-disable react-hooks/set-state-in-effect */
      setProducts(withSampleProducts(saved.products));
      setStatus('ready');
      /* eslint-enable react-hooks/set-state-in-effect */
    }
    API.get('/products', { timeout: 15000 })
      .then((res) => {
        const fetched = res.data?.products || res.data;
        if (ignore) return;
        const hasLiveProducts = Array.isArray(fetched) && fetched.length > 0;
        const list = withSampleProducts(fetched);
        setProducts(list);
        setStatus(hasLiveProducts || !SHOW_SAMPLE_PRODUCTS ? 'ready' : 'examples');
        setSavedCopyAt(null);
        if (hasLiveProducts) saveCatalog(fetched);
      })
      .catch(() => {
        if (ignore) return;
        if (saved) {
          // No connection: keep showing the saved copy and say how old it is
          setSavedCopyAt(saved.savedAt);
          return;
        }
        setProducts(withSampleProducts([]));
        setStatus(SHOW_SAMPLE_PRODUCTS ? 'examples' : 'ready');
      });
    return () => {
      ignore = true;
    };
  }, []);

  // Initialize filters from URL parameters (e.g., from home page district/seller links)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const cat = params.get('category');
    const dist = params.get('district');
    const q = params.get('q') || params.get('seller');
    /* eslint-disable react-hooks/set-state-in-effect */
    if (cat) setCategory(cat);
    if (dist) setDistrict(dist);
    if (q) setQuery(q);
    // "Near me": the district this phone chose before
    const home = loadHomeDistrict();
    if (home) {
      setHomeDistrict(home);
      setSort('nearest');
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const changeHomeDistrict = (value) => {
    setHomeDistrict(value);
    saveHomeDistrict(value);
    setSort(value ? 'nearest' : 'newest');
    if (district !== 'all') setDistrict(value || 'all');
  };

  // A link like /store?product=<id> (from the home page or direct link) opens that product straight away
  useEffect(() => {
    if (!hydrated || status === 'loading') return;
    const id = new URLSearchParams(window.location.search).get('product');
    if (!id) return;
    const found = products.find((item) => String(item.id) === id);
    if (!found) return;
    addRecentProduct(found.id);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected(found);
  }, [hydrated, status, products, session]);

  const districts = useMemo(
    () => [...new Set(products.map((p) => getSeller(p).district).filter(Boolean))].sort(),
    [products]
  );
  const sellerCount = useMemo(() => new Set(products.map((p) => p.sellerId || getSeller(p).businessName)).size, [products]);

  const searchSuggestions = useMemo(() => {
    const suggestionMap = new Map();
    products.forEach((product) => {
      const seller = getSeller(product);
      [
        product.title,
        product.category,
        seller.businessName,
        seller.district,
        ...(Array.isArray(product.tags) ? product.tags : []),
      ].forEach((value) => {
        if (!value || typeof value !== 'string') return;
        const key = value.trim().toLowerCase();
        if (!key) return;
        suggestionMap.set(key, (suggestionMap.get(key) || 0) + 1);
      });
    });
    return [...suggestionMap.entries()]
      .filter(([key]) => key.length > 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([key]) => key);
  }, [products]);

  const activeFilters = useMemo(() => {
    const entries = [];
    if (query.trim()) entries.push({ key: 'query', label: `Search: “${query.trim()}”`, onRemove: () => setQuery('') });
    if (category !== 'all') entries.push({ key: 'category', label: `Category: ${t.categories[category] || category}`, onRemove: () => setCategory('all') });
    if (district !== 'all') entries.push({ key: 'district', label: `${s.district}: ${districtName(district, lang)}`, onRemove: () => setDistrict('all') });
    if (minPrice || maxPrice) {
      const priceLabel = [minPrice ? `LKR ${minPrice}` : 'Any', maxPrice ? `to LKR ${maxPrice}` : 'and up']
        .join(' ');
      entries.push({ key: 'price', label: `Price: ${priceLabel}`, onRemove: () => { setMinPrice(''); setMaxPrice(''); } });
    }
    return entries;
  }, [category, district, lang, maxPrice, minPrice, query, s.district, t.categories]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minPrice === '' ? null : Number(minPrice);
    const max = maxPrice === '' ? null : Number(maxPrice);
    return products
      .filter((product) => {
        const seller = getSeller(product);
        if (category !== 'all' && product.category !== category) return false;
        if (district !== 'all' && (canonicalDistrict(seller.district) || seller.district) !== district) return false;
        const price = Number(product.price);
        const hasPrice = product.price !== null && product.price !== undefined && !Number.isNaN(price);
        if (min !== null && (!hasPrice || price < min)) return false;
        if (max !== null && (!hasPrice || price > max)) return false;
        if (!q) return true;
        // Every word must match; Sinhala and Tamil words also match their English meaning (see searchWords.js)
        return matchesSearch([product.title, product.description, product.category, t.categories?.[product.category], seller.businessName, seller.district, districtName(seller.district, lang), ...(Array.isArray(product.tags) ? product.tags : [])], q);
      })
      .sort(sort === 'nearest' && homeDistrict ? nearestFirst(homeDistrict) : SORTS[sort] || SORTS.newest);
  }, [products, query, category, district, minPrice, maxPrice, sort, homeDistrict, lang, t.categories]);

  const localCount = useMemo(
    () => (homeDistrict ? products.filter((product) => canonicalDistrict(getSeller(product).district) === homeDistrict).length : 0),
    [products, homeDistrict]
  );
  // "In your district" / "About 40 km away" on each card while sorting by nearest
  const distanceNote = (product) => {
    if (sort !== 'nearest' || !homeDistrict) return null;
    const km = districtDistance(homeDistrict, getSeller(product).district);
    if (km === null) return null;
    return km === 0 ? t.nearMe.sameDistrict : fill(t.nearMe.kmAway, { km });
  };


  const filtersUsed = query || category !== 'all' || district !== 'all' || minPrice || maxPrice;
  const clearFilters = () => {
    setQuery('');
    setCategory('all');
    setDistrict('all');
    setMinPrice('');
    setMaxPrice('');
  };

  const activeFilterCount = activeFilters.length;

  const stats = [
    { value: products.length, label: s.statProducts },
    { value: sellerCount, label: s.statSellers },
    { value: districts.length, label: s.statDistricts },
  ];

  return (
    <main className="relative isolate flex-1 px-4 pb-20 pt-6 sm:px-6 sm:pt-8">
      <PageArt />
      <div className="mx-auto max-w-7xl">
        {/* Banner */}
        <section className="relative z-20 isolate animate-zoom-in overflow-visible rounded-[28px] sm:rounded-[40px] bg-ink px-4 py-8 text-white shadow-2xl shadow-ink/20 sm:px-10 sm:py-12">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 -z-10 h-72 w-72 rounded-full bg-magenta/50 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/4 -z-10 h-72 w-72 rounded-full bg-saffron/35 blur-3xl" />
          <DotGrid className="pointer-events-none absolute right-8 top-8 -z-10 hidden w-24 text-white/15 md:block" rows={4} cols={6} />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-1/3 -z-10 h-48 w-48 animate-spin-slow rounded-full border-2 border-dashed border-turmeric/30" />
          <Sparkle className="pointer-events-none absolute left-[46%] top-10 -z-10 h-5 w-5 animate-twinkle text-turmeric" />
          <Sparkle className="pointer-events-none absolute bottom-10 right-10 -z-10 h-4 w-4 animate-twinkle text-white/70 [animation-delay:-1.5s]" />

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.35fr_1fr]">
            <div className="draw-now min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full bg-turmeric px-3 py-1 text-xs font-bold text-ink">
                <Store className="h-3.5 w-3.5" />
                {s.tag}
              </span>
              <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">{s.title}</h1>
              <Squiggle className="mt-1 h-3 w-40" />
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/70 sm:text-base">{s.subtitle}</p>

              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="relative z-40 mt-6 sm:mt-7 flex max-w-xl flex-col xs:flex-row items-stretch xs:items-center gap-2 rounded-2xl xs:rounded-full bg-white/10 p-1.5 ring-1 ring-white/15 backdrop-blur transition-shadow focus-within:ring-2 focus-within:ring-turmeric/60"
              >
                <div className="relative flex flex-1 items-center gap-2 pl-2 sm:pl-3">
                  <label htmlFor="store-search" className="sr-only">{t.searchBtn}</label>
                  <Search className="h-5 w-5 shrink-0 text-white/50" aria-hidden="true" />
                  <SearchAutocomplete
                    id="store-search"
                    value={query}
                    products={products}
                    onChange={setQuery}
                    placeholder={t.searchPlaceholder}
                    ariaLabel={t.searchPlaceholder}
                    clearLabel={t.clearSearch}
                    className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-white placeholder:text-white/45 focus:outline-none sm:text-base"
                  />
                  <VoiceSearchButton
                    onResult={(said) => {
                      setQuery(said);
                      document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  />
                </div>
                <button type="submit" className="btn-shine shrink-0 rounded-xl xs:rounded-full bg-magenta px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-magenta/30 transition-colors hover:bg-magenta-dark text-center">
                  {t.searchBtn}
                </button>
              </form>
            </div>

            <ul className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
              {stats.map((stat, index) => (
                <li
                  key={stat.label}
                  className="min-w-0 animate-fade-up rounded-[24px] bg-white/8 px-2 py-4 text-center sm:px-3 sm:py-5 ring-1 ring-white/10 backdrop-blur"
                  style={{ animationDelay: `${200 + index * 120}ms` }}
                >
                  <p className="font-display text-3xl font-bold text-turmeric sm:text-4xl">
                    {status === 'loading' ? '–' : <CountUp value={stat.value} />}
                  </p>
                  <p className="mt-1 break-words text-[11px] font-medium text-white/70 sm:text-xs">{stat.label}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Categories */}
        <div className="no-scrollbar -mx-4 mt-8 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
          {['all', ...CATEGORIES].map((value, index) => {
            const active = category === value;
            const { icon: Icon, tile } = value === 'all' ? { icon: Sparkles, tile: 'bg-linear-to-br from-magenta to-saffron text-white' } : CATEGORY_LOOK[value] || DEFAULT_LOOK;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setCategory(value)}
                aria-pressed={active}
                className={`inline-flex shrink-0 animate-fade-up items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                  active ? 'bg-ink text-white shadow-lg shadow-ink/20' : 'glass text-ink/80 hover:bg-white'
                }`}
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${tile}`}>
                  <Icon className="h-4 w-4" />
                </span>
                {value === 'all' ? t.allCategories : t.categories[value]}
              </button>
            );
          })}
        </div>

        <div id="results" className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[270px_1fr]">
          {/* Filters */}
          <aside className={`${showFilters ? 'block' : 'hidden'} lg:block`}>
            <div className="glass space-y-5 rounded-[28px] p-5 lg:sticky lg:top-44">
              <h2 className="flex items-center gap-2 font-sans text-base font-bold text-ink">
                <SlidersHorizontal className="h-4 w-4 text-magenta" />
                {s.filters}
              </h2>

              <div>
                <label htmlFor="store-district" className="mb-1.5 block text-sm font-semibold text-ink">{s.district}</label>
                <select id="store-district" value={district} onChange={(e) => setDistrict(e.target.value)} className={inputClass(false)}>
                  <option value="all">{s.allDistricts}</option>
                  {districts.map((d) => (
                    <option key={d} value={d}>{districtName(d, lang)}</option>
                  ))}
                </select>
              </div>

              <fieldset>
                <legend className="mb-1.5 block text-sm font-semibold text-ink">{s.price}</legend>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" min="0" inputMode="numeric" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder={s.min} aria-label={`${s.price} ${s.min}`} className={inputClass(false)} />
                  <input type="number" min="0" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder={s.max} aria-label={`${s.price} ${s.max}`} className={inputClass(false)} />
                </div>
              </fieldset>

              <div>
                <label htmlFor="store-sort" className="mb-1.5 block text-sm font-semibold text-ink">{s.sort}</label>
                <select id="store-sort" value={sort} onChange={(e) => setSort(e.target.value)} className={inputClass(false)}>
                  {homeDistrict && <option value="nearest">{t.nearMe.sortNearest}</option>}
                  <option value="newest">{s.sortNewest}</option>
                  <option value="priceLow">{s.sortPriceLow}</option>
                  <option value="priceHigh">{s.sortPriceHigh}</option>
                  <option value="name">{s.sortName}</option>
                </select>
              </div>

              {filtersUsed && (
                <button type="button" onClick={clearFilters} className="w-full rounded-full border border-ink/15 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-ink hover:bg-ink hover:text-white">
                  {t.clearFilters}
                </button>
              )}
            </div>
          </aside>

          {/* Products */}
          <section aria-live="polite" className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <p className="text-sm font-semibold text-ink/60">
                  {status === 'loading' ? '…' : fill(s.showing, { count: visible.length })}
                </p>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center rounded-full bg-magenta/10 px-2.5 py-1 text-[11px] font-bold text-magenta ring-1 ring-magenta/15">
                    {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''} active
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((open) => !open)}
                aria-expanded={showFilters}
                className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink shadow-sm ring-1 ring-ink/10 lg:hidden"
              >
                <SlidersHorizontal className="h-4 w-4" />
                {s.filters}
              </button>
            </div>

            {activeFilterCount > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {activeFilters.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={filter.onRemove}
                    className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink/80 shadow-sm transition-colors hover:border-magenta hover:text-magenta"
                  >
                    <span>{filter.label}</span>
                    <X className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            )}

            {!query && searchSuggestions.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink/40">Popular:</span>
                {searchSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setQuery(suggestion)}
                    className="rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition-colors hover:border-magenta hover:text-magenta"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            {savedCopyAt && (
              <p role="status" className="mt-4 flex items-start gap-2.5 rounded-[20px] bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-900 ring-1 ring-sky-200">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
                {fill(t.offline.savedCopy, { date: formatDate(savedCopyAt, lang) })}
              </p>
            )}

            {status === 'examples' && (
              <p className="mt-4 flex items-start gap-2.5 rounded-[20px] bg-turmeric/20 px-4 py-3 text-sm text-ink ring-1 ring-turmeric/40">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-saffron" />
                {s.examples}
              </p>
            )}

            {status !== 'loading' && (
              <NearMeBar
                homeDistrict={homeDistrict}
                onChange={changeHomeDistrict}
                localCount={localCount}
                onlyMine={Boolean(homeDistrict) && district === homeDistrict}
                onToggleOnlyMine={() => setDistrict(district === homeDistrict ? 'all' : homeDistrict)}
              />
            )}

            {status === 'loading' ? (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => <StoreCardSkeleton key={i} />)}
              </div>
            ) : visible.length > 0 ? (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-3">
                {visible.map((product, index) => (
                  <Reveal key={product.id} delay={(index % 3) * 80} className="grid min-w-0 grid-cols-1">
                    <ProductCard product={product} onOpen={(item, photo) => openProduct(product, photo)} note={distanceNote(product)} />
                  </Reveal>
                ))}
              </div>
            ) : (
              <div className="mt-5 animate-fade-up rounded-[28px] border border-dashed border-ink/15 bg-white/70 px-6 py-16 text-center">
                <PackageSearch className="mx-auto h-12 w-12 text-ink/25" />
                <p className="mt-4 font-bold text-ink">{t.noResults}</p>
                <p className="mt-1 text-sm text-ink/55">{t.noResultsSub}</p>
                <button type="button" onClick={clearFilters} className="btn-shine mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-magenta">
                  {t.clearFilters}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Sell on the Store */}
        <Reveal
          animation="zoom-in"
          className="relative isolate mt-16 overflow-hidden rounded-[40px] bg-linear-to-br from-magenta-dark via-magenta to-saffron px-6 py-10 text-white shadow-2xl shadow-magenta/20 sm:px-12 sm:py-12"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-12 -z-10 h-40 w-40 animate-spin-slow rounded-full border-2 border-dashed border-white/25" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 right-10 -z-10 h-56 w-56 rounded-full bg-turmeric/40 blur-3xl" />
          <Sparkle className="pointer-events-none absolute right-[35%] top-6 -z-10 h-5 w-5 animate-twinkle text-white/80" />

          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white ring-1 ring-white/25">
                <Store className="h-3.5 w-3.5" />
                {t.navSellers}
              </span>
              <h2 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">{s.sellTitle}</h2>
              <p className="mt-3 text-sm leading-relaxed text-white/85 sm:text-base">{isSeller ? s.sellerText : s.sellText}</p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
              {isSeller ? (
                <>
                  <Link href="/dashboard#add-product" className="btn-shine group inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-ink shadow-lg transition-colors hover:bg-turmeric">
                    <PackagePlus className="h-4 w-4" />
                    {s.addProduct}
                  </Link>
                  <Link href="/dashboard#orders" className="inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold text-white ring-1 ring-white/40 transition-colors hover:bg-white/10">
                    <LayoutDashboard className="h-4 w-4" />
                    {s.myOrders}
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/register" className="btn-shine group inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-ink shadow-lg transition-colors hover:bg-turmeric">
                    {t.register.submit}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                  <Link href="/support#seller-guide" className="inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold text-white ring-1 ring-white/40 transition-colors hover:bg-white/10">
                    <BookOpen className="h-4 w-4" />
                    {t.home.guideBtn}
                  </Link>
                </>
              )}
            </div>
          </div>
        </Reveal>
      </div>

      {selected && <QuickView key={selected.id} product={selected} onClose={closeProduct} morphed={morphed} />}
    </main>
  );
}
