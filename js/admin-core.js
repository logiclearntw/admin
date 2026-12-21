/**
 * 樂知學 管理中心 - 核心安全閘道、智慧過渡動畫、PWA 註冊與自動暫存引擎 (js/admin-core.js)
 * 安全設計：
 * Layer 1: Anti-Flash 安全驗證遮罩 (超過 200ms 才淡入翻書過渡動畫，快載直接無感放行)
 * Layer 2: 初次進入工作階段時向 Auth 伺服器 (getUser) 與 profiles.role === 'admin' 完整核驗一次
 * Layer 3: 同工作階段記憶已驗證身分 (sessionStorage)，保持登入期間切換分頁與存檔不重複打擾
 * Layer 4: 危險操作防誤觸確認鎖 (requireMatchText)
 * Layer 5: 資料庫端 RLS 強制把關每一次寫入與讀取
 * Layer 6: 禁止搜尋引擎索引 (noindex) + 防 iframe 劫持
 */

(function () {
    const SESSION_CACHE_KEY = 'logic_admin_verified_session';
    const DRAFT_PREFIX = 'logic_admin_draft_';
    const LOADER_REVEAL_DELAY_MS = 200;

    let resolveReadyFn = null;
    let rejectReadyFn = null;
    const readyPromise = new Promise((resolve, reject) => {
        resolveReadyFn = resolve;
        rejectReadyFn = reject;
    });

    let currentSessionData = null;
    let loaderRevealTimer = null;
    let loaderDidShow = false;

    const LOADER_HTML = `
        <div class="loader-logo-wrap">
            <svg class="loader-logo-svg" viewBox="0 0 240 212" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <g class="book-page page-outer-left">
                    <path d="M 0,27 C 82,25 152,74 144,180 L 120,208 C 86,174 42,164 0,171 Z" fill="#0280FF" />
                </g>
                <g class="book-page page-inner-left">
                    <path d="M 28,0 C 96,9 162,72 158,181 Q 140,196 120,208 C 94,164 62,145 28,143 Z" fill="#6FD8FF" fill-opacity="0.72" />
                </g>
                <g class="book-page page-inner-right">
                    <path d="M 212,0 C 144,9 82,66 82,162 C 95,176 108,190 120,208 C 146,166 178,146 212,143 Z" fill="#35B7FF" fill-opacity="0.76" />
                    <path d="M 212,28 C 154,40 105,82 96,175 L 120,208 C 146,166 178,146 212,143 Z" fill="#9BE4FF" fill-opacity="0.58" />
                </g>
                <g class="book-page page-outer-right">
                    <path d="M 223,27 L 240,27 L 240,171 C 198,164 154,174 120,208 Q 134,191 144,180 C 172,162 198,154 223,154 Z" fill="#8FE0FF" />
                </g>
            </svg>
        </div>
        <div class="loader-shadow"></div>
        <div class="loader-progress"><div class="loader-progress-bar"></div></div>
        <p class="loader-text">VERIFYING</p>
    `;

    // 24x24 標準線性向量圖示庫
    const ICONS = {
        shield: `<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`,
        home: `<svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>`,
        bell: `<svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`,
        doc: `<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`,
        bookEn: `<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`,
        bookCn: `<svg viewBox="0 0 24 24"><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
        folder: `<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`,
        key: `<svg viewBox="0 0 24 24"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3L15.5 7.5z"></path></svg>`,
        logout: `<svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>`,
        arrowLeft: `<svg viewBox="0 0 24 24"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`,
        check: `<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
        alert: `<svg viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`,
        info: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`,
        edit: `<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`
    };

    // =========================================================
    // 0. 同步注入 PWA Standalone 標籤與安全防護標頭
    // =========================================================
    function applyHeadTagsEarly() {
        const head = document.head;
        if (!head) return;

        const ensureMeta = (name, content) => {
            if (!head.querySelector(`meta[name="${name}"]`)) {
                const m = document.createElement('meta');
                m.name = name;
                m.content = content;
                head.appendChild(m);
            }
        };

        const ensureLink = (rel, href) => {
            if (!head.querySelector(`link[rel="${rel}"]`)) {
                const l = document.createElement('link');
                l.rel = rel;
                l.href = href;
                head.appendChild(l);
            }
        };

        ensureMeta('robots', 'noindex, nofollow, noarchive');
        ensureMeta('mobile-web-app-capable', 'yes');
        ensureMeta('apple-mobile-web-app-capable', 'yes');
        ensureMeta('apple-mobile-web-app-status-bar-style', 'default');
        ensureMeta('apple-mobile-web-app-title', '樂知學管理');
        ensureLink('manifest', '/manifest.json');
        ensureLink('apple-touch-icon', '/images/icon-192.png');
    }

    function registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
                    console.warn('Service Worker 註冊略過:', err);
                });
            });
        }
    }

    function guardIframeEmbedding() {
        if (window.top !== window.self) {
            try {
                window.top.location = window.self.location;
            } catch (e) {
                if (document.body) document.body.innerHTML = '';
            }
        }
    }

    applyHeadTagsEarly();
    registerServiceWorker();

    function isLoginPage() {
        const path = window.location.pathname;
        return document.body?.dataset?.page === 'login' ||
               path.endsWith('/login.html') ||
               path.endsWith('/login');
    }

    // =========================================================
    // 1. 全域彈窗 (AdminModal)、通知 (AdminToast) 與暫存 (AdminDraft)
    // =========================================================
    const AdminDraft = {
        save: function (key, data) {
            if (!key) return null;
            const record = {
                savedAt: Date.now(),
                data: data
            };
            try {
                localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(record));
            } catch (e) {
                console.warn('自動暫存寫入失敗:', e);
            }
            return record;
        },

        load: function (key) {
            if (!key) return null;
            try {
                const raw = localStorage.getItem(DRAFT_PREFIX + key);
                if (!raw) return null;
                return JSON.parse(raw);
            } catch (e) {
                return null;
            }
        },

        clear: function (key) {
            if (!key) return;
            localStorage.removeItem(DRAFT_PREFIX + key);
        },

        has: function (key) {
            if (!key) return false;
            return localStorage.getItem(DRAFT_PREFIX + key) !== null;
        },

        formatTime: function (timestamp) {
            if (!timestamp) return '';
            const d = new Date(timestamp);
            if (isNaN(d.getTime())) return '';
            const pad = n => String(n).padStart(2, '0');
            return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        }
    };

    const AdminModal = {
        initIfNeeded: function () {
            if (document.getElementById('admin-modal-overlay')) return;
            const overlay = document.createElement('div');
            overlay.id = 'admin-modal-overlay';
            overlay.className = 'admin-modal-overlay';
            overlay.innerHTML = `
                <div class="admin-modal-card">
                    <div class="admin-modal-content">
                        <div class="admin-modal-icon" id="admin-modal-icon"></div>
                        <h3 class="admin-modal-title" id="admin-modal-title">提示</h3>
                        <p class="admin-modal-desc" id="admin-modal-desc"></p>
                        <div class="admin-modal-input-wrap" id="admin-modal-input-wrap" style="display:none;">
                            <input type="text" id="admin-modal-input" class="form-control" style="text-align:center;" autocomplete="off" spellcheck="false">
                        </div>
                        <div class="admin-modal-actions">
                            <button type="button" class="btn btn-secondary" id="admin-modal-cancel">取消</button>
                            <button type="button" class="btn btn-primary" id="admin-modal-confirm">確定</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);
        },

        show: function (options) {
            this.initIfNeeded();

            const overlay = document.getElementById('admin-modal-overlay');
            const title = document.getElementById('admin-modal-title');
            const desc = document.getElementById('admin-modal-desc');
            const icon = document.getElementById('admin-modal-icon');
            const inputWrap = document.getElementById('admin-modal-input-wrap');
            const input = document.getElementById('admin-modal-input');
            const cancelBtn = document.getElementById('admin-modal-cancel');
            const confirmBtn = document.getElementById('admin-modal-confirm');

            title.textContent = options.title || '系統提示';
            desc.innerHTML = options.desc || '';

            if (options.type === 'danger') {
                icon.style.background = '#fef2f2';
                icon.style.color = '#dc2626';
                icon.innerHTML = ICONS.alert;
                confirmBtn.className = 'btn btn-danger-outline';
                confirmBtn.style.background = '#d95c5c';
                confirmBtn.style.color = '#fff';
                confirmBtn.style.borderColor = '#d95c5c';
            } else if (options.type === 'success') {
                icon.style.background = '#eaf8f0';
                icon.style.color = '#2e9b62';
                icon.innerHTML = ICONS.check;
                confirmBtn.className = 'btn btn-primary';
                confirmBtn.style = '';
            } else if (options.type === 'prompt') {
                icon.style.background = 'var(--color-primary-light)';
                icon.style.color = 'var(--color-primary)';
                icon.innerHTML = ICONS.edit;
                confirmBtn.className = 'btn btn-primary';
                confirmBtn.style = '';
            } else {
                icon.style.background = 'var(--color-primary-light)';
                icon.style.color = 'var(--color-primary)';
                icon.innerHTML = ICONS.info;
                confirmBtn.className = 'btn btn-primary';
                confirmBtn.style = '';
            }

            const hasMatchLock = Boolean(options.requireMatchText);
            if (options.type === 'prompt' || hasMatchLock) {
                inputWrap.style.display = 'block';
                input.value = options.defaultVal || '';
                input.placeholder = hasMatchLock
                    ? `請輸入「${options.requireMatchText}」以確認`
                    : (options.placeholder || '');
                setTimeout(() => input.focus(), 80);
            } else {
                inputWrap.style.display = 'none';
            }

            confirmBtn.disabled = hasMatchLock;
            input.oninput = hasMatchLock
                ? () => { confirmBtn.disabled = input.value.trim() !== options.requireMatchText; }
                : null;

            cancelBtn.style.display = (options.showCancel === false) ? 'none' : 'inline-flex';
            confirmBtn.textContent = options.confirmText || '確定';
            cancelBtn.textContent = options.cancelText || '取消';

            const cleanup = () => {
                overlay.classList.remove('show');
                setTimeout(() => { overlay.style.display = 'none'; }, 240);
                confirmBtn.onclick = null;
                cancelBtn.onclick = null;
                input.oninput = null;
                confirmBtn.disabled = false;
            };

            cancelBtn.onclick = () => {
                cleanup();
                if (options.onCancel) options.onCancel();
            };

            confirmBtn.onclick = () => {
                const val = (options.type === 'prompt' || hasMatchLock) ? input.value : null;
                cleanup();
                if (options.onConfirm) options.onConfirm(val);
            };

            overlay.style.display = 'flex';
            void overlay.offsetWidth;
            overlay.classList.add('show');
        }
    };

    const AdminToast = {
        show: function (message, type = 'info') {
            let container = document.getElementById('admin-toast-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'admin-toast-container';
                container.className = 'admin-toast-container';
                document.body.appendChild(container);
            }

            const toast = document.createElement('div');
            toast.className = `admin-toast ${type}`;
            const iconSvg = type === 'success' ? ICONS.check : (type === 'error' ? ICONS.alert : ICONS.info);
            toast.innerHTML = `${iconSvg}<span>${escapeHtml(message)}</span>`;
            container.appendChild(toast);

            setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(6px)';
                toast.style.transition = 'all 0.2s ease';
                setTimeout(() => toast.remove(), 220);
            }, 3200);
        }
    };

    // =========================================================
    // 2. Header 與次級導覽列自動注入
    // =========================================================
    function injectNavigation(profile, user) {
        const headerTarget = document.querySelector('header.admin-header');
        if (!headerTarget) return;

        const currentPage = document.body.dataset.page || 'dashboard';
        const subtitle = headerTarget.getAttribute('data-subtitle') || '後台管理中心';
        const isDashboard = currentPage === 'dashboard';
        const displayName = profile?.username || '管理員';
        const avatarUrl = profile?.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.id}`;

        headerTarget.innerHTML = `
            <div class="admin-header-grid">
                <div class="header-left-slot">
                    ${!isDashboard ? `
                        <a href="index.html" class="header-back-btn" title="返回總覽儀表板">
                            ${ICONS.arrowLeft}
                            <span class="back-text">儀表板</span>
                        </a>
                    ` : `
                        <span class="badge badge-primary" style="padding: 4px 10px;">管理員模式</span>
                    `}
                </div>

                <div class="header-center-slot">
                    <a href="index.html" class="admin-brand">
                        <span class="admin-brand-icon">${ICONS.shield}</span>
                        <span class="admin-brand-text">
                            <strong>樂知學 管理中心</strong>
                            <small>${escapeHtml(subtitle)}</small>
                        </span>
                    </a>
                </div>

                <div class="header-right-slot">
                    <div class="admin-user-pill" title="已驗證管理員身分 (${escapeHtml(profile.custom_id || '')})">
                        <img src="${escapeHtml(avatarUrl)}" class="admin-user-avatar" alt="管理員頭像">
                        <span class="admin-user-name">${escapeHtml(displayName)}</span>
                    </div>
                    <button type="button" class="btn-logout-icon" onclick="AdminCore.confirmLogout()" title="安全登出">
                        ${ICONS.logout}
                    </button>
                </div>
            </div>
            <nav class="admin-subnav" aria-label="後台模組導覽">
                <div class="admin-subnav-inner">
                    <a href="index.html" class="subnav-link ${currentPage === 'dashboard' ? 'active' : ''}">${ICONS.home}<span>總覽</span></a>
                    <a href="announcements.html" class="subnav-link ${currentPage === 'announcements' ? 'active' : ''}">${ICONS.bell}<span>公告管理</span></a>
                    <a href="guide.html" class="subnav-link ${currentPage === 'guide' ? 'active' : ''}">${ICONS.doc}<span>官方文獻</span></a>
                    <a href="english.html" class="subnav-link ${currentPage === 'english' ? 'active' : ''}">${ICONS.bookEn}<span>英文教材</span></a>
                    <a href="chinese.html" class="subnav-link ${currentPage === 'chinese' ? 'active' : ''}">${ICONS.bookCn}<span>國文教材</span></a>
                    <a href="catalogs.html" class="subnav-link ${currentPage === 'catalogs' ? 'active' : ''}">${ICONS.folder}<span>下載目錄</span></a>
                    <a href="redeem.html" class="subnav-link ${currentPage === 'redeem' ? 'active' : ''}">${ICONS.key}<span>兌換代碼</span></a>
                </div>
            </nav>
        `;
    }

    function injectLoginHeader() {
        const headerTarget = document.querySelector('header.admin-header');
        if (!headerTarget) return;
        headerTarget.innerHTML = `
            <div class="admin-header-grid">
                <div class="header-left-slot"></div>
                <div class="header-center-slot">
                    <div class="admin-brand">
                        <span class="admin-brand-icon">${ICONS.shield}</span>
                        <span class="admin-brand-text">
                            <strong>樂知學 管理中心</strong>
                            <small>管理員安全驗證閘道</small>
                        </span>
                    </div>
                </div>
                <div class="header-right-slot"></div>
            </div>
        `;
    }

    // =========================================================
    // 3. 單次認證與工作階段安全機制 (快載無感放行)
    // =========================================================
    function ensureAuthMask() {
        let mask = document.getElementById('admin-auth-mask');
        if (!mask && !isLoginPage() && document.body) {
            mask = document.createElement('div');
            mask.id = 'admin-auth-mask';
            mask.className = 'admin-auth-mask';
            mask.setAttribute('role', 'status');
            mask.setAttribute('aria-live', 'polite');
            mask.innerHTML = `<div class="admin-loader-inner" style="display:flex;flex-direction:column;align-items:center;opacity:0;transition:opacity 0.25s ease;">${LOADER_HTML}</div>`;
            document.body.prepend(mask);

            loaderRevealTimer = setTimeout(() => {
                const inner = mask.querySelector('.admin-loader-inner');
                if (inner) {
                    loaderDidShow = true;
                    inner.style.opacity = '1';
                }
            }, LOADER_REVEAL_DELAY_MS);
        }
        return mask;
    }

    function unlockPageMask(forceImmediate = false) {
        if (loaderRevealTimer) {
            clearTimeout(loaderRevealTimer);
            loaderRevealTimer = null;
        }
        document.body.classList.remove('auth-checking');
        const mask = document.getElementById('admin-auth-mask');
        if (!mask) return;

        if (forceImmediate || !loaderDidShow) {
            mask.remove();
            return;
        }

        mask.classList.add('hidden');
        setTimeout(() => { if (mask.parentNode) mask.remove(); }, 460);
    }

    window.addEventListener('pageshow', (e) => {
        if (e.persisted) unlockPageMask(true);
    });

    function clearVerifiedCache() {
        sessionStorage.removeItem(SESSION_CACHE_KEY);
    }

    function saveVerifiedCache(user, profile) {
        try {
            sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({
                userId: user.id,
                user,
                profile
            }));
        } catch (e) {}
    }

    function getVerifiedCache(expectedUserId) {
        try {
            const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.userId === expectedUserId && parsed.profile?.role === 'admin') {
                return parsed;
            }
        } catch (e) {}
        return null;
    }

    async function forceRejectToLogin(reason) {
        clearVerifiedCache();
        const supabase = window.supabaseClient;
        if (supabase) {
            try { await supabase.auth.signOut(); } catch (e) {}
        }
        window.location.replace(`login.html?reason=${encodeURIComponent(reason)}`);
    }

    async function verifyAdminOncePerSession() {
        const supabase = window.supabaseClient;
        if (!supabase) return { ok: false, reason: 'no_client' };

        const { data: { session }, error: sessErr } = await supabase.auth.getSession();
        if (sessErr || !session || !session.user) {
            clearVerifiedCache();
            return { ok: false, reason: 'not_logged_in' };
        }

        const cached = getVerifiedCache(session.user.id);
        if (cached) {
            return { ok: true, user: cached.user, profile: cached.profile, supabase };
        }

        const { data: { user }, error: userErr } = await supabase.auth.getUser();
        if (userErr || !user) {
            clearVerifiedCache();
            return { ok: false, reason: 'invalid_token' };
        }

        const { data: profile, error: profErr } = await supabase
            .from('profiles')
            .select('id, username, custom_id, role, avatar_url')
            .eq('id', user.id)
            .maybeSingle();

        if (profErr || !profile) {
            clearVerifiedCache();
            return { ok: false, reason: 'profile_error' };
        }

        if (profile.role !== 'admin') {
            clearVerifiedCache();
            return { ok: false, reason: 'unauthorized' };
        }

        saveVerifiedCache(user, profile);
        return { ok: true, user, profile, supabase };
    }

    async function bootstrap() {
        applyHeadTagsEarly();
        guardIframeEmbedding();

        if (window.supabaseClient) {
            window.supabaseClient.auth.onAuthStateChange((event) => {
                if (event === 'SIGNED_OUT') {
                    clearVerifiedCache();
                    if (!isLoginPage()) {
                        window.location.replace('login.html?reason=signed_out');
                    }
                }
            });
        }

        if (isLoginPage()) {
            injectLoginHeader();
            const check = await verifyAdminOncePerSession();
            if (check.ok) {
                window.location.replace('index.html');
                return;
            }
            if (check.reason === 'unauthorized' && window.supabaseClient) {
                try { await window.supabaseClient.auth.signOut(); } catch (e) {}
            }
            unlockPageMask(true);
            return;
        }

        ensureAuthMask();
        const check = await verifyAdminOncePerSession();

        if (!check.ok) {
            if (rejectReadyFn) rejectReadyFn(new Error(check.reason));
            await forceRejectToLogin(check.reason);
            return;
        }

        currentSessionData = {
            user: check.user,
            profile: check.profile,
            supabase: check.supabase
        };

        injectNavigation(check.profile, check.user);
        unlockPageMask();

        if (resolveReadyFn) resolveReadyFn(currentSessionData);
    }

    // =========================================================
    // 4. 對外公開 API (AdminCore)
    // =========================================================
    const AdminCore = {
        ready: () => readyPromise,

        verifyWriteAccess: async function () {
            if (currentSessionData) return currentSessionData;
            const check = await verifyAdminOncePerSession();
            if (!check.ok) {
                AdminToast.show('登入狀態已失效，請重新登入', 'error');
                setTimeout(() => forceRejectToLogin(check.reason), 900);
                throw new Error('Unauthorized');
            }
            currentSessionData = check;
            return check;
        },

        uploadMedia: async function (file, folder = 'general') {
            if (!file) throw new Error('未選取圖片檔案');
            if (!file.type.startsWith('image/')) throw new Error('僅支援上傳圖片格式檔案');
            if (file.size > 5 * 1024 * 1024) throw new Error('圖片檔案大小不可超過 5MB');

            const { supabase } = await this.verifyWriteAccess();
            const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
            const safeFolder = String(folder).replace(/[^a-z0-9_-]/gi, '') || 'general';
            const fileName = `${safeFolder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

            const { error: uploadErr } = await supabase.storage
                .from('media')
                .upload(fileName, file, { upsert: false });

            if (uploadErr) throw uploadErr;

            const { data: { publicUrl } } = supabase.storage
                .from('media')
                .getPublicUrl(fileName);

            return publicUrl;
        },

        confirmLogout: function () {
            AdminModal.show({
                type: 'danger',
                title: '登出管理中心',
                desc: '確定要登出目前的管理員帳號嗎？',
                confirmText: '確認登出',
                cancelText: '取消',
                onConfirm: () => forceRejectToLogin('manual_logout')
            });
        },

        generateCode: function (prefix = 'item', rawName = '') {
            const ascii = String(rawName || '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 24);
            const stamp = Date.now().toString(36);
            const rand = Math.random().toString(36).slice(2, 5);
            return ascii ? `${prefix}_${ascii}_${stamp}` : `${prefix}_${stamp}_${rand}`;
        },

        escapeHtml: escapeHtml
    };

    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    window.AdminCore = AdminCore;
    window.AdminModal = AdminModal;
    window.AdminToast = AdminToast;
    window.AdminDraft = AdminDraft;

    document.addEventListener('DOMContentLoaded', bootstrap);
})();