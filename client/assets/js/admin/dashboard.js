import { borrowingRowEl } from '../components/borrowingRow.js';
import { bootstrapShell, renderAdminWorkspace } from '../components/layout.js';
import { api } from '../core/api.js';
import { redirectToLogin } from '../core/auth.js';
import { bdi, el } from '../core/dom.js';
import { errorMessage, formatDate, getLang, setPageTitle, t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { onThemeChange } from '../core/theme.js';
import { emptyStateEl, renderInto } from '../core/ui.js';
import { openBookFormModal } from './bookModal.js';

let chartInstances = [];

function destroyCharts() {
  for (const ch of chartInstances) {
    try {
      ch.destroy();
    } catch {}
  }
  chartInstances = [];
}

bootstrapShell({
  activePath: '/admin',
  isAdminPage: true,
  renderPage: async ({ user }) => {
    setPageTitle('admin.dashboard');
    const main = document.getElementById('main');

    if (!user) {
      redirectToLogin();
      return;
    }
    if (user.role === 'user') {
      renderInto(
        main,
        el(
          'div',
          { className: 'wrap page-shell' },
          emptyStateEl(t('common.forbidden'), el('a', { href: '/', className: 'btn btn-primary' }, t('common.backHome')))
        )
      );
      return;
    }

    async function loadDashboard() {
      destroyCharts();
      try {
        const [statsRes, catsRes] = await Promise.all([
          api.get('/admin/stats'),
          api.get('/categories'),
        ]);
        const stats = statsRes?.data || {};
        const categories = catsRes?.data || [];
        const cards = stats.cards || {};

        const statItems = [
          [t('admin.titles'), cards.titles ?? 0, 'book', ''],
          [t('admin.totalCopies'), cards.totalCopies ?? 0, 'grid', ''],
          [t('admin.availableCopies'), cards.availableCopies ?? 0, 'check', ''],
          [t('admin.borrowedCopies'), cards.borrowedCopies ?? 0, 'clock', ''],
          [t('admin.categories'), cards.categories ?? categories.length ?? 0, 'spark', ''],
          [t('admin.members'), cards.users ?? 0, 'users', ''],
          [t('admin.pendingRequests'), cards.pendingRequests ?? 0, 'bell', 'highlight-warning'],
          [t('admin.overdueCount'), cards.overdue ?? 0, 'alert', 'highlight-danger'],
        ];

        const monthlyCanvas = el('canvas', {});
        const catCanvas = el('canvas', {});
        const statusCanvas = el('canvas', {});

        const firstName = user.fullName.split(/\s+/)[0];

        const body = el(
          'div',
          {},
          el(
            'div',
            { className: 'page-head' },
            el(
              'div',
              {},
              el(
                'h1',
                {},
                getLang() === 'ar' ? ['مرحبًا، ', bdi(firstName)] : ['Welcome, ', bdi(firstName)]
              ),
              el('p', {}, formatDate(new Date().toISOString()))
            ),
            el(
              'div',
              { className: 'actions-row' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary',
                  onClick: () => openBookFormModal({ categories, onSaved: loadDashboard }),
                },
                icon('plus', { size: 18 }),
                t('admin.addBook')
              ),
              el(
                'a',
                { href: '/admin/borrowings?status=pending', className: 'btn btn-outline' },
                t('admin.reviewRequests', { n: cards.pendingRequests ?? 0 })
              )
            )
          ),
          el(
            'div',
            { className: 'stats-grid' },
            statItems.map(([label, val, ic, cls]) =>
              el(
                'div',
                { className: `stat-card ${cls}` },
                el('div', {}, el('span', {}, label), el('strong', {}, String(val))),
                el('span', { className: 'tile-icon' }, icon(ic, { size: 20 }))
              )
            )
          ),
          el(
            'div',
            { className: 'charts-grid' },
            el(
              'div',
              { className: 'chart-card' },
              el('h3', {}, t('admin.chartMonthly')),
              el('div', { className: 'chart-canvas-wrap' }, monthlyCanvas)
            ),
            el(
              'div',
              { className: 'chart-card' },
              el('h3', {}, t('admin.chartCategories')),
              el('div', { className: 'chart-canvas-wrap' }, catCanvas)
            ),
            el(
              'div',
              { className: 'chart-card' },
              el('h3', {}, t('admin.chartStatuses')),
              el('div', { className: 'chart-canvas-wrap' }, statusCanvas)
            )
          ),
          el('h2', { style: { marginBottom: '14px' } }, t('admin.latestRequests')),
          stats.latestRequests?.length
            ? el(
                'div',
                { className: 'stack', style: { marginBottom: '30px' } },
                stats.latestRequests.map((loan) =>
                  borrowingRowEl(loan, { isAdmin: true, onChanged: loadDashboard })
                )
              )
            : emptyStateEl(t('borrow.emptyGroup')),
          el('h2', { style: { marginTop: '24px', marginBottom: '14px' } }, t('admin.overdueBooks')),
          stats.overdueList?.length
            ? el(
                'div',
                { className: 'stack' },
                stats.overdueList.map((loan) =>
                  borrowingRowEl(loan, { isAdmin: true, onChanged: loadDashboard })
                )
              )
            : emptyStateEl(t('notif.empty'))
        );

        renderInto(
          main,
          renderAdminWorkspace({
            activePath: '/admin',
            user,
            pendingCount: cards.pendingRequests || 0,
            bodyContent: body,
          })
        );

        mountCharts({ stats, monthlyCanvas, catCanvas, statusCanvas });
      } catch (err) {
        renderInto(main, el('div', { className: 'wrap page-shell' }, emptyStateEl(errorMessage(err))));
      }
    }

    onThemeChange(() => loadDashboard());
    await loadDashboard();
  },
});

function formatMonthShort(ym, isAr) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat(isAr ? 'ar-u-nu-latn' : 'en-US', {
    month: 'short',
    year: '2-digit',
  }).format(d);
}

function mountCharts({ stats, monthlyCanvas, catCanvas, statusCanvas }) {
  const ChartLib = window.Chart;
  if (!ChartLib) return;

  const cs = getComputedStyle(document.documentElement);
  const textColor = cs.getPropertyValue('--color-text-muted').trim() || '#5e4034';
  const gridColor = cs.getPropertyValue('--color-border').trim() || '#f0dfd3';
  const primaryColor = cs.getPropertyValue('--color-primary').trim() || '#c44100';
  const surfaceColor = cs.getPropertyValue('--color-surface').trim() || '#ffffff';
  const fontFamily =
    cs.getPropertyValue('--font-sans').trim() || "'IBM Plex Sans Arabic', system-ui, sans-serif";

  ChartLib.defaults.font.family = fontFamily;

  const catPalette = [
    '#fe5500',
    '#1b7f94',
    '#2e7d32',
    '#d9822b',
    '#6355b5',
    '#9c3d28',
    '#4b6b50',
    '#8d6e63',
    '#3d5a80',
  ];

  const statusColorMap = {
    overdue: '#d93829',
    rejected: '#b3261e',
    pending: '#d9822b',
    approved: '#1b7f94',
    borrowed: '#fe5500',
    return_requested: '#6355b5',
    returned: '#2e7d32',
    cancelled: '#948076',
    expired: '#736159',
  };

  const isAr = getLang() === 'ar';

  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: {
      legend: {
        position: 'bottom',
        rtl: isAr,
        textDirection: isAr ? 'rtl' : 'ltr',
        labels: {
          color: textColor,
          usePointStyle: true,
          pointStyle: 'circle',
          boxWidth: 9,
          boxHeight: 9,
          padding: 11,
          font: { family: fontFamily, size: 11.5, weight: '600' },
        },
      },
      tooltip: {
        rtl: isAr,
        textDirection: isAr ? 'rtl' : 'ltr',
        titleFont: { family: fontFamily },
        bodyFont: { family: fontFamily },
      },
    },
  };

  const monthly = stats.charts?.borrowingsByMonth || [];
  chartInstances.push(
    new ChartLib(monthlyCanvas, {
      type: 'bar',
      data: {
        labels: monthly.map((m) => formatMonthShort(m.month, isAr)),
        datasets: [
          {
            label: t('admin.borrowings'),
            data: monthly.map((m) => m.count),
            backgroundColor: primaryColor,
            borderRadius: 6,
            maxBarThickness: 34,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { left: 10, right: 10, top: 4, bottom: 4 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl: isAr,
            textDirection: isAr ? 'rtl' : 'ltr',
            titleFont: { family: fontFamily },
            bodyFont: { family: fontFamily },
          },
        },
        scales: {
          x: {
            reverse: isAr,
            ticks: {
              color: textColor,
              maxRotation: 0,
              autoSkip: false,
              font: { family: fontFamily, size: 11 },
            },
            grid: { display: false },
          },
          y: {
            position: isAr ? 'right' : 'left',
            beginAtZero: true,
            ticks: { color: textColor, precision: 0, font: { family: fontFamily, size: 11 } },
            grid: { color: gridColor },
          },
        },
      },
    })
  );

  const byCat = stats.charts?.booksByCategory || [];
  chartInstances.push(
    new ChartLib(catCanvas, {
      type: 'doughnut',
      data: {
        labels: byCat.map((c) => (isAr ? c.categoryAr || c.category : c.category)),
        datasets: [
          {
            data: byCat.map((c) => c.count),
            backgroundColor: catPalette,
            borderColor: surfaceColor,
            borderWidth: 2,
          },
        ],
      },
      options: doughnutOptions,
    })
  );

  const byStatus = (stats.charts?.statusDistribution || []).filter((s) => s.count > 0);
  chartInstances.push(
    new ChartLib(statusCanvas, {
      type: 'doughnut',
      data: {
        labels: byStatus.map((s) => t(`status.${s.status}`)),
        datasets: [
          {
            data: byStatus.map((s) => s.count),
            backgroundColor: byStatus.map((s) => statusColorMap[s.status] || '#8d6e63'),
            borderColor: surfaceColor,
            borderWidth: 2,
          },
        ],
      },
      options: doughnutOptions,
    })
  );
}
