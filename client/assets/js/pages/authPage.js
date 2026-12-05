import { bootstrapShell } from '../components/layout.js';
import { api } from '../core/api.js';
import { setCurrentUserCache } from '../core/auth.js';
import { el } from '../core/dom.js';
import { errorMessage, setPageTitle, t } from '../core/i18n.js';
import { brandMarkEl, icon, passwordFieldWrap } from '../core/icons.js';
import { renderInto } from '../core/ui.js';

const isRegister = window.location.pathname.includes('register');

bootstrapShell({
  activePath: isRegister ? '/register' : '/login',
  renderPage: async ({ user }) => {
    setPageTitle(isRegister ? 'auth.signup' : 'auth.login');
    const params = new URLSearchParams(window.location.search);
    const nextUrl = params.get('next') || '';

    if (user) {
      window.location.href = nextUrl || (user.role === 'user' ? '/' : '/admin');
      return;
    }

    const main = document.getElementById('main');
    const errorBanner = el('div', {
      className: 'inline-alert',
      role: 'alert',
      style: { display: 'none' },
    });

    const nameInput = el('input', { type: 'text', name: 'fullName', required: true, minLength: 2 });
    const emailInput = el('input', { type: 'email', name: 'email', required: true });
    const pwInput = el('input', { type: 'password', name: 'password', required: true });
    const confirmInput = el('input', { type: 'password', name: 'confirmPassword', required: true });

    const ruleLen = el('span', {}, `• ${t('auth.pwRuleLen')}`);
    const ruleLetter = el('span', {}, `• ${t('auth.pwRuleLetter')}`);
    const ruleDigit = el('span', {}, `• ${t('auth.pwRuleDigit')}`);

    if (isRegister) {
      pwInput.addEventListener('input', () => {
        const v = pwInput.value;
        ruleLen.className = v.length >= 8 ? 'ok' : '';
        ruleLetter.className = /\p{L}/u.test(v) ? 'ok' : '';
        ruleDigit.className = /\d/.test(v) ? 'ok' : '';
      });
    }

    const submitBtn = el(
      'button',
      { type: 'submit', className: 'btn btn-primary btn-lg', style: { width: '100%' } },
      isRegister ? t('auth.signup') : t('auth.login')
    );

    const form = el(
      'form',
      {
        className: 'stack',
        style: { marginTop: '18px' },
        onSubmit: async (e) => {
          e.preventDefault();
          errorBanner.style.display = 'none';

          if (isRegister && pwInput.value !== confirmInput.value) {
            errorBanner.textContent = t('auth.pwMismatch');
            errorBanner.style.display = 'flex';
            return;
          }

          submitBtn.disabled = true;
          try {
            const endpoint = isRegister ? '/auth/register' : '/auth/login';
            const payload = isRegister
              ? {
                  fullName: nameInput.value.trim(),
                  email: emailInput.value.trim(),
                  password: pwInput.value,
                }
              : {
                  email: emailInput.value.trim(),
                  password: pwInput.value,
                };

            const res = await api.post(endpoint, payload);
            const loggedInUser = res?.data?.user;
            setCurrentUserCache(loggedInUser);
            const safeNext = nextUrl.startsWith('/') && !nextUrl.startsWith('//') ? nextUrl : '';
            window.location.href = safeNext || (loggedInUser?.role === 'user' ? '/' : '/admin');
          } catch (err) {
            errorBanner.textContent = errorMessage(err);
            errorBanner.style.display = 'flex';
            submitBtn.disabled = false;
          }
        },
      },
      isRegister ? el('label', { className: 'field' }, t('auth.fullName'), nameInput) : null,
      el('label', { className: 'field' }, t('auth.email'), emailInput),
      el('label', { className: 'field' }, t('auth.password'), passwordFieldWrap(pwInput)),
      isRegister
        ? [
            el('div', { className: 'pw-checklist' }, ruleLen, ruleLetter, ruleDigit),
            el(
              'label',
              { className: 'field' },
              t('auth.confirmPassword'),
              passwordFieldWrap(confirmInput)
            ),
          ]
        : null,
      errorBanner,
      submitBtn
    );

    const benefits = [t('auth.benefit1'), t('auth.benefit2'), t('auth.benefit3')];

    renderInto(
      main,
      el(
        'div',
        { className: 'wrap page-shell' },
        el(
          'div',
          { className: 'auth-card' },
          el(
            'div',
            { className: 'auth-aside' },
            brandMarkEl({ forceDark: true, className: 'brand-mark auth-aside-logo' }),
            el('h2', {}, t('brand.name')),
            el('p', {}, t('brand.subtitle')),
            el(
              'ul',
              { className: 'auth-benefits' },
              benefits.map((b) =>
                el('li', {}, icon('check', { size: 17 }), el('span', {}, b))
              )
            )
          ),
          el(
            'div',
            { className: 'auth-main' },
            el(
              'h1',
              { style: { fontSize: '1.85rem' } },
              isRegister ? t('auth.createAccount') : t('auth.welcomeBack')
            ),
            el('p', { style: { marginTop: '6px' } }, t('auth.authSub')),
            nextUrl
              ? el(
                  'div',
                  { className: 'inline-alert info', style: { marginTop: '14px' } },
                  t('auth.loginToContinue')
                )
              : null,
            form,
            el(
              'p',
              { style: { marginTop: '18px', fontSize: '0.93rem' } },
              isRegister ? t('auth.haveAccount') : t('auth.noAccount'),
              ' ',
              el(
                'a',
                {
                  href: isRegister
                    ? `/login${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`
                    : `/register${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`,
                  className: 'text-link',
                },
                isRegister ? t('auth.login') : t('auth.signup')
              )
            )
          )
        )
      )
    );
  },
});
