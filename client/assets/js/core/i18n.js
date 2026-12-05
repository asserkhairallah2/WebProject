const STORAGE_KEY = 'nook-language';
const cache = {};
let currentLang = localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en';
let currentPageKey = '';
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function isRtl() {
  return currentLang === 'ar';
}

export async function loadI18n(lang = currentLang) {
  currentLang = lang === 'ar' ? 'ar' : 'en';
  if (!cache[currentLang]) {
    const res = await fetch(`/assets/i18n/${currentLang}.json`);
    cache[currentLang] = await res.json();
  }
  document.documentElement.lang = currentLang;
  document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
  localStorage.setItem(STORAGE_KEY, currentLang);
  if (currentPageKey) {
    updateDocumentTitle();
  }
  return cache[currentLang];
}

export async function toggleLang() {
  const next = currentLang === 'ar' ? 'en' : 'ar';
  await loadI18n(next);
  for (const fn of listeners) {
    await fn(next);
  }
  return next;
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, params = {}) {
  const dict = cache[currentLang] || {};
  const parts = String(key).split('.');
  let val = dict;
  for (const p of parts) {
    val = val?.[p];
  }
  let text = typeof val === 'string' ? val : key;
  for (const [k, v] of Object.entries(params)) {
    text = text.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return text;
}

export function setPageTitle(titleOrKey, isLiteral = false) {
  currentPageKey = isLiteral ? `literal:${titleOrKey}` : titleOrKey;
  updateDocumentTitle();
}

function updateDocumentTitle() {
  const brand = t('brand.name');
  if (!currentPageKey) {
    document.title = brand;
    return;
  }
  const sub = currentPageKey.startsWith('literal:')
    ? currentPageKey.slice(8)
    : t(currentPageKey);
  document.title = sub && sub !== brand ? `${sub} · ${brand}` : brand;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(currentLang === 'ar' ? 'ar-u-nu-latn' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function catName(cat) {
  if (!cat) return '—';
  return currentLang === 'ar' ? cat.nameAr || cat.name : cat.name;
}

export function catDesc(cat) {
  if (!cat) return '';
  return currentLang === 'ar'
    ? cat.descriptionAr || cat.description || ''
    : cat.description || '';
}

const AR_PLURAL_RULES = new Intl.PluralRules('ar');

const AR_NOUNS = {
  books: { zero: 'كتاب', one: 'كتاب', two: 'كتابان', few: 'كتب', many: 'كتابًا', other: 'كتاب' },
  members: { zero: 'عضو', one: 'عضو', two: 'عضوان', few: 'أعضاء', many: 'عضوًا', other: 'عضو' },
  categories: {
    zero: 'تصنيف',
    one: 'تصنيف',
    two: 'تصنيفان',
    few: 'تصنيفات',
    many: 'تصنيفًا',
    other: 'تصنيف',
  },
  loans: {
    zero: 'استعارة',
    one: 'استعارة',
    two: 'استعارتان',
    few: 'استعارات',
    many: 'استعارة',
    other: 'استعارة',
  },
  days: { zero: 'يوم', one: 'يوم', two: 'يومان', few: 'أيام', many: 'يومًا', other: 'يوم' },
};

const EN_NOUNS = {
  books: ['book', 'books'],
  members: ['member', 'members'],
  categories: ['category', 'categories'],
  loans: ['loan', 'loans'],
  days: ['day', 'days'],
  admins: ['staff account', 'staff accounts'],
};

export function statNoun(kind, count) {
  const n = Number(count) || 0;
  if (currentLang === 'ar') {
    const cat = AR_PLURAL_RULES.select(n);
    return AR_NOUNS[kind]?.[cat] || AR_NOUNS[kind]?.other || kind;
  }
  const [sing, plur] = EN_NOUNS[kind] || [kind, kind];
  return n === 1 ? sing : plur;
}

export function formatCount(kind, count) {
  const n = Number(count) || 0;
  if (currentLang === 'ar') {
    if (kind === 'admins') {
      if (n === 1) return 'حساب إداري واحد';
      if (n === 2) return 'حسابان إداريان';
      const cat = AR_PLURAL_RULES.select(n);
      return cat === 'few' ? `${n} حسابات إدارية` : `${n} حسابًا إداريًا`;
    }
    if (n === 1) return `${AR_NOUNS[kind]?.one || kind} واحد`;
    if (n === 2) return AR_NOUNS[kind]?.two || `${n} ${kind}`;
    return `${n} ${statNoun(kind, n)}`;
  }
  return `${n} ${statNoun(kind, n)}`;
}

export function formatDaysCountdown(days, isLate = false) {
  const n = Math.max(1, Number(days) || 1);
  if (currentLang === 'ar') {
    const dStr =
      n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : `${n} ${AR_PLURAL_RULES.select(n) === 'few' ? 'أيام' : 'يومًا'}`;
    return isLate ? `متأخر ${dStr}` : `متبقي ${dStr}`;
  }
  const unit = n === 1 ? 'day' : 'days';
  return isLate ? `${n} ${unit} overdue` : `${n} ${unit} left`;
}

export function formatActiveLoansStat(count) {
  const n = Number(count) || 0;
  if (currentLang === 'ar') {
    if (n === 0) return '0 استعارات نشطة';
    if (n === 1) return 'استعارة نشطة واحدة';
    if (n === 2) return 'استعارتان نشطتان';
    return `${n} ${AR_PLURAL_RULES.select(n) === 'few' ? 'استعارات نشطة' : 'استعارة نشطة'}`;
  }
  return `${n} active ${n === 1 ? 'borrowing' : 'borrowings'}`;
}

export function formatTotalLoansStat(count) {
  const n = Number(count) || 0;
  if (currentLang === 'ar') {
    return `${n} إجمالي الاستعارات`;
  }
  return `${n} total ${n === 1 ? 'borrowing' : 'borrowings'}`;
}

export function formatFavoritesStat(count) {
  const n = Number(count) || 0;
  if (currentLang === 'ar') {
    return `${n} في المفضلة`;
  }
  return `${n} ${n === 1 ? 'favorite' : 'favorites'}`;
}

export function errorMessage(err) {
  if (!err) return t('errors.INTERNAL_ERROR');
  const code = err.code || 'INTERNAL_ERROR';
  const maxDetail = err.details?.find((d) => d.max !== undefined);
  const translated = t(`errors.${code}`, { max: maxDetail?.max ?? 3 });
  if (translated && !translated.startsWith('errors.')) {
    return translated;
  }
  return err.message || t('errors.INTERNAL_ERROR');
}
