/**
 * HVAC Pro — 共用登入閘門
 * 首頁公開；所有工具頁都要登入才能使用，直接開工具網址會導回首頁登入。
 * build.js 會自動注入到每個工具頁，工具本身不需要改程式。
 * 注意：這是前端檢查，擋得住一般訪客，擋不住會直接抓檔案的人。
 */
(function () {
    'use strict';
    if (window.HVACAuth) return;

    // 換成正式金鑰時只需要改這兩行
    const CLERK_KEY = 'pk_test_ZGlzY3JldGUtZmlsbHktNTkuY2xlcmsuYWNjb3VudHMuZGV2JA';
    const CLERK_SRC = 'https://discrete-filly-59.clerk.accounts.dev/npm/@clerk/clerk-js@5/dist/clerk.browser.js';
    const LOAD_TIMEOUT = 8000;

    const HINT = 'hvac_signed_in'; // 曾登入的記號：沒有就直接導回首頁，不必等登入服務載入
    const isHome = document.currentScript.hasAttribute('data-home');
    let loading = null;

    const hasHint = () => { try { return localStorage.getItem(HINT) === '1'; } catch (_) { return false; } };
    const remember = on => { try { on ? localStorage.setItem(HINT, '1') : localStorage.removeItem(HINT); } catch (_) {} };

    const localization = {
        socialButtonsBlockButton: '使用 {{provider|titleize}} 繼續',
        dividerText: '或',
        formButtonPrimary: '繼續',
        formFieldLabel__emailAddress: '電子郵件',
        formFieldLabel__password: '密碼',
        formFieldInputPlaceholder__emailAddress: '輸入電子郵件',
        backButton: '返回',
        signIn: { start: { title: '登入後即可使用工具', subtitle: '所有計算工具需要登入帳號', actionText: '還沒有帳號？', actionLink: '免費註冊' } },
        signUp: { start: { title: '建立帳號', subtitle: '註冊後即可使用所有計算工具', actionText: '已經有帳號？', actionLink: '登入' } }
    };

    function load() {
        if (loading) return loading;
        loading = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Clerk timeout')), LOAD_TIMEOUT);
            const s = document.createElement('script');
            s.src = CLERK_SRC;
            s.async = true;
            s.crossOrigin = 'anonymous';
            s.setAttribute('data-clerk-publishable-key', CLERK_KEY);
            s.onerror = () => { clearTimeout(timer); reject(new Error('Clerk load failed')); };
            s.onload = () => {
                window.Clerk.load({ localization }).then(() => {
                    clearTimeout(timer);
                    window.Clerk.addListener(({ user }) => remember(!!user));
                    remember(!!window.Clerk.user);
                    resolve(window.Clerk);
                }, reject);
            };
            document.head.appendChild(s);
        });
        loading.catch(() => { loading = null; });
        return loading;
    }

    const isSignedIn = () => !!(window.Clerk && window.Clerk.user);
    let pending = null;
    let unsubscribe = null;

    // 已登入就執行 action；否則跳登入窗，登入成功後再執行
    async function requireSignIn(action) {
        let clerk;
        try { clerk = await load(); } catch (e) {
            console.warn('[auth]', e);
            alert('登入服務暫時無法連線，請稍後再試。');
            return;
        }
        if (clerk.user) { action(); return; }
        pending = action;
        if (!unsubscribe) {
            unsubscribe = clerk.addListener(({ user }) => {
                if (!user || !pending) return;
                const run = pending;
                pending = null;
                run();
            });
        }
        clerk.openSignIn({
            oauthFlow: 'popup',
            fallbackRedirectUrl: window.location.href,
            signUpFallbackRedirectUrl: window.location.href,
            appearance: { elements: { modalBackdrop: { zIndex: 2147483000 } } }
        });
    }

    window.HVACAuth = { load, requireSignIn, isSignedIn, isHome };

    // === 首頁：處理 ?next=，登入後回到原本要開的工具 ===
    if (isHome) {
        const next = new URLSearchParams(location.search).get('next');
        if (!next) return;
        history.replaceState(null, '', location.pathname);
        let url;
        try { url = new URL(next, location.origin); } catch (_) { return; }
        if (url.origin !== location.origin) return; // 只允許回到本站
        window.addEventListener('DOMContentLoaded', () => {
            requireSignIn(() => location.assign(url.pathname + url.search + url.hash));
        });
        return;
    }

    // === 工具頁 ===
    if (!/^https?:$/.test(location.protocol)) return; // 使用者另存的離線 HTML

    // 用 adoptedStyleSheets 隱藏：不會被工具的「另存 HTML」一起存進檔案
    const cover = new CSSStyleSheet();
    cover.replaceSync('html{visibility:hidden!important}');
    const hide = () => { document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover]; };
    const show = () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== cover); };

    // 包在 iframe 裡：由最外層的同源頁面負責
    let host = window;
    try {
        for (let w = window; w.parent !== w;) {
            w = w.parent;
            if (w.HVACAuth) host = w;
        }
    } catch (_) { /* 跨網域父層 */ }
    if (host !== window) {
        if (host.HVACAuth.isHome && !host.HVACAuth.isSignedIn()) { hide(); window.stop(); }
        return;
    }

    const toLogin = () => {
        hide();
        location.replace('/?next=' + encodeURIComponent(location.pathname + location.search + location.hash));
    };
    if (!hasHint()) { window.stop(); toLogin(); return; } // 先停止載入再導向，順序相反會連導向一起取消

    hide();
    load().then(clerk => {
        if (!clerk.user) return toLogin();
        show();
        clerk.addListener(({ user }) => { if (!user) toLogin(); });
    }, toLogin);
})();
