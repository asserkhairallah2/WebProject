import { bookCardEl, bookCoverEl } from '../components/bookCard.js';
import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { bdi, el } from '../core/dom.js';
import { catDesc, catName, errorMessage, formatCount, setPageTitle, statNoun, t } from '../core/i18n.js';
import { brandMarkEl, icon } from '../core/icons.js';
import { emptyStateEl, renderInto, skeletonGridEl } from '../core/ui.js';

let featuredOffset = 0;

function sectionHeader(eyebrowText, headingText, actionNode = null) {
  return el(
    'div',
    { className: 'section-head' },
    el(
      'div',
      {},
      el('div', { className: 'eyebrow' }, icon('leaf', { size: 15 }), eyebrowText),
      el('h2', {}, headingText)
    ),
    actionNode
  );
}

bootstrapShell({
  activePath: '/',
  renderPage: async ({ user }) => {
    setPageTitle('nav.home');
    const main = document.getElementById('main');
    renderInto(main, el('div', { className: 'wrap page-shell' }, skeletonGridEl(8)));

    try {
      const res = await api.get('/books/home');
      const { featured = [], latest = [], popular = [], categories = [], stats = {} } =
        res?.data || {};

      if (featuredOffset >= featured.length) featuredOffset = 0;

      const qInput = el('input', {
        type: 'search',
        name: 'q',
        placeholder: t('search.placeholder'),
        'aria-label': t('search.label'),
      });

      const catSelect = el(
        'select',
        { name: 'category', 'aria-label': t('filter.category') },
        el('option', { value: '' }, t('search.allCategories')),
        categories.map((c) => el('option', { value: c.id }, catName(c)))
      );

      // Hero section (NOTE: No "WHERE GREAT READS GROW" kicker per user instruction!)
      const hero = el(
        'section',
        { className: 'hero' },
        el(
          'div',
          { className: 'wrap hero-inner' },
          el(
            'div',
            { className: 'hero-copy' },
            el(
              'h1',
              {},
              t('home.heroTitle1'),
              el('br'),
              el('em', {}, t('home.heroTitle2'))
            ),
            el('p', {}, t('home.heroSubtitle')),
            el(
              'form',
              {
                className: 'hero-search',
                onSubmit: (e) => {
                  e.preventDefault();
                  const p = new URLSearchParams();
                  if (qInput.value.trim()) p.set('q', qInput.value.trim());
                  if (catSelect.value) p.set('category', catSelect.value);
                  window.location.href = `/books${p.size ? `?${p}` : ''}`;
                },
              },
              el('div', { className: 'search-box' }, icon('search', { size: 19 }), qInput),
              catSelect,
              el(
                'button',
                { type: 'submit', className: 'btn btn-primary' },
                t('search.label')
              )
            ),
            el(
              'div',
              { className: 'hero-stats' },
              el(
                'span',
                { className: 'stat-pill' },
                icon('book', { size: 16 }),
                el('strong', {}, String(stats.booksCount ?? 0)),
                statNoun('books', stats.booksCount ?? 0)
              ),
              el(
                'span',
                { className: 'stat-pill' },
                icon('users', { size: 16 }),
                el('strong', {}, String(stats.membersCount ?? 0)),
                statNoun('members', stats.membersCount ?? 0)
              ),
              el(
                'span',
                { className: 'stat-pill' },
                icon('grid', { size: 16 }),
                el('strong', {}, String(stats.categoriesCount ?? 0)),
                statNoun('categories', stats.categoriesCount ?? 0)
              )
            )
          ),
          el(
            'div',
            { className: 'hero-visual' },
            el('div', { className: 'hero-blob', 'aria-hidden': 'true' }),
            el(
              'div',
              { className: 'hero-logo-stage' },
              el('img', {
                src: '/assets/img/logo.png',
                alt: t('brand.name'),
                className: 'logo-light-img',
              }),
              el('img', {
                src: '/assets/img/logo-dark.png',
                alt: t('brand.name'),
                className: 'logo-dark-img',
              })
            )
          )
        )
      );

      // Featured carousel section
      const featuredGridHost = el('div', {});
      const prevBtn = el(
        'button',
        {
          type: 'button',
          className: 'icon-btn btn-outline',
          'aria-label': t('common.prev'),
          onClick: () => {
            featuredOffset = Math.max(0, featuredOffset - 1);
            renderFeaturedSlice();
          },
        },
        icon('left', { size: 18 })
      );
      const nextBtn = el(
        'button',
        {
          type: 'button',
          className: 'icon-btn btn-outline',
          'aria-label': t('common.next'),
          onClick: () => {
            if (featuredOffset + 4 < featured.length) {
              featuredOffset += 1;
              renderFeaturedSlice();
            }
          },
        },
        icon('right', { size: 18 })
      );

      function renderFeaturedSlice() {
        prevBtn.disabled = featuredOffset <= 0;
        nextBtn.disabled = featuredOffset + 4 >= featured.length;
        renderInto(
          featuredGridHost,
          el(
            'div',
            { className: 'book-grid' },
            featured.slice(featuredOffset, featuredOffset + 4).map((b) => bookCardEl(b, { user }))
          )
        );
      }
      renderFeaturedSlice();

      const viewAllLink = () =>
        el(
          'a',
          { href: '/books', className: 'btn btn-outline' },
          t('common.viewAll'),
          icon('arrow', { size: 19 })
        );

      const featuredSec = el(
        'section',
        { className: 'wrap block-section' },
        sectionHeader(
          t('home.eyebrowFeatured'),
          t('home.featured'),
          el('div', { className: 'actions-row' }, prevBtn, nextBtn, viewAllLink())
        ),
        featuredGridHost
      );

      // Categories band
      const categoriesSec = el(
        'section',
        { className: 'subtle-band' },
        el(
          'div',
          { className: 'wrap block-section' },
          sectionHeader(t('home.eyebrowCategories'), t('home.browseCategories')),
          el(
            'div',
            { className: 'category-grid' },
            categories.map((c) =>
              el(
                'a',
                { href: `/books?category=${c.id}`, className: 'category-tile' },
                el('span', { className: 'tile-icon' }, icon(c.icon || 'book', { size: 20 })),
                el(
                  'div',
                  { className: 'tile-body' },
                  el('strong', {}, catName(c)),
                  el('small', {}, formatCount('books', c.booksCount)),
                  catDesc(c)
                    ? el(
                        'small',
                        { style: { display: '-webkit-box', WebkitLineClamp: '1', WebkitBoxOrient: 'vertical', overflow: 'hidden' } },
                        catDesc(c)
                      )
                    : null
                ),
                el('span', { className: 'tile-arrow' }, icon('arrow', { size: 18 }))
              )
            )
          )
        )
      );

      // Latest arrivals
      const latestSec = el(
        'section',
        { className: 'wrap block-section' },
        sectionHeader(t('home.eyebrowNew'), t('home.newArrivals'), viewAllLink()),
        el(
          'div',
          { className: 'book-grid' },
          latest.slice(0, 8).map((b) => bookCardEl(b, { user }))
        )
      );

      // Most borrowed 2-column ranked grid with mini cover thumbnails
      const popularSec = el(
        'section',
        { className: 'subtle-band' },
        el(
          'div',
          { className: 'wrap block-section' },
          sectionHeader(t('home.eyebrowPopular'), t('home.mostBorrowed')),
          el(
            'div',
            { className: 'popular-grid' },
            popular.slice(0, 6).map((b, idx) =>
              el(
                'div',
                { className: 'list-row' },
                el('span', { className: 'rank-num' }, `0${idx + 1}`),
                el('div', { className: 'mini-cover' }, bookCoverEl(b)),
                el(
                  'div',
                  { className: 'row-main' },
                  el('h3', {}, el('a', { href: `/book?id=${b.id}` }, bdi(b.title))),
                  el('p', { style: { fontSize: '0.88rem' } }, bdi(b.author))
                ),
                el(
                  'span',
                  { className: 'cat-chip' },
                  formatCount('loans', b.borrowCount)
                )
              )
            )
          )
        )
      );

      // How borrowing works
      const howSteps = [
        ['search', t('home.step1')],
        ['clock', t('home.step2')],
        ['book', t('home.step3')],
        ['check', t('home.step4')],
      ];
      const howSec = el(
        'section',
        { className: 'wrap block-section' },
        sectionHeader(t('home.eyebrowHow'), t('home.howItWorks')),
        el(
          'div',
          { className: 'category-grid' },
          howSteps.map(([ic, label], idx) =>
            el(
              'div',
              { className: 'category-tile', style: { cursor: 'default' } },
              el('span', { className: 'tile-icon' }, icon(ic, { size: 20 })),
              el('div', { className: 'tile-body' }, el('strong', {}, `${idx + 1}. ${label}`))
            )
          )
        ),
        el('p', { style: { marginTop: '16px', fontWeight: '600' } }, t('home.alwaysFree'))
      );

      // CTA band (logged-out visitors only)
      const ctaSec = !user
        ? el(
            'section',
            { className: 'cta-band' },
            el(
              'div',
              { className: 'wrap cta-inner' },
              el(
                'div',
                {},
                el('h2', {}, t('home.ctaTitle')),
                el('p', {}, t('home.ctaSub')),
                el('a', { href: '/register', className: 'btn btn-lg btn-cta' }, t('home.ctaBtn'))
              ),
              brandMarkEl({ forceDark: true, className: 'brand-mark cta-mark' })
            )
          )
        : null;

      renderInto(main, el('div', {}, hero, featuredSec, categoriesSec, latestSec, popularSec, howSec, ctaSec));
    } catch (err) {
      renderInto(
        main,
        el(
          'div',
          { className: 'wrap page-shell' },
          emptyStateEl(
            errorMessage(err),
            el(
              'button',
              { type: 'button', className: 'btn btn-primary', onClick: () => window.location.reload() },
              t('common.tryAgain')
            )
          )
        )
      );
    }
  },
});
