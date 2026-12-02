'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CircleAlert, CircleX, CookingPot, Flower2, Hourglass, Layers, LoaderCircle,
  Palette, Pencil, Plus, Tag, Wheat, X,
} from 'lucide-react';
import API from '../lib/api';
import { fill, useLanguage } from '../lib/i18n';
import { CATEGORIES, cleanMessengerUrl, formatPrice } from '../lib/catalog';
import { inputClass } from './form';
import Portal from './Portal';
import ProductPhotosField from './ProductPhotosField';
import { joinForSpeech } from '../lib/speech';
import ListenButton from './ListenButton';

// Words for the wizard, in all three languages
const TEXT = {
  en: {
    title: 'Add a new product',
    stepOf: 'Step {step} of {total}',
    back: 'Back',
    next: 'Next',
    skip: 'Skip this step',
    close: 'Close',
    closeConfirm: 'Close without saving? What you typed will be lost.',
    keepEditing: 'Keep adding',
    closeAnyway: 'Yes, close',
    submit: 'Add my product',
    saving: 'Adding your product...',
    optional: 'You can skip this',
    change: 'Change',
    notGiven: 'Not given',
    error: "Couldn't add the product. Please try again.",
    pending: 'Your seller account is still waiting for approval. You can look through the steps, but you can add products only after you are approved.',
    rejected: 'Your seller account was not approved, so you cannot add new products.',
    steps: {
      name: {
        short: 'Name',
        q: 'What is your product called?',
        hint: 'Write a short, simple name that customers will understand.',
        placeholder: 'e.g. Handwoven reed bag',
        required: 'Please write a name for your product.',
      },
      category: { short: 'Type', q: 'What type of product is it?', hint: 'Tap the one group that fits best.' },
      photos: {
        short: 'Photos',
        q: 'Add photos of your product',
        hint: 'Clear, bright photos help it sell. You can add up to 5 photos. The first one is shown in the shop.',
      },
      price: {
        short: 'Price',
        q: 'How much does it cost, and how many do you have?',
        hint: 'Leave the price empty if you want customers to ask you for the price.',
        price: 'Price in rupees (LKR)',
        stock: 'How many do you have?',
        stockHint: 'Leave empty if you make it to order.',
        priceInvalid: 'The price must be a number, 0 or more.',
        stockInvalid: 'The number must be a whole number from 0 to 1,000,000.',
      },
      description: {
        short: 'About',
        q: 'Tell customers about it',
        hint: 'What is it made of? What size is it? How long does delivery take?',
        placeholder: 'e.g. Made from natural reed by hand in Kurunegala. 30 cm wide. Delivery in 3 days.',
      },
      extras: {
        short: 'Extras',
        q: 'Extra choices',
        hint: 'These are not needed. Add a discount, or a Facebook Messenger link so customers can chat with you.',
        discount: 'Discount (%)',
        discountHint: 'A whole number from 1 to 90.',
        endsAt: 'Discount ends on',
        messenger: 'Messenger link',
        messengerHint: 'For example m.me/yourshop',
        messengerInvalid: 'Enter a Facebook Messenger link, e.g. m.me/yourshop',
        discountInvalid: 'The discount must be a whole number from 1 to 90.',
      },
      review: { short: 'Check', q: 'Check your product', hint: 'If everything looks right, press "Add my product".' },
    },
    summary: { photos: '{count} photo(s)', priceOnRequest: 'Customers ask for the price', stockNotTracked: 'Not counted' },
  },
  si: {
    title: 'නව නිෂ්පාදනයක් එක් කරන්න',
    stepOf: 'පියවර {step} / {total}',
    back: 'ආපසු',
    next: 'ඊළඟට',
    skip: 'මෙම පියවර මඟ හරින්න',
    close: 'වසන්න',
    closeConfirm: 'සුරකින්නේ නැතිව වසන්නද? ඔබ ලියූ දේ නැති වේ.',
    keepEditing: 'දිගටම එක් කරන්න',
    closeAnyway: 'ඔව්, වසන්න',
    submit: 'මගේ නිෂ්පාදනය එක් කරන්න',
    saving: 'ඔබේ නිෂ්පාදනය එක් කරමින්...',
    optional: 'මෙය මඟ හැරිය හැක',
    change: 'වෙනස් කරන්න',
    notGiven: 'දී නැත',
    error: 'නිෂ්පාදනය එක් කළ නොහැකි විය. නැවත උත්සාහ කරන්න.',
    pending: 'ඔබේ අලෙවිකරු ගිණුම තවමත් අනුමැතිය සඳහා රැඳී සිටී. පියවර බැලිය හැකි නමුත්, අනුමත වූ පසුව පමණක් නිෂ්පාදන එක් කළ හැක.',
    rejected: 'ඔබේ අලෙවිකරු ගිණුම අනුමත නොවූ නිසා නව නිෂ්පාදන එක් කළ නොහැක.',
    steps: {
      name: {
        short: 'නම',
        q: 'ඔබේ නිෂ්පාදනයේ නම කුමක්ද?',
        hint: 'පාරිභෝගිකයන්ට තේරෙන කෙටි, සරල නමක් ලියන්න.',
        placeholder: 'උදා: අතින් වියූ පන් බෑගය',
        required: 'කරුණාකර නිෂ්පාදනයට නමක් ලියන්න.',
      },
      category: { short: 'වර්ගය', q: 'මෙය කුමන වර්ගයේ නිෂ්පාදනයක්ද?', hint: 'වඩාත්ම ගැළපෙන කාණ්ඩය ඔබන්න.' },
      photos: {
        short: 'ඡායාරූප',
        q: 'නිෂ්පාදනයේ ඡායාරූප එක් කරන්න',
        hint: 'පැහැදිලි, දීප්තිමත් ඡායාරූප විකිණීමට උදව් වේ. ඡායාරූප 5ක් දක්වා එක් කළ හැක. පළමු ඡායාරූපය වෙළඳසැලේ පෙන්වයි.',
      },
      price: {
        short: 'මිල',
        q: 'මිල කීයද, ඔබ ළඟ කීයක් තිබේද?',
        hint: 'පාරිභෝගිකයන් ඔබෙන් මිල විමසීමට නම් මිල හිස්ව තබන්න.',
        price: 'මිල රුපියල් වලින් (LKR)',
        stock: 'ඔබ ළඟ කීයක් තිබේද?',
        stockHint: 'ඇණවුමට අනුව සාදන්නේ නම් හිස්ව තබන්න.',
        priceInvalid: 'මිල 0 හෝ ඊට වැඩි අංකයක් විය යුතුය.',
        stockInvalid: 'ප්‍රමාණය 0 සිට 1,000,000 දක්වා පූර්ණ සංඛ්‍යාවක් විය යුතුය.',
      },
      description: {
        short: 'විස්තරය',
        q: 'පාරිභෝගිකයන්ට මේ ගැන කියන්න',
        hint: 'එය සාදා ඇත්තේ කුමකින්ද? ප්‍රමාණය කීයද? බෙදාහැරීමට කොපමණ කාලයක් ගතවේද?',
        placeholder: 'උදා: කුරුණෑගලදී ස්වාභාවික පන් වලින් අතින් වියූවකි. පළල සෙ.මී. 30. දින 3කින් බෙදාහැරීම.',
      },
      extras: {
        short: 'අමතර',
        q: 'අමතර තේරීම්',
        hint: 'මේවා අත්‍යවශ්‍ය නැත. වට්ටමක් හෝ පාරිභෝගිකයන්ට ඔබ සමඟ කතා කිරීමට Facebook Messenger සබැඳියක් එක් කළ හැක.',
        discount: 'වට්ටම (%)',
        discountHint: '1 සිට 90 දක්වා පූර්ණ සංඛ්‍යාවක්.',
        endsAt: 'වට්ටම අවසන් වන දිනය',
        messenger: 'Messenger සබැඳිය',
        messengerHint: 'උදා: m.me/yourshop',
        messengerInvalid: 'Facebook Messenger සබැඳියක් ඇතුළත් කරන්න, උදා: m.me/yourshop',
        discountInvalid: 'වට්ටම 1 සිට 90 දක්වා පූර්ණ සංඛ්‍යාවක් විය යුතුය.',
      },
      review: { short: 'පරීක්ෂාව', q: 'ඔබේ නිෂ්පාදනය පරීක්ෂා කරන්න', hint: 'සියල්ල නිවැරදි නම් "මගේ නිෂ්පාදනය එක් කරන්න" ඔබන්න.' },
    },
    summary: { photos: 'ඡායාරූප {count}', priceOnRequest: 'පාරිභෝගිකයන් මිල විමසයි', stockNotTracked: 'ගණන් නොකෙරේ' },
  },
  ta: {
    title: 'புதிய தயாரிப்பைச் சேர்க்கவும்',
    stepOf: 'படி {step} / {total}',
    back: 'பின்',
    next: 'அடுத்து',
    skip: 'இந்தப் படியைத் தவிர்க்கவும்',
    close: 'மூடு',
    closeConfirm: 'சேமிக்காமல் மூடவா? நீங்கள் எழுதியவை இழக்கப்படும்.',
    keepEditing: 'தொடர்ந்து சேர்க்கவும்',
    closeAnyway: 'ஆம், மூடு',
    submit: 'என் தயாரிப்பைச் சேர்',
    saving: 'உங்கள் தயாரிப்பு சேர்க்கப்படுகிறது...',
    optional: 'இதைத் தவிர்க்கலாம்',
    change: 'மாற்று',
    notGiven: 'கொடுக்கப்படவில்லை',
    error: 'தயாரிப்பைச் சேர்க்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
    pending: 'உங்கள் விற்பனையாளர் கணக்கு இன்னும் அனுமதிக்காகக் காத்திருக்கிறது. படிகளைப் பார்க்கலாம், ஆனால் அனுமதி கிடைத்த பின்னரே தயாரிப்புகளைச் சேர்க்க முடியும்.',
    rejected: 'உங்கள் விற்பனையாளர் கணக்கு அனுமதிக்கப்படவில்லை, எனவே புதிய தயாரிப்புகளைச் சேர்க்க முடியாது.',
    steps: {
      name: {
        short: 'பெயர்',
        q: 'உங்கள் தயாரிப்பின் பெயர் என்ன?',
        hint: 'வாடிக்கையாளர்களுக்குப் புரியும் சிறிய, எளிய பெயரை எழுதுங்கள்.',
        placeholder: 'உ.ம்: கையால் நெய்த பன் பை',
        required: 'உங்கள் தயாரிப்புக்கு ஒரு பெயரை எழுதுங்கள்.',
      },
      category: { short: 'வகை', q: 'இது எந்த வகைத் தயாரிப்பு?', hint: 'மிகப் பொருத்தமான ஒரு குழுவைத் தட்டவும்.' },
      photos: {
        short: 'படங்கள்',
        q: 'உங்கள் தயாரிப்பின் படங்களைச் சேர்க்கவும்',
        hint: 'தெளிவான, பிரகாசமான படங்கள் விற்பனைக்கு உதவும். 5 படங்கள் வரை சேர்க்கலாம். முதல் படம் கடையில் காட்டப்படும்.',
      },
      price: {
        short: 'விலை',
        q: 'விலை என்ன, உங்களிடம் எத்தனை உள்ளன?',
        hint: 'வாடிக்கையாளர்கள் உங்களிடம் விலையைக் கேட்க வேண்டுமெனில் விலையை வெறுமையாக விடுங்கள்.',
        price: 'ரூபாயில் விலை (LKR)',
        stock: 'உங்களிடம் எத்தனை உள்ளன?',
        stockHint: 'ஆர்டருக்கு ஏற்ப செய்தால் வெறுமையாக விடுங்கள்.',
        priceInvalid: 'விலை 0 அல்லது அதற்கு மேற்பட்ட எண்ணாக இருக்க வேண்டும்.',
        stockInvalid: 'எண்ணிக்கை 0 முதல் 1,000,000 வரையிலான முழு எண்ணாக இருக்க வேண்டும்.',
      },
      description: {
        short: 'விவரம்',
        q: 'வாடிக்கையாளர்களுக்கு இதைப் பற்றிச் சொல்லுங்கள்',
        hint: 'இது எதனால் செய்யப்பட்டது? அளவு என்ன? விநியோகத்திற்கு எவ்வளவு நாட்கள் ஆகும்?',
        placeholder: 'உ.ம்: குருநாகலில் இயற்கை பன்னால் கையால் நெய்யப்பட்டது. 30 செ.மீ அகலம். 3 நாட்களில் விநியோகம்.',
      },
      extras: {
        short: 'கூடுதல்',
        q: 'கூடுதல் தேர்வுகள்',
        hint: 'இவை கட்டாயமில்லை. தள்ளுபடி அல்லது வாடிக்கையாளர்கள் உங்களுடன் பேச Facebook Messenger இணைப்பைச் சேர்க்கலாம்.',
        discount: 'தள்ளுபடி (%)',
        discountHint: '1 முதல் 90 வரையிலான முழு எண்.',
        endsAt: 'தள்ளுபடி முடியும் நாள்',
        messenger: 'Messenger இணைப்பு',
        messengerHint: 'உ.ம்: m.me/yourshop',
        messengerInvalid: 'Facebook Messenger இணைப்பை உள்ளிடவும், உ.ம்: m.me/yourshop',
        discountInvalid: 'தள்ளுபடி 1 முதல் 90 வரையிலான முழு எண்ணாக இருக்க வேண்டும்.',
      },
      review: { short: 'சரிபார்', q: 'உங்கள் தயாரிப்பைச் சரிபார்க்கவும்', hint: 'எல்லாம் சரியாக இருந்தால் "என் தயாரிப்பைச் சேர்" ஐ அழுத்தவும்.' },
    },
    summary: { photos: '{count} படம்(கள்)', priceOnRequest: 'வாடிக்கையாளர்கள் விலையைக் கேட்பார்கள்', stockNotTracked: 'கணக்கிடப்படவில்லை' },
  },
};

const STEPS = ['name', 'category', 'photos', 'price', 'description', 'extras', 'review'];
const OPTIONAL = new Set(['photos', 'description', 'extras']);

const CATEGORY_LOOK = {
  Handicrafts: { icon: Palette, tile: 'from-rose-500 to-pink-600' },
  Textiles: { icon: Layers, tile: 'from-indigo-500 to-violet-600' },
  'Agri-Products': { icon: Wheat, tile: 'from-emerald-500 to-green-700' },
  'Food & Spices': { icon: CookingPot, tile: 'from-amber-500 to-orange-600' },
  'Beauty & Personal Care': { icon: Flower2, tile: 'from-purple-500 to-fuchsia-600' },
};

const bigInput = (hasError) => `${inputClass(hasError)} !py-4 !text-lg`;

// "Add product" as a guided, one-question-per-screen wizard with a progress bar.
// Built for sellers who are new to phones: big buttons, one thing at a time, Listen on every step,
// and nothing is lost by tapping outside by mistake.
export default function AddProductWizard({ onClose, onAdded, sellerStatus }) {
  const { t, lang } = useLanguage();
  const w = TEXT[lang] || TEXT.en;
  const isApproved = sellerStatus === 'APPROVED';
  const isRejected = sellerStatus === 'REJECTED';

  const [step, setStep] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [form, setForm] = useState({
    title: '',
    category: CATEGORIES[0],
    price: '',
    stock: '',
    description: '',
    discountPercent: '',
    discountEndsAt: '',
    messengerUrl: '',
  });
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const bodyRef = useRef(null);
  const arrivedAt = useRef(0);

  const key = STEPS[step];
  const copy = w.steps[key];
  const isLast = step === STEPS.length - 1;
  const dirty = Boolean(form.title || form.price || form.stock || form.description || form.messengerUrl || form.discountPercent || photos.length);
  const progress = Math.round(((step + 1) / STEPS.length) * 100);

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (confirmClose) setConfirmClose(false);
      else requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Each new step: put the cursor in its first box (or on the question) and scroll to the top
  useEffect(() => {
    const body = bodyRef.current;
    arrivedAt.current = Date.now();
    if (!body) return;
    body.scrollTop = 0;
    const first = body.querySelector('[data-autofocus]') || body.querySelector('h3');
    first?.focus({ preventScroll: true });
  }, [step]);

  const set = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const update = (e) => set(e.target.name, e.target.value);

  // Checks one step; returns true when it is OK to go on
  const validate = (stepKey) => {
    const next = {};
    if (stepKey === 'name' && !form.title.trim()) next.title = w.steps.name.required;
    if (stepKey === 'price') {
      if (form.price !== '' && (Number.isNaN(Number(form.price)) || Number(form.price) < 0)) next.price = w.steps.price.priceInvalid;
      if (form.stock !== '' && (!Number.isInteger(Number(form.stock)) || Number(form.stock) < 0 || Number(form.stock) > 1000000)) {
        next.stock = w.steps.price.stockInvalid;
      }
    }
    if (stepKey === 'extras') {
      const d = Number(form.discountPercent);
      if (form.discountPercent !== '' && (!Number.isInteger(d) || d < 1 || d > 90)) next.discountPercent = w.steps.extras.discountInvalid;
      if (cleanMessengerUrl(form.messengerUrl) === null) next.messengerUrl = w.steps.extras.messengerInvalid;
    }
    setErrors((current) => ({ ...current, ...next }));
    return Object.keys(next).length === 0;
  };

  const goTo = (index) => {
    setSubmitError('');
    setStep(index);
    setFurthest((f) => Math.max(f, index));
  };

  const goNext = () => {
    if (!validate(key)) return;
    goTo(Math.min(step + 1, STEPS.length - 1));
  };

  const goBack = () => step > 0 && goTo(step - 1);

  const submit = async () => {
    // Check every step again; jump to the first one with a problem
    for (let i = 0; i < STEPS.length - 1; i += 1) {
      if (!validate(STEPS[i])) {
        goTo(i);
        return;
      }
    }
    if (!isApproved) {
      setSubmitError(isRejected ? w.rejected : w.pending);
      return;
    }
    setSubmitError('');
    setSaving(true);
    try {
      await API.post('/products', {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        price: form.price === '' ? null : Number(form.price),
        stock: form.stock === '' ? null : Number(form.stock),
        discountPercent: form.discountPercent === '' ? null : Number(form.discountPercent),
        discountEndsAt: form.discountEndsAt || null,
        images: photos,
        messengerUrl: form.messengerUrl.trim(),
      });
      onAdded();
    } catch (err) {
      const code = err.response?.data?.code;
      setSubmitError(
        code === 'TOO_MANY_IMAGES' || code === 'INVALID_IMAGE'
          ? t.productPhotos.errors[code]
          : t.discount?.errors?.[code] || (err.response?.status === 413 ? t.productPhotos.errors.big : w.error)
      );
      setSaving(false);
    }
  };

  // Enter in a one-line box moves on to the next step (Enter in the description box is a new line)
  const onFormSubmit = (e) => {
    e.preventDefault();
    // A quick double tap on "Next" must not also press "Add my product", which appears in the same place
    if (isLast) {
      if (Date.now() - arrivedAt.current > 700) submit();
    }
    else goNext();
  };

  const listenText = () => {
    const parts = [fill(w.stepOf, { step: step + 1, total: STEPS.length }), copy.q, copy.hint];
    if (key === 'category') parts.push(CATEGORIES.map((c) => t.categories[c] || c).join(', '));
    if (key === 'review') parts.push(...summaryRows().map((row) => `${row.label}: ${row.value}`));
    return joinForSpeech(parts);
  };

  function summaryRows() {
    const s = w.steps;
    const price = formatPrice(form.price);
    return [
      { step: 0, label: s.name.short, value: form.title.trim() || w.notGiven },
      { step: 1, label: s.category.short, value: t.categories[form.category] || form.category },
      { step: 2, label: s.photos.short, value: photos.length ? fill(w.summary.photos, { count: photos.length }) : w.notGiven },
      { step: 3, label: s.price.price, value: price || w.summary.priceOnRequest },
      { step: 3, label: s.price.stock, value: form.stock === '' ? w.summary.stockNotTracked : form.stock },
      { step: 4, label: s.description.short, value: form.description.trim() || w.notGiven },
      {
        step: 5,
        label: s.extras.short,
        value:
          [form.discountPercent && `${form.discountPercent}%`, form.messengerUrl.trim()].filter(Boolean).join(' · ') || w.notGiven,
      },
    ];
  }

  const errorText = (name) =>
    errors[name] ? (
      <p id={`wiz-${name}-error`} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-red-600 dark:text-red-400">
        <CircleAlert className="h-4 w-4 shrink-0" />
        {errors[name]}
      </p>
    ) : null;

  const label = (htmlFor, text, hint) => (
    <label htmlFor={htmlFor} className="mb-2 block">
      <span className="block text-base font-bold text-ink dark:text-white">{text}</span>
      {hint && <span className="mt-0.5 block text-sm text-ink/60 dark:text-slate-400">{hint}</span>}
    </label>
  );

  return (
    <Portal>
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wizard-title"
          className="wizard-panel relative flex max-h-[96dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-ink/10 bg-white shadow-2xl sm:rounded-[28px] dark:border-white/10 dark:bg-slate-900 dark:text-white"
        >
          {/* Header: title, close and progress */}
          <div className="shrink-0 border-b border-ink/10 px-4 pb-4 pt-4 sm:px-6 sm:pt-5 dark:border-white/10">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-magenta/10 text-magenta dark:bg-magenta/20 dark:text-pink-200">
                  <Plus className="h-5 w-5" />
                </span>
                <h2 id="wizard-title" className="truncate text-lg font-extrabold sm:text-xl">
                  {w.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label={w.close}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between text-sm font-bold">
              <span className="text-magenta dark:text-pink-200">{fill(w.stepOf, { step: step + 1, total: STEPS.length })}</span>
              <span className="text-ink/60 dark:text-slate-400">{copy.short}</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={STEPS.length}
              aria-valuenow={step + 1}
              aria-valuetext={fill(w.stepOf, { step: step + 1, total: STEPS.length })}
              className="mt-2 h-3 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10"
            >
              <div
                className="wizard-progress h-full rounded-full bg-linear-to-r from-magenta to-saffron"
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Step dots: tap a step you have already seen to go back to it */}
            <ol className="mt-3 flex justify-between gap-1" aria-label={w.title}>
              {STEPS.map((name, index) => {
                const done = index < step;
                const current = index === step;
                const reachable = index <= furthest && !saving;
                return (
                  <li key={name} className="flex flex-1 justify-center">
                    <button
                      type="button"
                      disabled={!reachable}
                      onClick={() => reachable && goTo(index)}
                      aria-current={current ? 'step' : undefined}
                      aria-label={`${index + 1}. ${w.steps[name].short}`}
                      title={w.steps[name].short}
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold transition-all ${
                        current
                          ? 'scale-110 bg-magenta text-white shadow-md shadow-magenta/30'
                          : done
                          ? 'bg-emerald-600 text-white'
                          : reachable
                          ? 'bg-ink/10 text-ink dark:bg-white/15 dark:text-white'
                          : 'bg-ink/5 text-ink/40 dark:bg-white/5 dark:text-slate-500'
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" strokeWidth={3} /> : index + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <form onSubmit={onFormSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            {/* The question for this step */}
            <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              {(isRejected || !isApproved) && step === 0 && (
                <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm font-semibold text-amber-900 dark:border-amber-800/40 dark:bg-amber-950/40 dark:text-amber-200">
                  {isRejected ? <CircleX className="mt-0.5 h-5 w-5 shrink-0 text-red-600" /> : <Hourglass className="mt-0.5 h-5 w-5 shrink-0" />}
                  <span>{isRejected ? w.rejected : w.pending}</span>
                </div>
              )}

              <div key={key} className="wizard-step">
                <h3 tabIndex={-1} className="text-2xl font-extrabold leading-snug text-ink focus:outline-none sm:text-[1.7rem] dark:text-white">
                  {copy.q}
                </h3>
                <p className="mt-1.5 text-base leading-relaxed text-ink/70 dark:text-slate-300">{copy.hint}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ListenButton size="sm" text={listenText} label={copy.q} />
                  {OPTIONAL.has(key) && (
                    <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-800/50">
                      {w.optional}
                    </span>
                  )}
                </div>

                <div className="mt-5">
                  {key === 'name' && (
                    <>
                      <input
                        id="wiz-title"
                        name="title"
                        data-autofocus
                        value={form.title}
                        onChange={update}
                        placeholder={w.steps.name.placeholder}
                        maxLength={120}
                        autoComplete="off"
                        aria-label={copy.q}
                        aria-invalid={Boolean(errors.title)}
                        aria-describedby={errors.title ? 'wiz-title-error' : undefined}
                        className={bigInput(Boolean(errors.title))}
                      />
                      {errorText('title')}
                    </>
                  )}

                  {key === 'category' && (
                    <div role="radiogroup" aria-label={copy.q} className="grid gap-3 sm:grid-cols-2">
                      {CATEGORIES.map((c, index) => {
                        const look = CATEGORY_LOOK[c] || { icon: Tag, tile: 'from-slate-500 to-slate-700' };
                        const Icon = look.icon;
                        const selected = form.category === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-autofocus={selected ? true : undefined}
                            onClick={() => set('category', c)}
                            onDoubleClick={goNext}
                            className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 p-3 text-left text-base font-bold transition-all ${
                              selected
                                ? 'border-magenta bg-magenta/5 text-ink shadow-md shadow-magenta/10 dark:bg-magenta/15 dark:text-white'
                                : 'border-ink/10 bg-white text-ink hover:border-magenta/40 dark:border-white/10 dark:bg-slate-800/60 dark:text-white'
                            } ${index === CATEGORIES.length - 1 && CATEGORIES.length % 2 ? 'sm:col-span-2' : ''}`}
                          >
                            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-white shadow ${look.tile}`}>
                              <Icon className="h-6 w-6" />
                            </span>
                            <span className="min-w-0 flex-1">{t.categories[c] || c}</span>
                            <span
                              aria-hidden="true"
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                                selected ? 'border-magenta bg-magenta text-white' : 'border-ink/20 dark:border-white/25'
                              }`}
                            >
                              {selected && <Check className="h-4 w-4" strokeWidth={3} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {key === 'photos' && <ProductPhotosField value={photos} onChange={setPhotos} />}

                  {key === 'price' && (
                    <div className="space-y-5">
                      <div>
                        {label('wiz-price', w.steps.price.price)}
                        <div className="relative">
                          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-ink/50 dark:text-slate-400">
                            LKR
                          </span>
                          <input
                            id="wiz-price"
                            name="price"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            data-autofocus
                            value={form.price}
                            onChange={update}
                            placeholder="0.00"
                            aria-invalid={Boolean(errors.price)}
                            className={`${bigInput(Boolean(errors.price))} !pl-16`}
                          />
                        </div>
                        {errorText('price')}
                      </div>
                      <div>
                        {label('wiz-stock', w.steps.price.stock, w.steps.price.stockHint)}
                        <input
                          id="wiz-stock"
                          name="stock"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="1000000"
                          step="1"
                          value={form.stock}
                          onChange={update}
                          placeholder="—"
                          aria-invalid={Boolean(errors.stock)}
                          className={bigInput(Boolean(errors.stock))}
                        />
                        {errorText('stock')}
                      </div>
                    </div>
                  )}

                  {key === 'description' && (
                    <textarea
                      id="wiz-description"
                      name="description"
                      data-autofocus
                      value={form.description}
                      onChange={update}
                      rows={5}
                      aria-label={copy.q}
                      placeholder={w.steps.description.placeholder}
                      className={`${inputClass(false)} !text-lg leading-relaxed`}
                    />
                  )}

                  {key === 'extras' && (
                    <div className="space-y-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          {label('wiz-discount', w.steps.extras.discount, w.steps.extras.discountHint)}
                          <input
                            id="wiz-discount"
                            name="discountPercent"
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max="90"
                            data-autofocus
                            value={form.discountPercent}
                            onChange={update}
                            placeholder="15"
                            aria-invalid={Boolean(errors.discountPercent)}
                            className={bigInput(Boolean(errors.discountPercent))}
                          />
                          {errorText('discountPercent')}
                        </div>
                        <div>
                          {label('wiz-ends', w.steps.extras.endsAt)}
                          <input
                            id="wiz-ends"
                            name="discountEndsAt"
                            type="date"
                            value={form.discountEndsAt}
                            onChange={update}
                            className={bigInput(false)}
                          />
                        </div>
                      </div>
                      <div>
                        {label('wiz-messenger', w.steps.extras.messenger, w.steps.extras.messengerHint)}
                        <input
                          id="wiz-messenger"
                          name="messengerUrl"
                          value={form.messengerUrl}
                          onChange={update}
                          placeholder="m.me/yourshop"
                          autoComplete="off"
                          aria-invalid={Boolean(errors.messengerUrl)}
                          className={bigInput(Boolean(errors.messengerUrl))}
                        />
                        {errorText('messengerUrl')}
                      </div>
                    </div>
                  )}

                  {key === 'review' && (
                    <div className="space-y-4">
                      {photos[0] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photos[0]} alt="" className="h-44 w-full rounded-2xl object-cover ring-1 ring-ink/10 dark:ring-white/10" />
                      )}
                      <dl className="divide-y divide-ink/10 overflow-hidden rounded-2xl ring-1 ring-ink/10 dark:divide-white/10 dark:ring-white/10">
                        {summaryRows().map((row) => (
                          <div key={row.label} className="flex items-start gap-3 bg-white/60 px-4 py-3 dark:bg-slate-800/50">
                            <div className="min-w-0 flex-1">
                              <dt className="text-sm font-semibold text-ink/60 dark:text-slate-400">{row.label}</dt>
                              <dd className="mt-0.5 break-words text-base font-bold text-ink dark:text-white">{row.value}</dd>
                            </div>
                            <button
                              type="button"
                              onClick={() => goTo(row.step)}
                              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-magenta ring-1 ring-magenta/25 transition hover:bg-magenta/10 dark:text-pink-200"
                            >
                              <Pencil className="h-4 w-4" />
                              {w.change}
                            </button>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </div>
              </div>

              {submitError && (
                <p role="alert" className="mt-4 rounded-2xl bg-red-50 p-3.5 text-sm font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {submitError}
                </p>
              )}
            </div>

            {/* Big Back / Next buttons, always at the bottom where thumbs reach */}
            <div className="shrink-0 border-t border-ink/10 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 dark:border-white/10">
              {OPTIONAL.has(key) && !isLast && (
                <button
                  type="button"
                  onClick={goNext}
                  className="mb-2 w-full rounded-full py-2 text-sm font-bold text-ink/60 underline-offset-4 hover:text-ink hover:underline dark:text-slate-400 dark:hover:text-white"
                >
                  {w.skip}
                </button>
              )}
              <div className="flex gap-3">
                {step > 0 && (
                  <button
                    type="button"
                    onClick={goBack}
                    disabled={saving}
                    className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full border-2 border-ink/15 px-4 text-base font-bold text-ink transition hover:border-ink/40 disabled:opacity-50 dark:border-white/20 dark:text-white dark:hover:border-white/50"
                  >
                    <ArrowLeft className="h-5 w-5" />
                    {w.back}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || (isLast && !isApproved)}
                  className={`btn-shine flex min-h-14 flex-[2] items-center justify-center gap-2 rounded-full px-5 text-base font-extrabold text-white shadow-lg transition hover:opacity-95 disabled:opacity-50 ${
                    isLast ? 'bg-linear-to-r from-emerald-600 to-teal-600 shadow-emerald-600/25' : 'bg-linear-to-r from-magenta to-saffron shadow-magenta/25'
                  }`}
                >
                  {saving ? (
                    <>
                      <LoaderCircle className="h-5 w-5 animate-spin" />
                      {w.saving}
                    </>
                  ) : isLast ? (
                    <>
                      <Check className="h-5 w-5" strokeWidth={3} />
                      {w.submit}
                    </>
                  ) : (
                    <>
                      {w.next}
                      <ArrowRight className="h-5 w-5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* "Are you sure?" when closing with unsaved work */}
          {confirmClose && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/85 p-6 backdrop-blur-sm dark:bg-slate-900/90">
              <div role="alertdialog" aria-modal="true" aria-labelledby="wizard-close-q" className="w-full max-w-sm text-center">
                <p id="wizard-close-q" className="text-lg font-bold text-ink dark:text-white">
                  {w.closeConfirm}
                </p>
                <div className="mt-5 flex flex-col gap-3">
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setConfirmClose(false)}
                    className="min-h-14 rounded-full bg-linear-to-r from-magenta to-saffron text-base font-extrabold text-white shadow-lg"
                  >
                    {w.keepEditing}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-12 rounded-full border-2 border-ink/15 text-base font-bold text-ink dark:border-white/20 dark:text-white"
                  >
                    {w.closeAnyway}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}
