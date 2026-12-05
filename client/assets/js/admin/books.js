import { availabilityBadgeEl, bookCoverEl } from '../components/bookCard.js';
import { bootstrapShell, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import { catName, errorMessage, formatCount, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import {
  confirmDialog,
  emptyStateEl,
  paginationEl,
  renderInto,
  showToast,
} from '../core/ui.js';
import { openBookFormModal } from './bookModal.js';

let q = '';
let category = '';
let includeDeleted = false;
let page = 1;
let debounceId = null;

bootstrapShell({
  activePath: '/admin/books',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.books');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role === 'user') {
      renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden'))));
      return;
    }

    const catsRes = await api.get('/categories');
    const categories = catsRes?.data || [];

    const listHost = el('div', {});
    const searchInput = el('input', {
      type: 'search',
      value: q,
      placeholder: t('admin.searchBooks'),
      onInput: () => {
        q = searchInput.value;
        page = 1;
        clearTimeout(debounceId);
        debounceId = setTimeout(loadBooks, 260);
      },
    });

    const catSelect = el(
      'select',
      {
        onChange: () => {
          category = catSelect.value;
          page = 1;
          loadBooks();
        },
      },
      el('option', { value: '' }, t('search.allCategories')),
      categories.map((c) =>
        el('option', { value: String(c.id), selected: category === String(c.id) }, catName(c))
      )
    );

    const body = el(
      'div',
      {},
      el(
        'div',
        { className: 'page-head' },
        el('h1', {}, t('admin.books')),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => openBookFormModal({ categories, onSaved: loadBooks }),
          },
          icon('plus', { size: 18 }),
          t('admin.addBook')
        )
      ),
      el(
        'div',
        { className: 'toolbar' },
        el('div', { className: 'search-box' }, icon('search', { size: 18 }), searchInput),
        catSelect,
        el(
          'label',
          { className: 'check-row' },
          el('input', {
            type: 'checkbox',
            checked: includeDeleted,
            onChange: (e) => {
              includeDeleted = e.target.checked;
              page = 1;
              loadBooks();
            },
          }),
          t('admin.showDeleted')
        )
      ),
      listHost
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/books', user, bodyContent: body })
    );

    async function loadBooks() {
      const qp = new URLSearchParams({
        page: String(page),
        limit: '20',
        includeDeleted: includeDeleted ? 'true' : 'false',
      });
      if (q.trim()) qp.set('q', q.trim());
      if (category) qp.set('category', category);

      try {
        const res = await api.get(`/admin/books?${qp}`);
        const items = res?.data || [];
        const meta = res?.meta;

        if (!items.length) {
          renderInto(listHost, emptyStateEl(t('search.noMatchFilters')));
          return;
        }

        renderInto(
          listHost,
          el(
            'div',
            {},
            el(
              'div',
              { className: 'stack' },
              items.map((b) =>
                el(
                  'div',
                  { className: 'list-row' },
                  el('div', { className: 'mini-cover' }, bookCoverEl(b)),
                  el(
                    'div',
                    { className: 'row-main' },
                    el(
                      'h3',
                      {},
                      b.deletedAt ? bdi(b.title) : el('a', { href: `/book?id=${b.id}` }, bdi(b.title))
                    ),
                    el('p', { style: { fontSize: '0.88rem' } }, bdi(b.author)),
                    el(
                      'div',
                      { className: 'row-meta' },
                      el('span', {}, catName(b.category)),
                      b.shelfLocation
                        ? [
                            el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'),
                            el('span', {}, `${t('book.shelf')}: `, bdi(b.shelfLocation)),
                          ]
                        : null,
                      el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'),
                      el('span', {}, formatCount('loans', b.borrowCount))
                    )
                  ),
                  b.deletedAt
                    ? el('span', { className: 'status-badge cancelled' }, t('admin.deletedBadge'))
                    : availabilityBadgeEl(b),
                  el(
                    'div',
                    { className: 'actions-row' },
                    !b.deletedAt
                      ? el(
                          'button',
                          {
                            type: 'button',
                            className: `btn ${b.isFeatured ? 'btn-featured-active' : 'btn-outline'} btn-sm`,
                            'aria-pressed': String(Boolean(b.isFeatured)),
                            onClick: async () => {
                              try {
                                await api.put(`/admin/books/${b.id}`, {
                                  title: b.title,
                                  author: b.author,
                                  categoryId: b.category.id,
                                  isbn: b.isbn,
                                  description: b.description,
                                  publisher: b.publisher,
                                  publishYear: b.publishYear,
                                  pages: b.pages,
                                  language: b.language || 'en',
                                  shelfLocation: b.shelfLocation,
                                  totalCopies: b.totalCopies,
                                  isFeatured: !b.isFeatured,
                                });
                                loadBooks();
                              } catch (err) {
                                showToast(errorMessage(err), { type: 'error' });
                              }
                            },
                          },
                          b.isFeatured
                            ? `★ ${t('book.featured')}`
                            : `☆ ${t('admin.featureAction')}`
                        )
                      : null,
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-outline btn-sm',
                        onClick: () =>
                          openBookFormModal({ existing: b, categories, onSaved: loadBooks }),
                      },
                      icon('edit', { size: 15 }),
                      t('common.edit')
                    ),
                    !b.deletedAt
                      ? el(
                          'button',
                          {
                            type: 'button',
                            className: 'btn btn-danger btn-sm',
                            onClick: () =>
                              confirmDialog({
                                title: t('admin.deleteBook'),
                                message: t('admin.deleteBookConfirm', { title: b.title }),
                                danger: true,
                                onConfirm: async () => {
                                  try {
                                    await api.del(`/admin/books/${b.id}`);
                                    showToast(t('admin.bookDeleted'));
                                    loadBooks();
                                  } catch (err) {
                                    showToast(errorMessage(err), { type: 'error' });
                                  }
                                },
                              }),
                          },
                          icon('trash', { size: 15 }),
                          t('common.delete')
                        )
                      : null
                  )
                )
              )
            ),
            paginationEl(meta, (p) => {
              page = p;
              loadBooks();
            })
          )
        );
      } catch (err) {
        renderInto(listHost, emptyStateEl(errorMessage(err)));
      }
    }

    await loadBooks();
  },
});
