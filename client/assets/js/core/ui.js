import { clear, el } from './dom.js';
import { t } from './i18n.js';
import { brandMarkEl, icon } from './icons.js';

let toastContainer = null;
let activeDialog = null;

function getToastContainer() {
  if (!toastContainer) {
    toastContainer = el('div', { className: 'toast-region', 'aria-live': 'polite' });
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

export function showToast(message, { type = 'info' } = {}) {
  const container = getToastContainer();
  const item = el(
    'div',
    { className: `toast-item ${type === 'error' ? 'error' : ''}` },
    icon(type === 'error' ? 'alert' : 'check', { size: 18 }),
    el('span', {}, message),
    el(
      'button',
      {
        type: 'button',
        className: 'icon-btn btn-sm',
        'aria-label': t('common.close'),
        onClick: () => item.remove(),
      },
      icon('close', { size: 16 })
    )
  );
  container.appendChild(item);
  setTimeout(() => item.remove(), 4200);
}

export function closeModal() {
  if (activeDialog) {
    try {
      activeDialog.close();
    } catch {}
    activeDialog.remove();
    activeDialog = null;
  }
}

export function openModal({ title, content, footer = null, onSubmit = null, maxWidth } = {}) {
  closeModal();

  const bodySection = el('div', { className: 'modal-body' }, content);
  const footerSection = footer ? el('div', { className: 'modal-footer' }, footer) : null;

  const innerContent = onSubmit
    ? el('form', { className: 'modal-form', onSubmit }, bodySection, footerSection)
    : [bodySection, footerSection];

  const dialog = el(
    'dialog',
    {
      className: 'app-modal',
      tabIndex: '-1',
      style: maxWidth ? { width: `min(${maxWidth}px, calc(100vw - 28px))` } : undefined,
      onCancel: () => closeModal(),
      onClick: (e) => {
        if (e.target === dialog) closeModal();
      },
    },
    el(
      'div',
      { className: 'modal-inner' },
      el(
        'div',
        { className: 'modal-head' },
        el('h2', {}, title),
        el(
          'button',
          {
            type: 'button',
            className: 'icon-btn modal-close-btn',
            'aria-label': t('common.close'),
            onClick: () => closeModal(),
          },
          icon('close', { size: 17 })
        )
      ),
      innerContent
    )
  );

  document.body.appendChild(dialog);
  activeDialog = dialog;
  dialog.showModal();

  const preferredFocus =
    dialog.querySelector(
      '.modal-body input:checked, .modal-body input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), .modal-body select, .modal-body textarea, .modal-footer .btn-primary, .modal-footer .btn-danger-solid'
    ) || dialog;
  preferredFocus.focus({ preventScroll: true });
  return dialog;
}

export function confirmDialog({ title, message, danger = false, onConfirm }) {
  openModal({
    title,
    maxWidth: 460,
    content: el('p', {}, message),
    footer: [
      el(
        'button',
        { type: 'button', className: 'btn btn-outline', onClick: () => closeModal() },
        t('common.cancel')
      ),
      el(
        'button',
        {
          type: 'button',
          className: `btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`,
          onClick: async () => {
            closeModal();
            await onConfirm?.();
          },
        },
        t('common.confirm')
      ),
    ],
  });
}

export function emptyStateEl(titleText, actionNode = null) {
  return el(
    'div',
    { className: 'empty-state' },
    brandMarkEl({ className: 'brand-mark empty-logo' }),
    el('h3', {}, titleText),
    actionNode
  );
}

export function skeletonGridEl(count = 8) {
  return el(
    'div',
    { className: 'book-grid' },
    Array.from({ length: count }, () =>
      el(
        'div',
        { className: 'book-card' },
        el('div', { className: 'skeleton', style: { height: '240px', borderRadius: '0' } }),
        el(
          'div',
          { className: 'book-body' },
          el('div', { className: 'skeleton', style: { width: '55%', height: '18px' } }),
          el('div', { className: 'skeleton', style: { width: '85%', height: '22px' } }),
          el('div', { className: 'skeleton', style: { width: '65%', height: '16px' } })
        )
      )
    )
  );
}

export function paginationEl(meta, onPageChange) {
  if (!meta || meta.totalPages <= 1) return null;
  const { page, totalPages } = meta;

  const buttons = [];
  buttons.push(
    el(
      'button',
      {
        type: 'button',
        className: 'icon-btn btn-outline',
        disabled: page <= 1,
        'aria-label': t('common.prev'),
        onClick: () => onPageChange(page - 1),
      },
      icon('left', { size: 18 })
    )
  );

  for (let p = 1; p <= totalPages; p++) {
    if (totalPages <= 7 || p === 1 || p === totalPages || Math.abs(p - page) <= 1) {
      buttons.push(
        el(
          'button',
          {
            type: 'button',
            className: `btn ${p === page ? 'btn-primary' : 'btn-outline'}`,
            'aria-current': p === page ? 'page' : undefined,
            onClick: () => onPageChange(p),
          },
          String(p)
        )
      );
    } else if (buttons[buttons.length - 1]?.textContent !== '…') {
      buttons.push(el('span', { style: { paddingInline: '6px' } }, '…'));
    }
  }

  buttons.push(
    el(
      'button',
      {
        type: 'button',
        className: 'icon-btn btn-outline',
        disabled: page >= totalPages,
        'aria-label': t('common.next'),
        onClick: () => onPageChange(page + 1),
      },
      icon('right', { size: 18 })
    )
  );

  return el('nav', { className: 'pagination', 'aria-label': 'Pagination' }, buttons);
}

export function renderInto(selectorOrNode, content) {
  const target =
    typeof selectorOrNode === 'string' ? document.querySelector(selectorOrNode) : selectorOrNode;
  if (!target) return;
  clear(target);
  if (content) target.appendChild(content);
}
