(() => {
  'use strict';

  const ASSET_BASE = 'https://statics-global.igg.com/assets/nc/mh/events/2026/prediction-card/default/prod/assets/';

  ['bg.png', 'icon-close.png'].forEach((f) => {
    const img = new Image();
    img.src = ASSET_BASE + f;
  });

  // Cleanup prior injection (including disconnecting previous MutationObserver!)
  if (typeof window.__mhPcAccountsCleanup === 'function') {
    try { window.__mhPcAccountsCleanup(); } catch (_) {}
  }
  [
    'mh-pc-acc-style',
    'mh-pc-acc-medallion',
    'mh-pc-acc-topbar',
    'mh-pc-acc-modal',
    'mh-pc-acc-edit-modal',
    'mh-pc-acc-import-modal',
    'mh-pc-acc-toast',
  ].forEach((id) => {
    document.querySelectorAll('#' + id).forEach((old) => old.remove());
  });

  let state = {
    accounts: [],
    activeId: null,
    loggedInPlayerId: '',
    isLoggedIn: false,
    busy: false,
  };
  let modalOpen = false;
  let dropdownOpen = false;
  let editingId = null;
  let confirmDeleteId = null;
  let toastTimer = null;

  function supportsAutoPilot() {
    return Boolean(window.__mhHostCapabilities && window.__mhHostCapabilities.autoPilot);
  }

  function post(payload) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(payload);
    }
  }

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function maskEmail(email) {
    const parts = String(email || '').split('@');
    if (parts.length !== 2) return email;
    const u = parts[0];
    const shown = u.length <= 3 ? u : u.slice(0, 3) + '***' + u.slice(-1);
    return shown + '@' + parts[1];
  }

  function copyText(text) {
    const val = String(text || '').trim();
    if (!val) return Promise.resolve(false);
    if (window.AndroidBridge && typeof window.AndroidBridge.copyToClipboard === 'function') {
      try {
        window.AndroidBridge.copyToClipboard(val);
        return Promise.resolve(true);
      } catch (_) {}
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(val).then(() => true).catch(() => fallbackCopy(val));
    }
    return Promise.resolve(fallbackCopy(val));
  }

  function fallbackCopy(val) {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  // --- Styles (100% Native Mythic Heroes Header + Medallion + Parchment Dialog) ---
  const style = document.createElement('style');
  style.id = 'mh-pc-acc-style';
  style.textContent = `
    /* Left Medallion inside .side */
    #mh-pc-acc-medallion {
      position: relative;
      margin-bottom: 0.45rem !important;
      width: 1.55rem;
      height: 1.55rem;
      cursor: pointer;
      transition: filter 0.16s ease, transform 0.12s ease;
      user-select: none;
    }
    #mh-pc-acc-medallion:hover { filter: brightness(1.16); }
    #mh-pc-acc-medallion:active { transform: scale(0.96); }
    #mh-pc-acc-medallion::before { display: none !important; content: none !important; }
    #mh-pc-acc-medallion .mh-med-svg {
      display: block;
      width: 100%;
      height: 100%;
      filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.55));
    }
    #mh-pc-acc-medallion .side-chi-text {
      font-size: 0.22rem;
      font-weight: 600;
      color: #ffe2a2;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
      line-height: 1.15;
    }
    .mh-acc-count-dot {
      position: absolute;
      top: 0.04rem;
      right: 0.06rem;
      min-width: 0.34rem;
      height: 0.34rem;
      padding: 0 0.08rem;
      border-radius: 999px;
      background: linear-gradient(180deg, #f3c458, #b67518);
      border: 0.03rem solid #3e2208;
      color: #261304;
      font: 700 0.2rem/0.28rem 'Segoe UI', system-ui, sans-serif;
      text-align: center;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.6);
      z-index: 4;
      display: none;
    }
    .mh-acc-count-dot.show { display: block; }

    /* Top-right Native Account Bar inside .header-tool-user */
    #mh-pc-acc-topbar {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-right: 8px;
      font: 600 11.5px/1.2 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
      z-index: 40;
      user-select: none;
    }
    .mh-top-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 24px;
      padding: 0 8px;
      background: linear-gradient(180deg, #c9b082 0%, #b1935f 100%);
      border: 1.5px solid #524326;
      border-radius: 4px;
      color: #36240f;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      transition: filter 0.12s ease;
      white-space: nowrap;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.4);
    }
    .mh-top-pill:hover:not(:disabled) { filter: brightness(1.08); }
    .mh-top-pill:disabled { opacity: 0.55; cursor: not-allowed; }
    .mh-top-pill-ico {
      width: 24px;
      padding: 0;
      justify-content: center;
      background: linear-gradient(180deg, #5c4928 0%, #3d2f18 100%);
      border: 1.5px solid #c0a779;
      color: #ffe8b5;
    }
    .mh-top-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #2f8e31;
      border: 1px solid #144315;
      flex: 0 0 auto;
    }
    .mh-top-dot.off { background: #8c6e46; border-color: #4c371c; }
    .mh-top-name {
      max-width: 112px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    @media (max-width: 1120px) {
      #mh-pc-acc-topbar { margin-right: 6px; gap: 3px; }
      .mh-top-pill { height: 22px; padding: 0 7px; font-size: 11px; }
      .mh-top-pill-ico { width: 22px; padding: 0; }
      .mh-top-name { max-width: 86px; }
    }

    /* Native Dropdown Menu */
    .mh-top-menu {
      display: none;
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      left: auto;
      width: 248px;
      background: linear-gradient(180deg, #3b2c19 0%, #24190d 100%);
      border: 1.5px solid #c8a463;
      border-radius: 6px;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.72);
      padding: 6px;
      color: #f8e7c2;
      z-index: 60;
    }
    .mh-top-menu.open { display: block; }
    .mh-top-menu-list {
      max-height: 220px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .mh-top-menu-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: rgba(255, 232, 184, 0.06);
      border: 1px solid transparent;
      border-radius: 4px;
      padding: 6px 8px;
      color: #f8e7c2;
      font: 600 12px/1.2 'Segoe UI', sans-serif;
      cursor: pointer;
      text-align: left;
    }
    .mh-top-menu-item:hover:not(:disabled) {
      background: rgba(235, 190, 108, 0.2);
      border-color: rgba(235, 190, 108, 0.4);
    }
    .mh-top-menu-item.active {
      background: rgba(235, 190, 108, 0.24);
      border-color: #d9ac56;
    }
    .mh-top-menu-item .m-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .mh-top-menu-item .m-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mh-top-menu-item .m-stat {
      font-size: 11px;
      color: #d7be8f;
      font-variant-numeric: tabular-nums;
      flex: 0 0 auto;
    }
    .mh-top-menu-item .m-stat.maxed { color: #7ae07a; }
    .mh-top-menu-sep {
      height: 1px;
      background: rgba(208, 172, 108, 0.28);
      margin: 6px 2px;
    }
    .mh-top-menu-act {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 7px;
      background: transparent;
      border: none;
      border-radius: 4px;
      padding: 6px 8px;
      color: #f3d79e;
      font: 600 12px/1.2 'Segoe UI', sans-serif;
      cursor: pointer;
      text-align: left;
    }
    .mh-top-menu-act:hover { background: rgba(235, 190, 108, 0.16); }
    .mh-top-menu-act.danger { color: #f6a09a; }
    .mh-top-menu-act.danger:hover { background: rgba(185, 45, 38, 0.28); }

    /* Native Top-Center Status Toast (matches bg-date.png ribbon) */
    #mh-pc-acc-toast {
      position: fixed;
      top: 12px;
      left: 50%;
      transform: translate(-50%, -18px);
      opacity: 0;
      pointer-events: none;
      z-index: 2147483646;
      min-width: 280px;
      max-width: min(520px, calc(100vw - 32px));
      padding: 8px 26px;
      text-align: center;
      font: 600 13px/1.35 'Segoe UI', system-ui, sans-serif;
      color: #ffecc2;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
      background: linear-gradient(90deg, rgba(35, 23, 12, 0.15) 0%, rgba(44, 28, 14, 0.94) 14%, rgba(44, 28, 14, 0.94) 86%, rgba(35, 23, 12, 0.15) 100%);
      border-top: 1.5px solid rgba(226, 180, 96, 0.85);
      border-bottom: 1.5px solid rgba(226, 180, 96, 0.85);
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    #mh-pc-acc-toast.show {
      opacity: 1;
      transform: translate(-50%, 0);
    }
    #mh-pc-acc-toast.ok { color: #bbf7bc; border-color: rgba(114, 214, 114, 0.85); }
    #mh-pc-acc-toast.warn { color: #ffe59e; border-color: rgba(242, 189, 77, 0.9); }
    #mh-pc-acc-toast.err { color: #fecaca; border-color: rgba(235, 102, 94, 0.9); }

    /* Native Parchment Accounts Modal */
    .mh-acc-backdrop {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 2147483642;
      background: rgba(12, 8, 5, 0.74);
      align-items: center;
      justify-content: center;
      padding: 16px 46px 16px 16px;
      font: 13px/1.4 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
      color: #2c1a0e;
      box-sizing: border-box;
    }
    .mh-acc-backdrop.open { display: flex; }
    .mh-acc-backdrop * { box-sizing: border-box; }
    .mh-acc-backdrop.sub { z-index: 2147483645; background: rgba(12, 8, 5, 0.62); }

    .mh-acc-shell {
      position: relative;
      width: min(760px, 100%);
      max-height: calc(100dvh - 36px);
      display: flex;
      flex-direction: column;
      filter: drop-shadow(0 18px 42px rgba(0, 0, 0, 0.72));
    }
    .mh-acc-shell.narrow { width: min(440px, 100%); }
    .mh-acc-frame {
      position: relative;
      display: flex;
      flex-direction: column;
      max-height: calc(100dvh - 36px);
      padding: 20px 24px 18px;
      background: #f5ebdc;
      clip-path: polygon(
        14px 0, calc(100% - 14px) 0,
        100% 14px, 100% calc(100% - 14px),
        calc(100% - 14px) 100%, 14px 100%,
        0 calc(100% - 14px), 0 14px
      );
      box-shadow: inset 0 0 0 2px #c8a26a, inset 0 0 24px rgba(138, 95, 42, 0.22);
    }
    .mh-acc-frame::before {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      border-style: solid;
      border-width: 34px;
      border-image: url("${ASSET_BASE}bg.png") 68 fill;
      border-image-repeat: stretch;
    }
    .mh-acc-inner {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      gap: 12px;
      overflow-y: auto;
      padding-right: 2px;
    }
    .mh-acc-close {
      position: absolute;
      top: 4px;
      right: -38px;
      width: 32px;
      height: 36px;
      border: none;
      background:
        url("${ASSET_BASE}icon-close.png") center / contain no-repeat,
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M6 6L26 26M26 6L6 26' stroke='%23f2ca66' stroke-width='5' stroke-linecap='round'/%3E%3C/svg%3E") center / 22px 22px no-repeat;
      cursor: pointer;
      transition: transform 0.14s ease, filter 0.14s ease;
      padding: 0;
      z-index: 5;
    }
    .mh-acc-close:hover { transform: scale(1.08); filter: brightness(1.18); }

    .mh-acc-head {
      text-align: center;
      padding-bottom: 8px;
      border-bottom: 1px solid rgba(139, 98, 52, 0.28);
    }
    .mh-acc-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #2b180b;
    }
    .mh-acc-sub {
      margin-top: 2px;
      font-size: 12px;
      color: #7c5c3a;
    }

    .mh-acc-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: linear-gradient(180deg, #eed7b5 0%, #e4c69a 100%);
      border: 1px solid rgba(154, 108, 49, 0.45);
      border-radius: 8px;
      padding: 8px 10px;
    }
    .mh-acc-toolbar-left, .mh-acc-toolbar-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }

    .mh-acc-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      max-height: min(470px, calc(100dvh - 220px));
      overflow-y: auto;
      padding: 2px;
    }
    .mh-acc-grid::-webkit-scrollbar { width: 6px; }
    .mh-acc-grid::-webkit-scrollbar-thumb { background: rgba(139, 98, 52, 0.45); border-radius: 3px; }

    .mh-acc-card {
      position: relative;
      background: linear-gradient(180deg, #fff8ec 0%, #f4e2c7 100%);
      border: 1px solid rgba(154, 108, 49, 0.45);
      border-radius: 8px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .mh-acc-card.active {
      border-color: #b87918;
      box-shadow: 0 0 0 1.5px rgba(212, 150, 44, 0.55), 0 3px 10px rgba(138, 90, 20, 0.16);
    }
    .mh-acc-card.maxed {
      border-color: rgba(45, 138, 45, 0.55);
    }
    .mh-acc-card.inactive {
      opacity: 0.66;
      background: linear-gradient(180deg, #f2ebe0 0%, #e5d8c5 100%);
      border-color: rgba(130, 112, 88, 0.45);
    }
    .mh-top-menu-item.inactive {
      opacity: 0.58;
    }
    .mh-acc-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mh-acc-card-name {
      font-size: 14px;
      font-weight: 700;
      color: #2b180b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mh-acc-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      white-space: nowrap;
      background: rgba(139, 98, 52, 0.14);
      color: #6b4e30;
    }
    .mh-acc-badge.active { background: rgba(212, 150, 44, 0.26); color: #7c4b07; }
    .mh-acc-badge.maxed { background: rgba(45, 138, 45, 0.18); color: #1f6b21; }
    .mh-acc-badge.main { background: linear-gradient(180deg, #f8d474, #dba034); color: #2d1604; border: 1px solid #9c6410; }
    .mh-acc-badge.paused { background: rgba(110, 96, 78, 0.22); color: #4a3b2b; border: 1px solid rgba(110, 96, 78, 0.4); }
    .mh-acc-badges { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; }
    .mh-acc-ico-btn.crown { color: #8c5c12; }
    .mh-acc-ico-btn.crown.is-main { background: linear-gradient(180deg, #f7d270, #d8982a); border-color: #8f580a; color: #2b1504; }
    .mh-acc-ico-btn.pause { color: #6a4d2a; font-size: 12px; }
    .mh-acc-ico-btn.pause.is-paused { background: linear-gradient(180deg, #d7cab8, #bfb09a); border-color: #7c6b54; color: #2a2015; }
    .mh-acc-ico-btn.prio { width: 24px; font-size: 10px; font-weight: 700; color: #6e450b; }
    .mh-field-check {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 600;
      color: #3a2210;
      cursor: pointer;
      user-select: none;
    }
    .mh-field-check input { width: 16px; height: 16px; accent-color: #c7861e; cursor: pointer; margin: 0; }

    .mh-acc-card-email {
      font-size: 11.5px;
      color: #7d6042;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mh-acc-stats {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11.5px;
      color: #4b3119;
      font-variant-numeric: tabular-nums;
    }
    .mh-acc-chip {
      background: rgba(255, 253, 248, 0.78);
      border: 1px solid rgba(164, 120, 64, 0.35);
      border-radius: 5px;
      padding: 1px 6px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: inherit;
      font-size: inherit;
      font-family: inherit;
    }
    .mh-acc-chip.copyable {
      cursor: pointer;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }
    .mh-acc-chip.copyable:hover {
      background: #fff2d6;
      border-color: #9e6318;
      color: #241307;
    }
    .mh-acc-chip.done { color: #1f6b21; border-color: rgba(45, 138, 45, 0.42); }
    .mh-acc-chip.rec-full { color: #9c241d; border-color: rgba(186, 52, 44, 0.45); background: #fceceb; }
    .mh-acc-card-btns {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 2px;
    }
    .mh-acc-card-btns .btn-main { flex: 1; }
    .mh-acc-ico-btn {
      width: 30px;
      height: 30px;
      padding: 0;
      border-radius: 6px;
      border: 1px solid #b58d58;
      background: #f4e2c6;
      color: #4f3318;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .mh-acc-ico-btn:hover:not(:disabled) { background: #e8cda3; }
    .mh-acc-ico-btn.del:hover:not(:disabled) { background: #f8d4d2; border-color: #c2423a; color: #9c241d; }
    .mh-acc-ico-btn.confirm-del {
      width: auto;
      padding: 0 8px;
      background: #c43c35;
      border-color: #8f221d;
      color: #fff;
      font: 700 11px 'Segoe UI', sans-serif;
    }

    .mh-acc-empty {
      grid-column: 1 / -1;
      text-align: center;
      padding: 26px 18px;
      background: #fff7ea;
      border: 1px dashed rgba(154, 108, 49, 0.48);
      border-radius: 8px;
      color: #5f4226;
      font-size: 13px;
      line-height: 1.55;
    }
    .mh-acc-empty b { color: #2b180b; }

    .mh-acc-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 11.5px;
      color: #7d6042;
      padding-top: 6px;
      border-top: 1px solid rgba(139, 98, 52, 0.24);
    }

    /* Form Fields inside Parchment Sub-Modals */
    .mh-field { display: flex; flex-direction: column; gap: 4px; }
    .mh-field label { font-size: 12px; font-weight: 700; color: #3a2210; }
    .mh-field input, .mh-field textarea {
      width: 100%;
      border: 1px solid #b8915c;
      border-radius: 6px;
      background: #fffdf8;
      color: #241307;
      padding: 8px 10px;
      font: 13px 'Segoe UI', system-ui, sans-serif;
    }
    .mh-field textarea {
      min-height: 120px;
      resize: vertical;
      font-family: Consolas, monospace;
      font-size: 12px;
    }
    .mh-field input:focus, .mh-field textarea:focus {
      outline: none;
      border-color: #9e6318;
      box-shadow: 0 0 0 2px rgba(204, 142, 42, 0.22);
    }
    .mh-form-err {
      display: none;
      color: #9e261f;
      background: rgba(210, 68, 58, 0.12);
      border: 1px solid rgba(186, 52, 44, 0.36);
      border-radius: 6px;
      padding: 6px 9px;
      font-size: 12px;
      font-weight: 600;
    }
    .mh-form-err.show { display: block; }
    .mh-form-btns {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 4px;
    }

    /* Shared Beveled Buttons (fallback if loaded standalone) */
    .mh-abtn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border-radius: 7px;
      padding: 7px 13px;
      font: 700 12.5px/1.2 'Segoe UI', system-ui, sans-serif;
      cursor: pointer;
      transition: filter 0.12s ease, transform 0.08s ease;
      white-space: nowrap;
    }
    .mh-abtn:hover:not(:disabled) { filter: brightness(1.07); }
    .mh-abtn:active:not(:disabled) { transform: scale(0.98); }
    .mh-abtn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mh-abtn-gold {
      background: linear-gradient(180deg, #f4c864 0%, #d4962c 55%, #b17316 100%);
      border: 1px solid #8a560b;
      box-shadow: inset 0 1px 0 rgba(255, 248, 214, 0.55), 0 2px 5px rgba(82, 49, 8, 0.25);
      color: #2b1605;
    }
    .mh-abtn-emerald {
      background: linear-gradient(180deg, #52bc4c 0%, #2f8c2f 55%, #1f6b21 100%);
      border: 1px solid #d5b262;
      color: #fff;
      text-shadow: 0 1px 2px rgba(10, 44, 10, 0.8);
    }
    .mh-abtn-parchment {
      background: linear-gradient(180deg, #f5e4c8 0%, #e1c294 100%);
      border: 1px solid #aa824d;
      color: #3a2311;
    }
    .mh-abtn-danger {
      background: linear-gradient(180deg, #f5d8d5 0%, #e8bcb8 100%);
      border: 1px solid #c46d66;
      color: #7d1d17;
    }

    @media (max-height: 640px) {
      .mh-acc-backdrop { padding: 8px 42px 8px 10px; }
      .mh-acc-shell, .mh-acc-frame { max-height: calc(100dvh - 16px); }
      .mh-acc-frame { padding: 12px 18px 12px; }
      .mh-acc-inner { gap: 8px; }
      .mh-acc-title { font-size: 17px; }
      .mh-acc-grid { max-height: 300px; }
    }

    @media (max-height: 520px) {
      .mh-acc-backdrop { padding: 4px 6px; }
      .mh-acc-shell, .mh-acc-frame { max-height: calc(100dvh - 8px); }
      .mh-acc-frame { padding: 8px 12px 8px; }
      .mh-acc-close { top: 6px; right: 8px; width: 28px; height: 28px; }
      .mh-acc-inner { gap: 6px; -webkit-overflow-scrolling: touch; }
      .mh-acc-head { padding: 0 32px 4px; }
      .mh-acc-title { font-size: 15px; }
      .mh-acc-sub { font-size: 11px; }
      .mh-acc-toolbar { padding: 5px 8px; gap: 6px; }
      .mh-acc-grid { max-height: none; overflow-y: visible; gap: 7px; }
      .mh-acc-card { padding: 7px 9px; gap: 4px; }
      .mh-acc-footer { display: none; }
      .mh-field input, .mh-field textarea { padding: 6px 8px; font-size: 12.5px; }
      .mh-field textarea { min-height: 82px; }
    }

    /* Hide redundant in-page header bar on Android (native top bar already shows account chips) */
    body.mh-android #mh-pc-acc-topbar {
      display: none !important;
    }

    @media (max-width: 720px) {
      .mh-top-menu {
        position: fixed;
        top: 44px;
        left: 8px;
        right: 8px;
        min-width: 0;
        max-width: calc(100vw - 16px);
      }
    }

    @media (max-width: 560px) {
      .mh-acc-backdrop { padding: 6px; }
      .mh-acc-shell, .mh-acc-frame { max-height: calc(100dvh - 12px); width: 100%; }
      .mh-acc-frame { padding: 12px 11px 10px; }
      .mh-acc-close { top: 6px; right: 8px; width: 28px; height: 28px; }
      .mh-acc-inner { gap: 8px; -webkit-overflow-scrolling: touch; }
      .mh-acc-head { padding: 0 32px 6px; }
      .mh-acc-title { font-size: 17px; }
      .mh-acc-toolbar { padding: 7px 8px; gap: 6px; }
      .mh-acc-toolbar .mh-abtn { padding: 6px 10px; font-size: 12px; }
      .mh-acc-grid { grid-template-columns: 1fr; max-height: none; overflow-y: visible; gap: 8px; }
      .mh-acc-footer { flex-direction: column; text-align: center; gap: 3px; }
    }
  `;
  document.head.appendChild(style);

  // --- 1. Native Left Medallion (Аккаунты) ---
  const accMedallion = document.createElement('div');
  accMedallion.id = 'mh-pc-acc-medallion';
  accMedallion.className = 'side-chi';
  accMedallion.title = 'Мои аккаунты — переключение в 1 клик';
  accMedallion.innerHTML = `
    <svg class="mh-med-svg" viewBox="0 0 155 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="mhAccBg" cx="50%" cy="38%" r="60%">
          <stop offset="0%" stop-color="#5a3818"/>
          <stop offset="68%" stop-color="#2c190a"/>
          <stop offset="100%" stop-color="#190d05"/>
        </radialGradient>
        <linearGradient id="mhAccRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fff0b8"/>
          <stop offset="32%" stop-color="#e5ae4a"/>
          <stop offset="68%" stop-color="#9e641d"/>
          <stop offset="100%" stop-color="#f3ca6e"/>
        </linearGradient>
        <linearGradient id="mhAccGold" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stop-color="#fff4c4"/>
          <stop offset="48%" stop-color="#f2bf52"/>
          <stop offset="100%" stop-color="#b77219"/>
        </linearGradient>
      </defs>
      <circle cx="77.5" cy="77.5" r="72" fill="url(#mhAccBg)" stroke="url(#mhAccRim)" stroke-width="7"/>
      <circle cx="77.5" cy="77.5" r="61" fill="none" stroke="#c78e35" stroke-width="2" stroke-opacity="0.72"/>
      <circle cx="77.5" cy="77.5" r="56" fill="none" stroke="#ffe5a3" stroke-width="1" stroke-opacity="0.35"/>
      <!-- Secondary Summoner Silhouette -->
      <circle cx="101" cy="59" r="11" fill="#b97b24" stroke="#f7d582" stroke-width="2"/>
      <path d="M84 95 C84 82, 92 75, 101 75 C110 75, 118 82, 118 95 Z" fill="#b97b24" stroke="#f7d582" stroke-width="2"/>
      <!-- Primary Summoner Emblem + Crown -->
      <path d="M55 46 L60 36 L68 43 L76 36 L81 46 Z" fill="url(#mhAccGold)"/>
      <circle cx="68" cy="59" r="14.5" fill="url(#mhAccGold)" stroke="#5c340b" stroke-width="2"/>
      <path d="M42 103 C42 84, 53 76, 68 76 C83 76, 94 84, 94 103 Z" fill="url(#mhAccGold)" stroke="#5c340b" stroke-width="2"/>
    </svg>
    <span id="mh-acc-med-count" class="mh-acc-count-dot">0</span>
    <div class="side-chi-text">Аккаунты</div>
  `;

  // --- 2. Top-Right Native Header Account Switcher ---
  const topBar = document.createElement('div');
  topBar.id = 'mh-pc-acc-topbar';
  topBar.innerHTML = `
    <button type="button" id="mh-top-acc-btn" class="mh-top-pill" title="Быстрое переключение аккаунта">
      <span id="mh-top-dot" class="mh-top-dot off"></span>
      <span id="mh-top-name" class="mh-top-name">Аккаунты</span>
      <svg width="9" height="9" viewBox="0 0 12 12" fill="currentColor"><path d="M2.2 4.2L6 8.2l3.8-4H2.2z"/></svg>
    </button>
    <button type="button" id="mh-top-next-btn" class="mh-top-pill mh-top-pill-ico" style="display:none;" title="Следующий аккаунт" aria-label="Следующий аккаунт">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
    </button>
    <div id="mh-top-menu" class="mh-top-menu">
      <div id="mh-top-menu-list" class="mh-top-menu-list"></div>
      <div class="mh-top-menu-sep"></div>
      <button type="button" id="mh-top-act-manage" class="mh-top-menu-act">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span>Управление аккаунтами</span>
      </button>
      <button type="button" id="mh-top-act-add" class="mh-top-menu-act">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>Добавить аккаунт</span>
      </button>
      <button type="button" id="mh-top-act-logout" class="mh-top-menu-act danger" style="display:none;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        <span>Выйти из аккаунта</span>
      </button>
    </div>
  `;

  // --- 3. Native Top-Center Status Toast ---
  const toastEl = document.createElement('div');
  toastEl.id = 'mh-pc-acc-toast';
  document.body.appendChild(toastEl);

  // --- 4. Native Parchment Accounts Modal ---
  const accModal = document.createElement('div');
  accModal.id = 'mh-pc-acc-modal';
  accModal.className = 'mh-acc-backdrop';
  accModal.innerHTML = `
    <div class="mh-acc-shell" role="dialog" aria-modal="true" aria-label="Мои аккаунты">
      <button type="button" id="mh-acc-close" class="mh-acc-close" title="Закрыть"></button>
      <div class="mh-acc-frame">
        <div class="mh-acc-inner">
          <div class="mh-acc-head">
            <h2 class="mh-acc-title">Мои аккаунты</h2>
            <div id="mh-acc-summary" class="mh-acc-sub">Переключение между аккаунтами в один клик</div>
          </div>

          <div class="mh-acc-toolbar">
            <div class="mh-acc-toolbar-left">
              <button type="button" id="mh-acc-next" class="mh-abtn mh-abtn-gold">Следующий аккаунт</button>
              <button type="button" id="mh-acc-add" class="mh-abtn mh-abtn-parchment">Добавить аккаунт</button>
              <button type="button" id="mh-acc-import" class="mh-abtn mh-abtn-parchment">Загрузить списком</button>
            </div>
            <div class="mh-acc-toolbar-right">
              <button type="button" id="mh-acc-logout" class="mh-abtn mh-abtn-danger" style="display:none;">Выйти из аккаунта</button>
            </div>
          </div>

          <div id="mh-acc-grid" class="mh-acc-grid"></div>

          <div class="mh-acc-footer">
            <span id="mh-acc-footer-sec">Пароли хранятся локально в зашифрованном виде</span>
            <span id="mh-acc-footer-status"></span>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(accModal);

  // --- 5. Add / Edit Account Parchment Sub-Modal ---
  const editModal = document.createElement('div');
  editModal.id = 'mh-pc-acc-edit-modal';
  editModal.className = 'mh-acc-backdrop sub';
  editModal.innerHTML = `
    <div class="mh-acc-shell narrow" role="dialog" aria-modal="true">
      <button type="button" id="mh-edit-close" class="mh-acc-close" title="Закрыть"></button>
      <div class="mh-acc-frame">
        <div class="mh-acc-inner">
          <div class="mh-acc-head">
            <h2 id="mh-edit-title" class="mh-acc-title">Добавить аккаунт</h2>
            <div class="mh-acc-sub">Данные для входа через IGG Passport</div>
          </div>
          <div id="mh-edit-err" class="mh-form-err"></div>
          <div class="mh-field">
            <label for="mh-inp-label">Название (как удобно вам)</label>
            <input id="mh-inp-label" type="text" placeholder="Например: Основа или Твинк 1" />
          </div>
          <div class="mh-field">
            <label for="mh-inp-email">Почта (Email от IGG)</label>
            <input id="mh-inp-email" type="email" placeholder="example@gmail.com" />
          </div>
          <div class="mh-field">
            <label for="mh-inp-pass">Пароль</label>
            <input id="mh-inp-pass" type="password" placeholder="Пароль от аккаунта" />
          </div>
          <div class="mh-field">
            <label for="mh-inp-pid">ID события (необязательно)</label>
            <input id="mh-inp-pid" type="text" placeholder="Например: 12345 (подтянется сам после входа)" />
          </div>
          <div class="mh-field">
            <label for="mh-inp-srv">Сервер для автовыбора (если на акке несколько)</label>
            <input id="mh-inp-srv" type="text" placeholder="Например: S11 или 11 (запомнится сам после входа)" />
          </div>
          <div class="mh-field">
            <label for="mh-inp-igg">IGG ID для автовыбора (если на почте несколько)</label>
            <input id="mh-inp-igg" type="text" placeholder="Например: 1245564415 (запомнится сам после входа)" />
          </div>
          <label id="mh-inp-main-wrap" class="mh-field-check">
            <input id="mh-inp-main" type="checkbox" />
            <span>👑 Основной аккаунт (получает карты и Таро — можно несколько)</span>
          </label>
          <label id="mh-inp-inactive-wrap" class="mh-field-check">
            <input id="mh-inp-inactive" type="checkbox" />
            <span>⏸ Инактив / Пауза (временно пропустить в автопилоте)</span>
          </label>
          <div class="mh-form-btns">
            <button type="button" id="mh-edit-save" class="mh-abtn mh-abtn-emerald">Сохранить</button>
            <button type="button" id="mh-edit-cancel" class="mh-abtn mh-abtn-parchment">Отмена</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(editModal);

  // --- 6. Bulk Import Parchment Sub-Modal ---
  const importModal = document.createElement('div');
  importModal.id = 'mh-pc-acc-import-modal';
  importModal.className = 'mh-acc-backdrop sub';
  importModal.innerHTML = `
    <div class="mh-acc-shell narrow" role="dialog" aria-modal="true">
      <button type="button" id="mh-imp-close" class="mh-acc-close" title="Закрыть"></button>
      <div class="mh-acc-frame">
        <div class="mh-acc-inner">
          <div class="mh-acc-head">
            <h2 class="mh-acc-title">Загрузить списком</h2>
            <div class="mh-acc-sub">По одному аккаунту в каждой строке</div>
          </div>
          <div id="mh-imp-err" class="mh-form-err"></div>
          <div class="mh-field">
            <label for="mh-inp-bulk">Формат: email:пароль или Имя:email:пароль</label>
            <textarea id="mh-inp-bulk" placeholder="Твинк 1:acc1@gmail.com:Pass123&#10;acc2@gmail.com:Pass456"></textarea>
          </div>
          <div class="mh-form-btns">
            <button type="button" id="mh-imp-do" class="mh-abtn mh-abtn-gold">Добавить список</button>
            <button type="button" id="mh-imp-cancel" class="mh-abtn mh-abtn-parchment">Отмена</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(importModal);

  // --- Mount Native Anchors (.side & .header-tool-user) ---
  function hookNativeLogout() {
    const nativeLogout = document.querySelector('.header-tool .btn-logout');
    if (nativeLogout && !nativeLogout.dataset.mhHooked) {
      nativeLogout.dataset.mhHooked = '1';
      nativeLogout.title = 'Выйти из аккаунта';
      nativeLogout.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          if (!state.busy) post({ type: 'LOGOUT' });
        },
        true
      );
    }
  }

  function isVueReady() {
    return Boolean(document.querySelector('#app')?.__vue__);
  }

  if (window.__mhIsAndroid) {
    document.body.classList.add('mh-android');
  }

  function mountAnchors(allowWithoutVue = false) {
    if (!allowWithoutVue && !isVueReady()) return false;
    if (!accMedallion.isConnected) {
      const side = document.querySelector('.event-body .side');
      if (side) side.appendChild(accMedallion);
    }
    if (!window.__mhIsAndroid && !topBar.isConnected) {
      const headerUser = document.querySelector('.header-tool-user');
      if (headerUser) headerUser.insertBefore(topBar, headerUser.firstChild);
    }
    hookNativeLogout();
    return Boolean(accMedallion.isConnected && (window.__mhIsAndroid || topBar.isConnected));
  }

  let mountTimer = null;
  let anchorObserver = null;
  let anchorScheduled = false;

  function startAnchorObserver() {
    if (anchorObserver) return;
    const appRoot = document.getElementById('app');
    if (!appRoot) return;
    anchorObserver = new MutationObserver(() => {
      if (anchorScheduled) return;
      anchorScheduled = true;
      requestAnimationFrame(() => {
        anchorScheduled = false;
        mountAnchors(true);
      });
    });
    anchorObserver.observe(appRoot, { childList: true, subtree: true });
  }

  if (mountAnchors(false)) {
    startAnchorObserver();
  } else {
    let tries = 0;
    mountTimer = setInterval(() => {
      tries++;
      if (mountAnchors(tries >= 16) || tries > 50) {
        clearInterval(mountTimer);
        mountTimer = null;
        startAnchorObserver();
      }
    }, 250);
  }

  window.__mhPcAccountsCleanup = () => {
    if (mountTimer) { clearInterval(mountTimer); mountTimer = null; }
    if (anchorObserver) { anchorObserver.disconnect(); anchorObserver = null; }
    clearTimeout(toastTimer);
  };

  // --- DOM Refs (scoped to component roots so they NEVER fail if detached on Android or before Vue mounts) ---
  const $medCount = accMedallion.querySelector('#mh-acc-med-count');
  const $topBtn = topBar.querySelector('#mh-top-acc-btn');
  const $topDot = topBar.querySelector('#mh-top-dot');
  const $topName = topBar.querySelector('#mh-top-name');
  const $topNext = topBar.querySelector('#mh-top-next-btn');
  const $topMenu = topBar.querySelector('#mh-top-menu');
  const $topMenuList = topBar.querySelector('#mh-top-menu-list');
  const $topActManage = topBar.querySelector('#mh-top-act-manage');
  const $topActAdd = topBar.querySelector('#mh-top-act-add');
  const $topActLogout = topBar.querySelector('#mh-top-act-logout');

  const $summary = accModal.querySelector('#mh-acc-summary');
  const $grid = accModal.querySelector('#mh-acc-grid');
  const $btnNext = accModal.querySelector('#mh-acc-next');
  const $btnLogout = accModal.querySelector('#mh-acc-logout');
  const $footerStatus = accModal.querySelector('#mh-acc-footer-status');

  const $editTitle = editModal.querySelector('#mh-edit-title');
  const $editErr = editModal.querySelector('#mh-edit-err');
  const $inpLabel = editModal.querySelector('#mh-inp-label');
  const $inpEmail = editModal.querySelector('#mh-inp-email');
  const $inpPass = editModal.querySelector('#mh-inp-pass');
  const $inpPid = editModal.querySelector('#mh-inp-pid');
  const $inpSrv = editModal.querySelector('#mh-inp-srv');
  const $inpIgg = editModal.querySelector('#mh-inp-igg');
  const $inpMain = editModal.querySelector('#mh-inp-main');
  const $inpMainWrap = editModal.querySelector('#mh-inp-main-wrap');
  const $inpInactive = editModal.querySelector('#mh-inp-inactive');
  const $inpInactiveWrap = editModal.querySelector('#mh-inp-inactive-wrap');

  const $impErr = importModal.querySelector('#mh-imp-err');
  const $inpBulk = importModal.querySelector('#mh-inp-bulk');

  function showToast(text, kind = '', sticky = false) {
    if (!text) return;
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.className = 'show' + (kind ? ' ' + kind : '');
    if ($footerStatus) $footerStatus.textContent = text;
    if (!sticky) {
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
      }, 3600);
    }
  }

  function setModalOpen(open) {
    modalOpen = Boolean(open);
    confirmDeleteId = null;
    if (modalOpen && window.__mhAuto && typeof window.__mhAuto.close === 'function') {
      try { window.__mhAuto.close(); } catch (_) {}
    }
    accModal.classList.toggle('open', modalOpen);
    if (modalOpen) {
      dropdownOpen = false;
      $topMenu.classList.remove('open');
      render();
    }
  }

  function openEditModal(acc) {
    editingId = acc ? acc.id : null;
    $editTitle.textContent = acc ? 'Редактировать аккаунт' : 'Добавить аккаунт';
    $inpLabel.value = acc ? (acc.label || '') : '';
    $inpEmail.value = acc ? (acc.email || '') : '';
    $inpPass.value = '';
    $inpPass.placeholder = acc ? 'Оставьте пустым, чтобы не менять пароль' : 'Пароль от аккаунта';
    if ($inpPid) $inpPid.value = acc ? (acc.playerId || '') : '';
    if ($inpSrv) $inpSrv.value = acc && acc.serverId ? ('S' + String(acc.serverId).replace(/^s/i, '')) : '';
    if ($inpIgg) $inpIgg.value = acc ? (acc.iggId || '') : '';
    if ($inpMain) $inpMain.checked = Boolean(acc && acc.isMain);
    if ($inpMainWrap) $inpMainWrap.style.display = supportsAutoPilot() ? 'flex' : 'none';
    if ($inpInactive) $inpInactive.checked = Boolean(acc && acc.isInactive);
    if ($inpInactiveWrap) $inpInactiveWrap.style.display = supportsAutoPilot() ? 'flex' : 'none';
    $editErr.classList.remove('show');
    dropdownOpen = false;
    $topMenu.classList.remove('open');
    editModal.classList.add('open');
    setTimeout(() => $inpLabel.focus(), 40);
  }

  function openImportModal() {
    $inpBulk.value = '';
    $impErr.classList.remove('show');
    importModal.classList.add('open');
    setTimeout(() => $inpBulk.focus(), 40);
  }

  function render() {
    const accs = state.accounts || [];
    const activeAcc = accs.find((a) => a.id === state.activeId) || null;
    const isLogged = Boolean(state.isLoggedIn || activeAcc);
    const doneCount = accs.filter((a) => a.sendLimit > 0 && a.sent >= a.sendLimit).length;
    const pausedCount = accs.filter((a) => Boolean(a.isInactive)).length;
    const allMains = accs
      .filter((a) => Boolean(a.isMain))
      .sort((a, b) => (Number(a.mainPriority || 999) - Number(b.mainPriority || 999)));
    const mainPrioMap = new Map();
    allMains.forEach((m, idx) => mainPrioMap.set(m.id, idx + 1));
    const multiMain = allMains.length > 1;

    // Left medallion badge
    $medCount.textContent = String(accs.length);
    $medCount.classList.toggle('show', accs.length > 0);

    // Top-right native account bar
    $topDot.classList.toggle('off', !isLogged);
    if (activeAcc) {
      const mTag = activeAcc.isMain ? (multiMain ? `👑#${mainPrioMap.get(activeAcc.id)} ` : '👑 ') : '';
      const pTag = activeAcc.isInactive ? '⏸ ' : '';
      $topName.textContent = pTag + mTag + (activeAcc.label || activeAcc.email);
    } else if (state.isLoggedIn && state.loggedInPlayerId) {
      $topName.textContent = `ID ${state.loggedInPlayerId}`;
    } else if (accs.length > 0) {
      $topName.textContent = `Аккаунты (${accs.length})`;
    } else {
      $topName.textContent = 'Аккаунты';
    }

    $topBtn.disabled = state.busy;
    $topNext.style.display = accs.length >= 2 ? 'inline-flex' : 'none';
    $topNext.disabled = state.busy;
    $topActLogout.style.display = isLogged ? 'flex' : 'none';

    // Top quick dropdown items
    if (accs.length === 0) {
      $topMenuList.innerHTML = `<div style="padding:8px;text-align:center;font-size:11.5px;color:#cbb286;">Нет сохранённых аккаунтов</div>`;
    } else {
      $topMenuList.innerHTML = accs.map((a) => {
        const isAct = a.id === state.activeId;
        const isMax = a.sendLimit > 0 && a.sent >= a.sendLimit;
        const isPaused = Boolean(a.isInactive);
        const stat = isPaused ? 'пауза' : (a.sendLimit ? `${a.sent}/${a.sendLimit}` : '');
        const mTag = a.isMain ? (multiMain ? `👑#${mainPrioMap.get(a.id)} ` : '👑 ') : '';
        return `
          <button type="button" class="mh-top-menu-item ${isAct ? 'active' : ''} ${isPaused ? 'inactive' : ''}" data-quick-login="${esc(a.id)}" ${state.busy ? 'disabled' : ''}>
            <span class="m-left">
              <span class="mh-top-dot ${isAct ? '' : 'off'}"></span>
              <span class="m-label">${isPaused ? '⏸ ' : ''}${mTag}${esc(a.label || a.email)}</span>
            </span>
            <span class="m-stat ${isMax && !isPaused ? 'maxed' : ''}">${!isPaused && isMax ? '15/15' : esc(stat)}</span>
          </button>`;
      }).join('');
    }

    // Modal header & toolbar
    const pauseSummary = pausedCount > 0 ? ` · На паузе: ${pausedCount}` : '';
    const mainSummary = allMains.length > 1 ? ` · Основ: ${allMains.length}` : '';
    $summary.textContent = accs.length > 0
      ? `Сохранено: ${accs.length}${mainSummary} · Завершено сегодня (15/15): ${doneCount}${pauseSummary}`
      : 'Добавьте аккаунты, чтобы переключаться между ними в один клик';
    $btnNext.disabled = state.busy || accs.length === 0;
    $btnLogout.style.display = isLogged ? 'inline-flex' : 'none';
    $btnLogout.disabled = state.busy;

    // Modal account cards grid
    if (accs.length === 0) {
      const storageNote = window.__mhIsAndroid
        ? 'Все пароли хранятся локально только на вашем устройстве.'
        : 'Все пароли шифруются средствами Windows и хранятся только на вашем компьютере.';
      $grid.innerHTML = `
        <div class="mh-acc-empty">
          <b>Список аккаунтов пока пуст</b><br/>
          Нажмите <b>«Добавить аккаунт»</b> или <b>«Загрузить списком»</b>, чтобы сохранить почту и пароль от IGG Passport и переключаться между аккаунтами в 1 клик.<br/><br/>
          ${storageNote}
        </div>`;
      return;
    }

    $grid.innerHTML = accs.map((a) => {
      const isAct = a.id === state.activeId;
      const isMax = a.sendLimit > 0 && a.sent >= a.sendLimit;
      const isPaused = Boolean(a.isInactive);
      const prio = mainPrioMap.get(a.id) || 0;
      const cardCls = 'mh-acc-card' + (isAct ? ' active' : '') + (isMax ? ' maxed' : '') + (isPaused ? ' inactive' : '');
      const badgeCls = isAct ? 'mh-acc-badge active' : (isMax ? 'mh-acc-badge maxed' : 'mh-acc-badge');
      const badgeTxt = isAct ? 'Активен' : (isMax ? 'Готово 15/15' : 'Ожидает');

      const chips = [];
      if (a.playerId) {
        chips.push(
          `<button type="button" class="mh-acc-chip copyable" data-act="copy-id" data-pid="${esc(a.playerId)}" title="Нажмите, чтобы скопировать ID">` +
            `<span>ID ${esc(a.playerId)}${a.serverId ? ' · S' + esc(a.serverId) : ''}</span>` +
            `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>` +
          `</button>`
        );
      }
      if (typeof a.sent === 'number' && a.sendLimit) {
        chips.push(`<span class="mh-acc-chip ${isMax ? 'done' : ''}">Отправлено: ${a.sent}/${a.sendLimit}</span>`);
      }
      const recLim = Number(a.receiveLimit || 15);
      const recVal = typeof a.received === 'number' ? a.received : 0;
      const isRecFull = recLim > 0 && recVal >= recLim;
      chips.push(`<span class="mh-acc-chip ${isRecFull ? 'rec-full' : ''}" title="Принято карт сегодня">Принято: ${recVal}/${recLim}</span>`);
      if (typeof a.cards === 'number' && a.playerId) {
        chips.push(`<span class="mh-acc-chip">Карт: ${a.cards}</span>`);
      }

      const isConfirmDel = confirmDeleteId === a.id;
      const delBtn = isConfirmDel
        ? `<button type="button" class="mh-acc-ico-btn confirm-del" data-act="del-confirm" data-id="${esc(a.id)}" ${state.busy ? 'disabled' : ''}>Удалить?</button>`
        : `<button type="button" class="mh-acc-ico-btn del" data-act="del" data-id="${esc(a.id)}" title="Удалить аккаунт" ${state.busy ? 'disabled' : ''}>
             <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
           </button>`;

      const hasAp = supportsAutoPilot();
      const mainBadge = hasAp && a.isMain
        ? `<span class="mh-acc-badge main">👑 ${multiMain ? 'Основа #' + prio : 'Основа'}</span>`
        : '';
      const pauseBadge = hasAp && isPaused
        ? `<span class="mh-acc-badge paused">⏸ Пауза</span>`
        : '';
      const prioBtns = hasAp && a.isMain && multiMain
        ? `<button type="button" class="mh-acc-ico-btn prio" data-act="prio-up" data-id="${esc(a.id)}" title="Повысить приоритет основы" ${(state.busy || prio <= 1) ? 'disabled' : ''}>▲</button>` +
          `<button type="button" class="mh-acc-ico-btn prio" data-act="prio-down" data-id="${esc(a.id)}" title="Понизить приоритет основы" ${(state.busy || prio >= allMains.length) ? 'disabled' : ''}>▼</button>`
        : '';
      const mainBtn = hasAp
        ? `<button type="button" class="mh-acc-ico-btn crown ${a.isMain ? 'is-main' : ''}" data-act="toggle-main" data-id="${esc(a.id)}" title="${a.isMain ? 'Убрать из основ (можно выбрать несколько основ)' : 'Добавить в основы (получает карты и раскладывает Таро)'}" ${state.busy ? 'disabled' : ''}>👑</button>`
        : '';
      const pauseBtn = hasAp
        ? `<button type="button" class="mh-acc-ico-btn pause ${isPaused ? 'is-paused' : ''}" data-act="toggle-inactive" data-id="${esc(a.id)}" title="${isPaused ? 'Вернуть аккаунт в автопилот' : 'Инактив / Пауза (пропустить в автопилоте)'}" ${state.busy ? 'disabled' : ''}>${isPaused ? '▶' : '⏸'}</button>`
        : '';

      return `
        <div class="${cardCls}">
          <div class="mh-acc-card-top">
            <div class="mh-acc-card-name">${esc(a.label || a.email)}</div>
            <div class="mh-acc-badges">${pauseBadge}${mainBadge}<span class="${badgeCls}">${badgeTxt}</span></div>
          </div>
          <div class="mh-acc-card-email">${esc(maskEmail(a.email))}</div>
          ${chips.length ? `<div class="mh-acc-stats">${chips.join('')}</div>` : ''}
          <div class="mh-acc-card-btns">
            <button type="button" class="mh-abtn ${isAct ? 'mh-abtn-parchment' : 'mh-abtn-gold'} btn-main" data-act="login" data-id="${esc(a.id)}" ${state.busy ? 'disabled' : ''}>
              ${isAct ? 'Перезайти' : 'Войти'}
            </button>
            ${mainBtn}
            ${prioBtns}
            ${pauseBtn}
            <button type="button" class="mh-acc-ico-btn" data-act="edit" data-id="${esc(a.id)}" title="Изменить" ${state.busy ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            ${delBtn}
          </div>
        </div>`;
    }).join('');
  }

  // --- Events ---
  accMedallion.addEventListener('click', () => setModalOpen(!modalOpen));

  $topBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdownOpen = !dropdownOpen;
    $topMenu.classList.toggle('open', dropdownOpen);
  });

  document.addEventListener('click', (e) => {
    if (dropdownOpen && !topBar.contains(e.target)) {
      dropdownOpen = false;
      $topMenu.classList.remove('open');
    }
  });

  $topMenuList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-quick-login]');
    if (!btn || state.busy) return;
    dropdownOpen = false;
    $topMenu.classList.remove('open');
    post({ type: 'LOGIN_ACCOUNT', id: btn.dataset.quickLogin });
  });

  $topNext.addEventListener('click', () => {
    if (!state.busy) post({ type: 'LOGIN_NEXT' });
  });
  $topActManage.onclick = () => setModalOpen(true);
  $topActAdd.onclick = () => openEditModal(null);
  $topActLogout.onclick = () => {
    dropdownOpen = false;
    $topMenu.classList.remove('open');
    post({ type: 'LOGOUT' });
  };

  accModal.querySelector('#mh-acc-close').onclick = () => setModalOpen(false);
  accModal.addEventListener('click', (e) => {
    if (e.target === accModal) setModalOpen(false);
  });

  $btnNext.onclick = () => {
    setModalOpen(false);
    post({ type: 'LOGIN_NEXT' });
  };
  $btnLogout.onclick = () => {
    setModalOpen(false);
    post({ type: 'LOGOUT' });
  };
  accModal.querySelector('#mh-acc-add').onclick = () => openEditModal(null);
  accModal.querySelector('#mh-acc-import').onclick = () => openImportModal();

  $grid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'copy-id') {
      const pid = btn.dataset.pid || '';
      if (pid) {
        copyText(pid).then(() => showToast(`ID ${pid} скопирован`, 'ok'));
      }
      return;
    }
    if (state.busy) return;
    const id = btn.dataset.id;
    const acc = state.accounts.find((x) => x.id === id);
    if (!acc) return;

    if (act === 'login') {
      setModalOpen(false);
      post({ type: 'LOGIN_ACCOUNT', id });
    } else if (act === 'toggle-main' || act === 'set-main') {
      confirmDeleteId = null;
      post({ type: 'TOGGLE_MAIN_ACCOUNT', id });
    } else if (act === 'prio-up') {
      confirmDeleteId = null;
      post({ type: 'MOVE_MAIN_PRIORITY', id, direction: -1 });
    } else if (act === 'prio-down') {
      confirmDeleteId = null;
      post({ type: 'MOVE_MAIN_PRIORITY', id, direction: 1 });
    } else if (act === 'toggle-inactive') {
      confirmDeleteId = null;
      post({ type: 'TOGGLE_INACTIVE_ACCOUNT', id });
    } else if (act === 'edit') {
      confirmDeleteId = null;
      openEditModal(acc);
    } else if (act === 'del') {
      confirmDeleteId = id;
      render();
    } else if (act === 'del-confirm') {
      confirmDeleteId = null;
      post({ type: 'DELETE_ACCOUNT', id });
    }
  });

  // Edit sub-modal
  const closeEdit = () => editModal.classList.remove('open');
  editModal.querySelector('#mh-edit-close').onclick = closeEdit;
  editModal.querySelector('#mh-edit-cancel').onclick = closeEdit;
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEdit();
  });
  function submitEdit() {
    const label = $inpLabel.value.trim();
    const email = $inpEmail.value.trim();
    const password = $inpPass.value;
    const playerId = $inpPid ? $inpPid.value.trim() : '';
    const serverId = $inpSrv ? $inpSrv.value.trim().replace(/^s/i, '').replace(/[^0-9]/g, '') : '';
    const iggId = $inpIgg ? $inpIgg.value.trim().replace(/[^0-9]/g, '') : '';
    const isMain = Boolean($inpMain && $inpMain.checked);
    const isInactive = Boolean($inpInactive && $inpInactive.checked);
    if (!email) {
      $editErr.textContent = 'Введите почту (Email) от аккаунта';
      $editErr.classList.add('show');
      $inpEmail.focus();
      return;
    }
    if (!editingId && !password) {
      $editErr.textContent = 'Введите пароль от аккаунта';
      $editErr.classList.add('show');
      $inpPass.focus();
      return;
    }
    post({ type: 'SAVE_ACCOUNT', id: editingId, label: label || email.split('@')[0], email, password, playerId, serverId, iggId, isMain, isInactive });
    closeEdit();
  }
  editModal.querySelector('#mh-edit-save').onclick = submitEdit;
  [$inpLabel, $inpEmail, $inpPass, $inpPid, $inpSrv, $inpIgg].forEach((inp) => {
    if (!inp) return;
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitEdit();
    });
  });

  // Bulk import sub-modal
  const closeImp = () => importModal.classList.remove('open');
  importModal.querySelector('#mh-imp-close').onclick = closeImp;
  importModal.querySelector('#mh-imp-cancel').onclick = closeImp;
  importModal.addEventListener('click', (e) => {
    if (e.target === importModal) closeImp();
  });
  function parseBulkLine(line) {
    const emailFirst = line.match(/^([^\s:;\t]+@[^\s:;\t]+)\s*[:;\t]\s*(.+)$/);
    if (emailFirst) {
      const email = emailFirst[1].trim();
      const password = emailFirst[2];
      if (email && password) {
        return { label: email.split('@')[0], email, password };
      }
    }
    const labelFirst = line.match(/^([^:;\t]+?)\s*[:;\t]\s*([^\s:;\t]+@[^\s:;\t]+)\s*[:;\t]\s*(.+)$/);
    if (labelFirst) {
      const label = labelFirst[1].trim();
      const email = labelFirst[2].trim();
      const password = labelFirst[3];
      if (email && password) {
        return { label: label || email.split('@')[0], email, password };
      }
    }
    return null;
  }

  importModal.querySelector('#mh-imp-do').onclick = () => {
    const lines = $inpBulk.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items = [];
    for (const line of lines) {
      const parsed = parseBulkLine(line);
      if (parsed) items.push(parsed);
    }
    if (items.length === 0) {
      $impErr.textContent = 'Не найдено строк формата email:пароль или Имя:email:пароль';
      $impErr.classList.add('show');
      return;
    }
    post({ type: 'IMPORT_ACCOUNTS', items });
    closeImp();
  };

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (editModal.classList.contains('open')) { closeEdit(); return; }
    if (importModal.classList.contains('open')) { closeImp(); return; }
    if (modalOpen) { setModalOpen(false); return; }
    if (dropdownOpen) { dropdownOpen = false; $topMenu.classList.remove('open'); }
  });

  let lastAutoServerHandledAt = 0;
  function tryAutoSelectSavedServerDialog() {
    if (state.isLoggedIn) return;
    if (Date.now() - lastAutoServerHandledAt < 2500) return;
    const active = (state.accounts || []).find((a) => a.id === state.activeId);
    const srv = active && active.serverId ? String(active.serverId).replace(/[^0-9]/g, '') : '';
    if (!srv) return;
    const dlg = document.querySelector('.dialog-server');
    if (!dlg) return;
    const r = dlg.getBoundingClientRect();
    const cs = getComputedStyle(dlg);
    if (r.width <= 0 || r.height <= 0 || cs.display === 'none' || cs.visibility === 'hidden') return;

    const rx = new RegExp('(?:Сервер|Server)\\s*[:：]?\\s*S?' + srv + '(?![0-9])', 'i');
    const cands = Array.from(dlg.querySelectorAll('li, div, p, span, button')).filter((el) => {
      const er = el.getBoundingClientRect();
      if (er.width <= 0 || er.height <= 0) return false;
      const t = (el.innerText || el.textContent || '').trim();
      return t.length > 0 && t.length < 180 && rx.test(t);
    });
    if (cands.length === 0) return;
    let row = cands[cands.length - 1];
    if (row.parentElement && row.parentElement !== dlg && (row.parentElement.innerText || '').length < 180 && rx.test(row.parentElement.innerText || '')) {
      row = row.parentElement;
    }
    lastAutoServerHandledAt = Date.now();
    row.click();
    setTimeout(() => {
      const okBtn = Array.from(dlg.querySelectorAll('button, a, div, span')).find((el) => {
        const er = el.getBoundingClientRect();
        return er.width > 0 && er.height > 0 && /^(Подтвердить|Confirm|OK|Ок)$/i.test((el.innerText || el.textContent || '').trim());
      });
      if (okBtn) okBtn.click();
    }, 260);
  }

  // --- Host Bridge API ---
  window.__mhPcAccounts = {
    version: '3.2.3',
    open: () => setModalOpen(true),
    close: () => setModalOpen(false),
    getAccounts: () => state.accounts || [],
    updateState: (next) => {
      state = { ...state, ...next };
      render();
      tryAutoSelectSavedServerDialog();
      if (window.__mhAuto && typeof window.__mhAuto.setSavedAccounts === 'function') {
        window.__mhAuto.setSavedAccounts(state.accounts || []);
      }
    },
    showToast: (text, kind, sticky) => showToast(text, kind, sticky),
  };

  setInterval(tryAutoSelectSavedServerDialog, 1400);
  render();
  post({ type: 'PC_ACCOUNTS_READY' });
})();
