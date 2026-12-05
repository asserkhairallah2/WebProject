import { api } from '../core/api.js';
import { bdi, el } from '../core/dom.js';
import { errorMessage, formatCount, formatDate, formatDaysCountdown, t } from '../core/i18n.js';
import { closeModal, confirmDialog, openModal, showToast } from '../core/ui.js';
import { bookCoverEl, statusBadgeEl } from './bookCard.js';

const DAY_MS = 86_400_000;
const ACTIVE_STATUSES = new Set(['pending', 'approved', 'borrowed', 'overdue', 'return_requested']);

export function borrowingRowEl(loan, { isAdmin = false, allowActions = true, onChanged } = {}) {
  const targetDate = loan.dueDate || loan.pickupDeadline;
  let countdownNode = null;
  if (targetDate && ACTIVE_STATUSES.has(loan.status)) {
    const diffMs = new Date(targetDate).getTime() - Date.now();
    const days = Math.max(1, Math.ceil(Math.abs(diffMs) / DAY_MS));
    const isLate = diffMs < 0;
    const isUrgent = !isLate && days <= 3;
    const label = formatDaysCountdown(days, isLate);
    const cls = isLate ? 'overdue' : isUrgent ? 'pending' : 'returned';
    countdownNode = el('span', { className: `status-badge ${cls}` }, label);
  }

  const actions = [];
  if (allowActions) {
    if (isAdmin) {
      if (loan.status === 'pending') {
        actions.push(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              onClick: async () => {
                try {
                  await api.patch(`/admin/borrowings/${loan.id}/approve`);
                  showToast(t('status.approved'));
                  await onChanged?.();
                } catch (err) {
                  showToast(errorMessage(err), { type: 'error' });
                }
              },
            },
            t('admin.approve')
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-outline btn-sm',
              onClick: () => openRejectModal(loan, onChanged),
            },
            t('admin.reject')
          )
        );
      } else if (loan.status === 'approved') {
        actions.push(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              onClick: async () => {
                try {
                  await api.patch(`/admin/borrowings/${loan.id}/pickup`);
                  showToast(t('status.borrowed'));
                  await onChanged?.();
                } catch (err) {
                  showToast(errorMessage(err), { type: 'error' });
                }
              },
            },
            t('admin.markPickedUp')
          )
        );
      } else if (['borrowed', 'overdue', 'return_requested'].includes(loan.status)) {
        actions.push(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              onClick: () =>
                confirmDialog({
                  title: t('admin.confirmReturn'),
                  message: t('admin.confirmReturnMsg'),
                  onConfirm: async () => {
                    try {
                      await api.patch(`/admin/borrowings/${loan.id}/confirm-return`, {});
                      showToast(t('status.returned'));
                      await onChanged?.();
                    } catch (err) {
                      showToast(errorMessage(err), { type: 'error' });
                    }
                  },
                }),
            },
            t('admin.confirmReturn')
          )
        );
      }
    } else {
      if (['pending', 'approved'].includes(loan.status)) {
        actions.push(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-outline btn-sm',
              onClick: () =>
                confirmDialog({
                  title: t('borrow.cancel'),
                  message: t('borrow.cancelConfirm'),
                  danger: true,
                  onConfirm: async () => {
                    try {
                      await api.patch(`/borrowings/${loan.id}/cancel`);
                      showToast(t('status.cancelled'));
                      await onChanged?.();
                    } catch (err) {
                      showToast(errorMessage(err), { type: 'error' });
                    }
                  },
                }),
            },
            t('borrow.cancel')
          )
        );
      } else if (['borrowed', 'overdue'].includes(loan.status)) {
        actions.push(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-outline btn-sm',
              onClick: () =>
                confirmDialog({
                  title: t('borrow.return'),
                  message: t('borrow.returnConfirm'),
                  onConfirm: async () => {
                    try {
                      await api.patch(`/borrowings/${loan.id}/request-return`);
                      showToast(t('status.return_requested'));
                      await onChanged?.();
                    } catch (err) {
                      showToast(errorMessage(err), { type: 'error' });
                    }
                  },
                }),
            },
            t('borrow.return')
          )
        );
      }
    }
  }

  const bookLink =
    loan.book && !loan.book.isDeleted
      ? el('a', { href: `/book?id=${loan.book.id}` }, bdi(loan.book.title))
      : bdi(loan.book?.title || '—');

  const metaParts = [
    t('borrow.requestedOn', { date: formatDate(loan.requestedAt) }),
    formatCount('days', loan.durationDays),
  ];

  if (loan.dueDate) {
    metaParts.push(t('borrow.dueOn', { date: formatDate(loan.dueDate) }));
  } else if (loan.pickupDeadline && loan.status === 'approved') {
    metaParts.push(t('borrow.pickupBy', { date: formatDate(loan.pickupDeadline) }));
  }
  if (loan.returnedAt) {
    metaParts.push(t('borrow.returnedOn', { date: formatDate(loan.returnedAt) }));
  }

  const metaChildren = [];
  metaParts.forEach((part, idx) => {
    if (idx > 0) {
      metaChildren.push(el('span', { className: 'meta-dot', 'aria-hidden': 'true' }, '·'));
    }
    metaChildren.push(el('span', {}, part));
  });

  return el(
    'div',
    { className: `list-row ${loan.isOverdue ? 'overdue-highlight' : ''}` },
    loan.book
      ? el(
          'div',
          { className: 'mini-cover' },
          bookCoverEl({
            id: loan.book.id,
            title: loan.book.title,
            author: loan.book.author,
            coverUrl: loan.book.coverUrl,
          })
        )
      : null,
    el(
      'div',
      { className: 'row-main' },
      el('h3', {}, bookLink),
      el(
        'p',
        { style: { fontSize: '0.9rem' } },
        isAdmin && loan.user
          ? [bdi(loan.user.fullName), ' · ', bdi(loan.user.email)]
          : bdi(loan.book?.author || '')
      ),
      el('div', { className: 'row-meta' }, metaChildren, countdownNode),
      loan.adminNote
        ? el('p', { style: { fontSize: '0.84rem', marginTop: '4px' } }, bdi(loan.adminNote))
        : null
    ),
    statusBadgeEl(loan.status),
    actions.length ? el('div', { className: 'actions-row' }, actions) : null
  );
}

function openRejectModal(loan, onChanged) {
  const textarea = el('textarea', { name: 'note', rows: 3 });
  openModal({
    title: t('admin.reject'),
    maxWidth: 460,
    onSubmit: async (e) => {
      e.preventDefault();
      try {
        await api.patch(`/admin/borrowings/${loan.id}/reject`, {
          note: textarea.value.trim() || null,
        });
        closeModal();
        showToast(t('status.rejected'));
        await onChanged?.();
      } catch (err) {
        showToast(errorMessage(err), { type: 'error' });
      }
    },
    content: el('label', { className: 'field' }, t('admin.rejectReason'), textarea),
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el('button', { type: 'submit', className: 'btn btn-danger-solid' }, t('admin.reject')),
    ],
  });
}
