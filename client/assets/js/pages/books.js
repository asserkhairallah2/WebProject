import { bookCardEl } from '../components/bookCard.js';
import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { el } from '../core/dom.js';
import { catName, errorMessage, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { emptyStateEl, paginationEl, renderInto, skeletonGridEl } from '../core/ui.js';

let debounceId = null;

function readParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    q: p.get('q') || '',
    category: p.get('category') || '',
    available: p.get('available') === '1' || p.get('available') === 'true',
    sort: p.get('sort') || 'newest',
    page: Math.max(1, Number(p.get('page')) || 1),
  };
}

function writeParams(state) {
  const p = new URLSearchParams();
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.category) p.set('category', String(state.category));
  if (state.available) p.set('available', '1');
  if (state.sort && state.sort !== 'newest') p.set('sort', state.sort);
  if (state.page > 1) p.set('page', String(state.page));
  const nextUrl = `/books${p.size ? `?${p}` : ''}`;
  window.history.replaceState({}, '', nextUrl);
}

bootstrapShell({
  activePath: '/books',
  renderPage: async ({ user }) => {
    setPageTitle('book.allBooks');
    const main = document.getElementById('main');
    const state = readParams();

    let categories = [];
    try {
      const catRes = await api.get('/categories');
      categories = catRes?.data || [];
    } catch {}

    const subtitleEl = el('p', {}, '…');
    const resultsHost = el('div', {}, skeletonGridEl(8));
    const sidebarHost = el('aside', { className: 'panel' });

    const qInput = el('input', {
      type: 'search',
      value: state.q,
      placeholder: t('search.placeholder'),
      'aria-label': t('search.label'),
      onInput: () => {
        state.q = qInput.value;
        state.page = 1;
        clearTimeout(debounceId);
        debounceId = setTimeout(() => loadBooks(), 280);
      },
    });

    const sortSelect = el(
      'select',
      {
        'aria-label': t('sort.label'),
        onChange: () => {
          state.sort = sortSelect.value;
          state.page = 1;
          loadBooks();
        },
      },
      ['newest', 'title', 'author', 'popular', 'year', 'available'].map((k) =>
        el('option', { value: k, selected: state.sort === k }, t(`sort.${k}`))
      )
    );

    const clearBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-outline',
        onClick: () => {
          state.q = '';
          state.category = '';
          state.available = false;
          state.sort = 'newest';
          state.page = 1;
          qInput.value = '';
          sortSelect.value = 'newest';
          renderSidebar();
          loadBooks();
        },
      },
      t('filter.clearAll')
    );

    function renderSidebar() {
      const totalCatalog = categories.reduce((acc, c) => acc + Number(c.booksCount || 0), 0);
      const radioOptions = [
        { id: '', label: t('search.allCategories'), count: totalCatalog },
        ...categories.map((c) => ({ id: String(c.id), label: catName(c), count: c.booksCount })),
      ];

      renderInto(
        sidebarHost,
        el(
          'div',
          {},
          el(
            'div',
            { className: 'filter-group' },
            el('h3', { style: { marginBottom: '10px' } }, t('filter.category')),
            radioOptions.map((opt) =>
              el(
                'label',
                { className: 'filter-option' },
                el('input', {
                  type: 'radio',
                  name: 'categoryFilter',
                  checked: String(state.category) === opt.id,
                  onChange: () => {
                    state.category = opt.id;
                    state.page = 1;
                    loadBooks();
                  },
                }),
                el('span', {}, opt.label),
                el('span', { className: 'filter-count' }, String(opt.count))
              )
            )
          ),
          el(
            'div',
            { className: 'filter-group' },
            el(
              'label',
              { className: 'filter-option' },
              el('input', {
                type: 'checkbox',
                checked: state.available,
                onChange: (e) => {
                  state.available = e.target.checked;
                  state.page = 1;
                  loadBooks();
                },
              }),
              el('span', {}, t('filter.availableOnly'))
            )
          )
        )
      );
    }

    async function loadBooks() {
      writeParams(state);
      const hasAnyFilter =
        state.q.trim() || state.category || state.available || state.sort !== 'newest';
      clearBtn.style.display = hasAnyFilter ? '' : 'none';

      renderInto(resultsHost, skeletonGridEl(8));

      try {
        const qp = new URLSearchParams();
        if (state.q.trim()) qp.set('q', state.q.trim());
        if (state.category) qp.set('category', state.category);
        if (state.available) qp.set('available', 'true');
        qp.set('sort', state.sort);
        qp.set('page', String(state.page));
        qp.set('limit', '12');

        const res = await api.get(`/books?${qp}`);
        const items = res?.data || [];
        const meta = res?.meta || { page: 1, limit: 12, total: 0, totalPages: 1 };

        const from = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
        const to = Math.min(meta.page * meta.limit, meta.total);
        subtitleEl.textContent = t('search.showing', { from, to, total: meta.total });

        if (!items.length) {
          renderInto(
            resultsHost,
            emptyStateEl(
              state.q.trim()
                ? t('search.noMatchQuery', { q: state.q.trim() })
                : t('search.noMatchFilters'),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => clearBtn.click(),
                },
                t('search.clearFilters')
              )
            )
          );
          return;
        }

        renderInto(
          resultsHost,
          el(
            'div',
            {},
            el(
              'div',
              { className: 'book-grid' },
              items.map((b) => bookCardEl(b, { user }))
            ),
            paginationEl(meta, (nextPage) => {
              state.page = nextPage;
              window.scrollTo({ top: 0, behavior: 'smooth' });
              loadBooks();
            })
          )
        );
      } catch (err) {
        renderInto(
          resultsHost,
          emptyStateEl(
            errorMessage(err),
            el(
              'button',
              { type: 'button', className: 'btn btn-primary', onClick: () => loadBooks() },
              t('common.tryAgain')
            )
          )
        );
      }
    }

    renderSidebar();
    renderInto(
      main,
      el(
        'div',
        { className: 'wrap page-shell' },
        el('div', { className: 'page-head' }, el('div', {}, el('h1', {}, t('book.allBooks')), subtitleEl)),
        el(
          'div',
          { className: 'catalog-layout' },
          sidebarHost,
          el(
            'div',
            { style: { minWidth: 0 } },
            el(
              'div',
              { className: 'toolbar' },
              el('div', { className: 'search-box' }, icon('search', { size: 18 }), qInput),
              sortSelect,
              clearBtn
            ),
            resultsHost
          )
        )
      )
    );

    await loadBooks();
  },
});
