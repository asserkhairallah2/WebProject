import { borrowingRowEl } from '../components/borrowingRow.js';
import { bootstrapShell, renderAdminWorkspace, setAdminPendingCount } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { el } from '../core/dom.js';
import { errorMessage, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { emptyStateEl, paginationEl, renderInto } from '../core/ui.js';

const initStatus = new URLSearchParams(window.location.search).get('status') || 'all';
let statusFilter = initStatus;
let q = '';
let page = 1;
let debounceId = null;

bootstrapShell({
  activePath: '/admin/borrowings',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.borrowings');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role === 'user') {
      renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden'))));
      return;
    }

    const tabsHost = el('div', { className: 'tabs-bar' });
    const listHost = el('div', {});
    const searchInput = el('input', {
      type: 'search',
      value: q,
      placeholder: t('admin.searchRecords'),
      onInput: () => {
        q = searchInput.value;
        page = 1;
        clearTimeout(debounceId);
        debounceId = setTimeout(loadBorrowings, 260);
      },
    });

    const body = el(
      'div',
      {},
      el('div', { className: 'page-head' }, el('h1', {}, t('admin.borrowings'))),
      tabsHost,
      el(
        'div',
        { className: 'toolbar' },
        el('div', { className: 'search-box' }, icon('search', { size: 18 }), searchInput)
      ),
      listHost
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/borrowings', user, bodyContent: body })
    );

    async function loadBorrowings() {
      const qp = new URLSearchParams({
        status: statusFilter,
        page: String(page),
        limit: '20',
      });
      if (q.trim()) qp.set('q', q.trim());

      try {
        const res = await api.get(`/admin/borrowings?${qp}`);
        const items = res?.data || [];
        const meta = res?.meta || {};
        const counts = meta.counts || {};
        if (counts.pending !== undefined) {
          setAdminPendingCount(counts.pending);
        }

        const tabDefs = [
          ['all', t('admin.all'), counts.all ?? 0],
          ['pending', t('status.pending'), counts.pending ?? 0],
          ['approved', t('status.approved'), counts.approved ?? 0],
          ['borrowed', t('status.borrowed'), counts.borrowed ?? 0],
          ['overdue', t('status.overdue'), counts.overdue ?? 0],
          ['return_requested', t('status.return_requested'), counts.return_requested ?? 0],
          ['history', t('borrow.historyTab'), counts.history ?? 0],
        ];

        renderInto(
          tabsHost,
          el(
            'div',
            { style: { display: 'contents' } },
            tabDefs.map(([id, label, count]) =>
              el(
                'button',
                {
                  type: 'button',
                  className: `tab-btn ${statusFilter === id ? 'active' : ''}`,
                  onClick: () => {
                    statusFilter = id;
                    page = 1;
                    loadBorrowings();
                  },
                },
                label,
                el('span', { className: 'tab-count' }, String(count))
              )
            )
          )
        );

        renderInto(
          listHost,
          items.length
            ? el(
                'div',
                {},
                el(
                  'div',
                  { className: 'stack' },
                  items.map((loan) =>
                    borrowingRowEl(loan, { isAdmin: true, onChanged: loadBorrowings })
                  )
                ),
                paginationEl(meta, (p) => {
                  page = p;
                  loadBorrowings();
                })
              )
            : emptyStateEl(t('borrow.emptyGroup'))
        );
      } catch (err) {
        renderInto(listHost, emptyStateEl(errorMessage(err)));
      }
    }

    await loadBorrowings();
  },
});
