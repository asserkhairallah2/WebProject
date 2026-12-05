import { borrowingRowEl } from '../components/borrowingRow.js';
import { bootstrapShell, getInitials, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import {
  errorMessage,
  formatActiveLoansStat,
  formatDate,
  formatTotalLoansStat,
  setPageTitle,
  t,
} from '../core/i18n.js';
import { icon } from '../core/icons.js';
import {
  closeModal,
  confirmDialog,
  emptyStateEl,
  openModal,
  paginationEl,
  renderInto,
  showToast,
} from '../core/ui.js';

let q = '';
let statusFilter = '';
let page = 1;
let debounceId = null;

bootstrapShell({
  activePath: '/admin/users',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.users');
    const main = document.getElementById('main');
    if (!user) return redirectToLogin();
    if (user.role === 'user') {
      renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(t('common.forbidden'))));
      return;
    }

    const listHost = el('div', {});
    const searchInput = el('input', {
      type: 'search',
      value: q,
      placeholder: t('admin.searchMembers'),
      onInput: () => {
        q = searchInput.value;
        page = 1;
        clearTimeout(debounceId);
        debounceId = setTimeout(loadMembers, 260);
      },
    });

    const statusSelect = el(
      'select',
      {
        onChange: () => {
          statusFilter = statusSelect.value;
          page = 1;
          loadMembers();
        },
      },
      el('option', { value: '' }, t('admin.allStatuses')),
      el('option', { value: 'active' }, t('admin.active')),
      el('option', { value: 'disabled' }, t('admin.disabled'))
    );

    const body = el(
      'div',
      {},
      el('div', { className: 'page-head' }, el('h1', {}, t('admin.users'))),
      el(
        'div',
        { className: 'toolbar' },
        el('div', { className: 'search-box' }, icon('search', { size: 18 }), searchInput),
        statusSelect
      ),
      listHost
    );

    renderInto(
      main,
      renderAdminWorkspace({ activePath: '/admin/users', user, bodyContent: body })
    );

    async function loadMembers() {
      const qp = new URLSearchParams({ page: String(page), limit: '20' });
      if (q.trim()) qp.set('q', q.trim());
      if (statusFilter) qp.set('status', statusFilter);

      try {
        const res = await api.get(`/admin/users?${qp}`);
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
              items.map((m) =>
                el(
                  'div',
                  { className: `list-row ${m.hasOverdue ? 'overdue-highlight' : ''}` },
                  el('div', { className: 'row-avatar', 'aria-hidden': 'true' }, getInitials(m.fullName)),
                  el(
                    'div',
                    { className: 'row-main' },
                    el('h3', {}, bdi(m.fullName)),
                    el('p', { style: { fontSize: '0.88rem' } }, bdi(m.email)),
                    el(
                      'div',
                      { className: 'row-meta' },
                      el('span', {}, t('profile.memberSince', { date: formatDate(m.createdAt) })),
                      el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'),
                      el('span', {}, formatActiveLoansStat(m.activeBorrowings)),
                      el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'),
                      el('span', {}, formatTotalLoansStat(m.totalBorrowed))
                    )
                  ),
                  el(
                    'div',
                    { className: 'actions-row' },
                    m.hasOverdue
                      ? el(
                          'span',
                          { className: 'status-badge overdue' },
                          el('span', { className: 'status-dot' }),
                          t('admin.overdueBadge', { n: m.overdueCount || 1 })
                        )
                      : null,
                    el(
                      'span',
                      { className: `status-badge ${m.isActive ? 'returned' : 'cancelled'}` },
                      el('span', { className: 'status-dot' }),
                      m.isActive ? t('admin.active') : t('admin.disabled')
                    )
                  ),
                  el(
                    'div',
                    { className: 'actions-row' },
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-outline btn-sm',
                        onClick: () => openHistoryModal(m),
                      },
                      t('admin.viewHistory')
                    ),
                    el(
                      'button',
                      {
                        type: 'button',
                        className: `btn ${m.isActive ? 'btn-danger' : 'btn-outline'} btn-sm`,
                        onClick: () => {
                          const toggleFn = async () => {
                            try {
                              await api.patch(`/admin/users/${m.id}/status`, {
                                isActive: !m.isActive,
                              });
                              showToast(t('admin.accountUpdated'));
                              loadMembers();
                            } catch (err) {
                              showToast(errorMessage(err), { type: 'error' });
                            }
                          };
                          if (m.isActive) {
                            confirmDialog({
                              title: t('admin.disable'),
                              message: t('admin.disableConfirm'),
                              danger: true,
                              onConfirm: toggleFn,
                            });
                          } else {
                            toggleFn();
                          }
                        },
                      },
                      m.isActive ? t('admin.disable') : t('admin.enable')
                    )
                  )
                )
              )
            ),
            paginationEl(meta, (p) => {
              page = p;
              loadMembers();
            })
          )
        );
      } catch (err) {
        renderInto(listHost, emptyStateEl(errorMessage(err)));
      }
    }

    await loadMembers();
  },
});

async function openHistoryModal(member) {
  try {
    const res = await api.get(`/admin/users/${member.id}/borrowings?limit=50`);
    const items = res?.data || [];
    openModal({
      title: `${member.fullName} — ${t('borrow.historyTab')}`,
      maxWidth: 660,
      content: items.length
        ? el(
            'div',
            { className: 'stack' },
            items.map((loan) => borrowingRowEl(loan, { isAdmin: false, allowActions: false }))
          )
        : emptyStateEl(t('borrow.emptyGroup')),
      footer: el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.close')
      ),
    });
  } catch (err) {
    showToast(errorMessage(err), { type: 'error' });
  }
}
