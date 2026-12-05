import { api } from '../core/api.js';
import { getCurrentUser, logoutAndRedirect } from '../core/auth.js';
import { bdi, clear, el } from '../core/dom.js';
import { formatDate, loadI18n, t, toggleLang } from '../core/i18n.js';
import { brandLogoLink, icon } from '../core/icons.js';
import { applyTheme, getTheme, toggleTheme } from '../core/theme.js';

let pollTimer = null;
let cachedAdminPendingCount = 0;

export function setAdminPendingCount(count) {
  cachedAdminPendingCount = Math.max(0, Number(count) || 0);
  const badgeNode = document.querySelector('.admin-nav a[href="/admin/borrowings"] .nav-badge');
  const linkNode = document.querySelector('.admin-nav a[href="/admin/borrowings"]');
  if (cachedAdminPendingCount > 0) {
    if (badgeNode) {
      badgeNode.textContent = String(cachedAdminPendingCount);
    } else if (linkNode) {
      linkNode.appendChild(el('span', { className: 'nav-badge' }, String(cachedAdminPendingCount)));
    }
  } else if (badgeNode) {
    badgeNode.remove();
  }
}

export function getInitials(name = '') {
  return String(name)
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function formatNotificationText(n) {
  const d = n.data || {};
  const book = d.bookTitle || '—';
  const date = formatDate(d.pickupDeadline || d.dueDate);
  const base = t(`notif.${n.type}`, { book, date, days: d.daysLeft ?? 2 });
  return d.note ? `${base} (${d.note})` : base;
}

export function notificationItemEl(n, onClicked) {
  const iconName =
    n.type === 'due_soon' || n.type === 'request_expired'
      ? 'clock'
      : n.type === 'overdue' || n.type === 'request_rejected'
        ? 'alert'
        : n.type === 'request_approved' || n.type === 'return_confirmed'
          ? 'check'
          : 'book';

  return el(
    'button',
    {
      type: 'button',
      className: `notif-item ${n.isRead ? '' : 'unread'}`,
      onClick: async () => {
        if (!n.isRead) {
          try {
            await api.patch(`/notifications/${n.id}/read`);
            n.isRead = true;
          } catch {}
        }
        if (onClicked) {
          onClicked(n);
        } else if (n.data?.bookId) {
          window.location.href = `/book?id=${n.data.bookId}`;
        }
      },
    },
    el('span', { className: 'notif-icon' }, icon(iconName, { size: 18 })),
    el(
      'div',
      { style: { flex: 1, minWidth: 0 } },
      el('div', { style: { fontWeight: n.isRead ? '500' : '700', fontSize: '0.91rem' } }, bdi(formatNotificationText(n))),
      el('small', { style: { color: 'var(--color-text-subtle)', fontSize: '0.78rem' } }, formatDate(n.createdAt))
    )
  );
}

export async function bootstrapShell({ activePath = '/', isAdminPage = false, renderPage }) {
  applyTheme();
  await loadI18n();
  document.body.classList.toggle('is-admin-shell', Boolean(isAdminPage));
  const user = await getCurrentUser();

  const headerSlot = document.getElementById('site-header');
  const footerSlot = document.getElementById('site-footer');
  const skipLink = document.getElementById('skip-link');

  let unreadCount = 0;
  if (user?.role === 'user') {
    try {
      const cRes = await api.get('/notifications/unread-count');
      unreadCount = Number(cRes?.data?.count || 0);
    } catch {}
  } else if (isAdminPage && user && user.role !== 'user') {
    try {
      const bRes = await api.get('/admin/borrowings?status=pending&limit=1');
      cachedAdminPendingCount = Number(bRes?.meta?.counts?.pending ?? bRes?.meta?.total ?? 0);
    } catch {}
  }

  async function refreshAll() {
    if (skipLink) skipLink.textContent = t('nav.skip');
    renderHeader(headerSlot, { activePath, isAdminPage, user, unreadCount, onLangToggle: refreshAll });
    if (footerSlot && !isAdminPage) {
      renderFooter(footerSlot, { onLangToggle: refreshAll });
    }
    await renderPage({ user, refreshShell: refreshAll });
  }

  await refreshAll();

  if (pollTimer) clearInterval(pollTimer);
  if (user?.role === 'user') {
    pollTimer = setInterval(async () => {
      try {
        const cRes = await api.get('/notifications/unread-count');
        const nextCount = Number(cRes?.data?.count || 0);
        if (nextCount !== unreadCount) {
          unreadCount = nextCount;
          renderHeader(headerSlot, { activePath, isAdminPage, user, unreadCount, onLangToggle: refreshAll });
        }
      } catch {}
    }, 60_000);
  }
}

function renderHeader(slot, { activePath, isAdminPage = false, user, unreadCount, onLangToggle }) {
  if (!slot) return;
  clear(slot);

  const isMember = user?.role === 'user';
  const isStaff = user && user.role !== 'user';

  let openPanel = null;
  const popoverHost = el('div', { className: 'popover-anchor' });

  function closePopover() {
    openPanel = null;
    clear(popoverHost);
  }

  document.addEventListener(
    'click',
    (e) => {
      if (openPanel && !slot.contains(e.target)) closePopover();
    },
    { capture: false }
  );

  function togglePopover(kind) {
    if (openPanel === kind) {
      closePopover();
      return;
    }
    openPanel = kind;
    clear(popoverHost);

    if (kind === 'search') {
      const qInput = el('input', {
        type: 'search',
        name: 'q',
        placeholder: t('search.placeholder'),
        'aria-label': t('search.label'),
      });
      popoverHost.appendChild(
        el(
          'div',
          { className: 'header-popover' },
          el(
            'form',
            {
              className: 'actions-row',
              onSubmit: (e) => {
                e.preventDefault();
                const q = qInput.value.trim();
                window.location.href = q ? `/books?q=${encodeURIComponent(q)}` : '/books';
              },
            },
            el('div', { className: 'search-box', style: { flex: 1 } }, icon('search', { size: 18 }), qInput),
            el('button', { type: 'submit', className: 'btn btn-primary' }, t('search.label'))
          )
        )
      );
      qInput.focus();
    } else if (kind === 'bell') {
      const listBox = el('div', {}, el('p', { style: { padding: '12px' } }, '…'));
      popoverHost.appendChild(
        el(
          'div',
          { className: 'header-popover' },
          el(
            'div',
            { className: 'popover-head' },
            el('h3', {}, t('nav.notifications')),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm text-link',
                onClick: async () => {
                  await api.patch('/notifications/read-all');
                  renderHeader(slot, { activePath, isAdminPage, user, unreadCount: 0, onLangToggle });
                },
              },
              t('notif.markAll')
            )
          ),
          listBox,
          el(
            'div',
            { style: { marginTop: '10px' } },
            el('a', { href: '/notifications', className: 'btn btn-outline btn-sm', style: { width: '100%' } }, t('notif.viewAll'))
          )
        )
      );

      api
        .get('/notifications?limit=5')
        .then((res) => {
          clear(listBox);
          const items = res?.data || [];
          if (!items.length) {
            listBox.appendChild(el('p', { style: { padding: '10px 4px' } }, t('notif.empty')));
          } else {
            for (const n of items) {
              listBox.appendChild(notificationItemEl(n));
            }
          }
        })
        .catch(() => {
          clear(listBox);
          listBox.appendChild(el('p', {}, t('notif.empty')));
        });
    } else if (kind === 'account' || kind === 'mobile') {
      const navItems = [];
      let mobileSearchForm = null;
      if (kind === 'mobile') {
        const mqInput = el('input', {
          type: 'search',
          placeholder: t('search.placeholder'),
          'aria-label': t('search.label'),
        });
        mobileSearchForm = el(
          'form',
          {
            className: 'actions-row',
            style: { marginBottom: '10px' },
            onSubmit: (e) => {
              e.preventDefault();
              const q = mqInput.value.trim();
              window.location.href = q ? `/books?q=${encodeURIComponent(q)}` : '/books';
            },
          },
          el('div', { className: 'search-box', style: { flex: 1 } }, icon('search', { size: 17 }), mqInput),
          el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, t('search.label'))
        );

        navItems.push(
          el('a', { href: '/' }, t('nav.home')),
          el('a', { href: '/books' }, t('nav.books')),
          el('a', { href: '/categories' }, t('nav.categories'))
        );
        if (isStaff) {
          navItems.push(el('a', { href: '/admin' }, t('nav.dashboard')));
        }
      }

      if (user) {
        if (isMember) {
          navItems.push(
            el('a', { href: '/my-borrowings' }, t('nav.myBorrowings')),
            el('a', { href: '/favorites' }, t('nav.favorites')),
            el('a', { href: '/notifications' }, t('nav.notifications'))
          );
        }
        navItems.push(
          el('a', { href: '/profile' }, t('nav.profile')),
          el(
            'button',
            {
              type: 'button',
              className: 'nav-item',
              style: { color: 'var(--color-danger)' },
              onClick: () => logoutAndRedirect(),
            },
            t('auth.logout')
          )
        );
      } else {
        navItems.push(
          el('a', { href: '/login' }, t('auth.login')),
          el('a', { href: '/register' }, t('auth.signup'))
        );
      }

      popoverHost.appendChild(
        el(
          'div',
          { className: 'header-popover' },
          user
            ? el(
                'div',
                { className: 'popover-user' },
                el('strong', {}, bdi(user.fullName)),
                el('small', {}, bdi(user.email))
              )
            : null,
          mobileSearchForm,
          el('nav', { className: 'popover-nav' }, navItems)
        )
      );
    }
  }

  const navLinks = [
    ['/', t('nav.home')],
    ['/books', t('nav.books')],
    ['/categories', t('nav.categories')],
  ];

  const themeBtn = el(
    'button',
    {
      type: 'button',
      className: 'icon-btn',
      'aria-label': t('common.toggleTheme'),
      onClick: () => {
        const next = toggleTheme();
        themeBtn.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon', { size: 19 }));
      },
    },
    icon(getTheme() === 'dark' ? 'sun' : 'moon', { size: 19 })
  );

  const langBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-sm lang-btn',
      onClick: async () => {
        await toggleLang();
        await onLangToggle?.();
      },
    },
    t('common.switchLang')
  );

  const initials = user ? getInitials(user.fullName) : '';

  slot.appendChild(
    el(
      'div',
      { className: 'wrap header-inner' },
      brandLogoLink({ href: '/' }),
      !isAdminPage
        ? el(
            'nav',
            { className: 'main-nav', 'aria-label': 'Main navigation' },
            navLinks.map(([href, label]) =>
              el('a', { href, className: activePath === href ? 'active' : '' }, label)
            )
          )
        : null,
      el(
        'div',
        { className: 'header-tools' },
        !isAdminPage
          ? el(
              'button',
              {
                type: 'button',
                className: 'icon-btn desktop-only',
                'aria-label': t('search.label'),
                onClick: (e) => {
                  e.stopPropagation();
                  togglePopover('search');
                },
              },
              icon('search', { size: 19 })
            )
          : null,
        langBtn,
        themeBtn,
        !user
          ? el(
              'div',
              { className: 'auth-links' },
              el('a', { href: '/login', className: 'btn' }, t('auth.login')),
              el('a', { href: '/register', className: 'btn btn-primary' }, t('auth.signup'))
            )
          : [
              isStaff && !isAdminPage
                ? el(
                    'a',
                    {
                      href: '/admin',
                      className: 'btn btn-outline desktop-only',
                    },
                    t('nav.dashboard')
                  )
                : null,
              isMember
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'icon-btn bell-btn',
                      'aria-label': t('nav.notifications'),
                      onClick: (e) => {
                        e.stopPropagation();
                        togglePopover('bell');
                      },
                    },
                    icon('bell', { size: 19 }),
                    unreadCount > 0
                      ? el('span', { className: 'bell-badge' }, unreadCount > 9 ? '9+' : String(unreadCount))
                      : null
                  )
                : null,
              el(
                'button',
                {
                  type: 'button',
                  className: 'icon-btn avatar-btn',
                  'aria-label': t('nav.accountMenu'),
                  onClick: (e) => {
                    e.stopPropagation();
                    togglePopover('account');
                  },
                },
                initials
              ),
            ],
        el(
          'button',
          {
            type: 'button',
            className: 'icon-btn mobile-menu-btn',
            'aria-label': t('nav.menu'),
            onClick: (e) => {
              e.stopPropagation();
              togglePopover('mobile');
            },
          },
          icon('menu', { size: 20 })
        )
      ),
      popoverHost
    )
  );
}

function renderFooter(slot, { onLangToggle }) {
  clear(slot);

  const themeBtn = el(
    'button',
    {
      type: 'button',
      className: 'icon-btn',
      'aria-label': t('common.toggleTheme'),
      onClick: () => {
        const next = toggleTheme();
        themeBtn.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon', { size: 18 }));
      },
    },
    icon(getTheme() === 'dark' ? 'sun' : 'moon', { size: 18 })
  );

  const langBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-sm lang-btn',
      onClick: async () => {
        await toggleLang();
        await onLangToggle?.();
      },
    },
    t('common.switchLang')
  );

  slot.appendChild(
    el(
      'div',
      { className: 'wrap' },
      el(
        'div',
        { className: 'footer-inner' },
        el(
          'div',
          { className: 'stack', style: { gap: '8px' } },
          brandLogoLink({ href: '/', forceDark: true }),
          el('p', { style: { maxWidth: '320px', fontSize: '0.92rem' } }, t('brand.subtitle'))
        ),
        el(
          'div',
          { className: 'footer-col' },
          el('h4', {}, t('footer.exploreTitle')),
          el(
            'nav',
            { className: 'footer-links' },
            el('a', { href: '/' }, t('nav.home')),
            el('a', { href: '/books' }, t('nav.books')),
            el('a', { href: '/categories' }, t('nav.categories'))
          )
        ),
        el(
          'div',
          { className: 'footer-col' },
          el('h4', {}, t('footer.hoursTitle')),
          el('p', { style: { fontSize: '0.92rem' } }, t('footer.hoursValue'))
        ),
        el('div', { className: 'actions-row footer-tools' }, langBtn, themeBtn)
      ),
      el(
        'div',
        { className: 'footer-bottom' },
        el('small', {}, `© ${new Date().getFullYear()} ${t('brand.name')} · ${t('footer.rights')}`)
      )
    )
  );
}

export function renderAdminWorkspace({ activePath, user, pendingCount, bodyContent }) {
  if (pendingCount !== undefined) {
    cachedAdminPendingCount = Math.max(0, Number(pendingCount) || 0);
  }
  const badgeCount = cachedAdminPendingCount;
  const isSuper = user?.role === 'super_admin';
  const items = [
    ['/admin', 'chart', t('admin.dashboard')],
    ['/admin/books', 'book', t('admin.books')],
    ['/admin/categories', 'grid', t('admin.categories')],
    ['/admin/borrowings', 'clock', t('admin.borrowings'), badgeCount],
    ['/admin/users', 'users', t('admin.users')],
    ...(isSuper
      ? [
          ['/admin/admins', 'shield', t('admin.admins')],
          ['/admin/settings', 'settings', t('admin.settings')],
        ]
      : []),
  ];

  return el(
    'div',
    { className: 'admin-shell' },
    el(
      'aside',
      { className: 'admin-sidebar' },
      el('div', { className: 'eyebrow', style: { paddingInline: '10px' } }, t('nav.workspace')),
      el(
        'nav',
        { className: 'admin-nav', 'aria-label': 'Admin navigation' },
        items.map(([href, ic, label, badge]) =>
          el(
            'a',
            {
              href,
              className:
                activePath === href || (href === '/admin' && activePath === '/admin/dashboard')
                  ? 'active'
                  : '',
            },
            icon(ic, { size: 18 }),
            el('span', {}, label),
            badge && badge > 0 ? el('span', { className: 'nav-badge' }, String(badge)) : null
          )
        )
      ),
      el(
        'div',
        { style: { marginTop: 'auto', paddingTop: '12px' } },
        el(
          'a',
          { href: '/', className: 'btn btn-outline btn-sm', style: { width: '100%' } },
          t('nav.viewSite')
        )
      )
    ),
    el('div', { className: 'admin-main' }, bodyContent)
  );
}
