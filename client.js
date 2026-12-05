/* DSH 0.2.2-rc.5 loader artifact. No DSH Client package imports or external assets. */
window.__ModuleLoader__.load({
  id: 'dsh-desktop-tailnet',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } = React;
    const NS = 'local-remote-access';
    const PANEL_ID = 'local-remote-access';
    // Inlined from locale/{en,zh}.json.ui; checked for exact parity by static verification.
    const DICTIONARIES = {
  "en": {
    "title": "Remote access",
    "intro": "Use this Desktop from your own devices over Tailscale.",
    "security": "Tailscale only",
    "securityDescription": "Your other device must be connected to the same Tailscale network. This does not publish DSH to the public Internet.",
    "statusTitle": "Connection status",
    "loading": "Checking status…",
    "online": "Online",
    "paused": "Remote access is off",
    "checking": "Checking connection",
    "needsAttention": "Needs attention",
    "unknown": "Status not confirmed",
    "lastChecked": "Checked at {time}",
    "stale": "This is the last known status. Refresh before pairing.",
    "hostname": "Device",
    "refresh": "Refresh status",
    "refreshing": "Refreshing…",
    "retry": "Try again",
    "urlTitle": "Your remote address",
    "urlDescription": "This fixed address contains no sign-in secret. A new browser must be paired before it can use DSH.",
    "urlUnavailable": "The remote address will appear when the Host reports a valid HTTPS address.",
    "urlLabel": "Remote address without a sign-in secret",
    "copyAddress": "Copy address",
    "copiedAddress": "Address copied.",
    "copyFailed": "Could not copy. Select the address above and copy it manually.",
    "pairTitle": "Connect a trusted device",
    "pairDescription": "Pair only a device you control. Never share a pairing link or QR code with someone else.",
    "pairButton": "Pair a new device",
    "pairUnavailable": "Pairing is available only after a successful status check confirms remote access is online.",
    "ownerWarning": "The paired browser receives full owner access to this DSH, including conversations, local files, tools, and permission approvals. This is not a read-only or guest link.",
    "confirmTitle": "Give this device full owner access?",
    "confirmDescription": "On the device you trust, connect Tailscale first. Then scan the QR code or open the single-use link. Continue only if you intend to grant full control.",
    "confirmPair": "Generate pairing link",
    "cancel": "Cancel",
    "pairing": "Creating a one-time link…",
    "pairLinkLabel": "Secret, single-use pairing link",
    "pairQrAlt": "QR code for this single-use device pairing link",
    "pairExpiry": "Valid for 5 minutes; invalid after its first use.",
    "pairUntil": "Expires at {time}",
    "pairSteps": "Scan with your trusted device, or copy the link and open it there. Keep Tailscale connected on both devices.",
    "pairHidden": "Hiding the app or leaving this page clears the QR code, but a copied link remains valid until its first use or five-minute expiry. Use Cancel pairing to invalidate it immediately.",
    "pairHiddenNotice": "The pairing display was cleared. A copied link remains valid until its first use or five-minute expiry.",
    "activePairUntil": "An unused pairing link can still be used until {time}.",
    "hiddenPairDescription": "The secret link and QR code will not be shown again. You can cancel this link here. Generating a new link invalidates the previous unused one.",
    "cancelCurrentPair": "Cancel current pairing link",
    "copyPair": "Copy pairing link",
    "copiedPair": "Pairing link copied. It is a secret; do not share it.",
    "closePair": "Cancel pairing and invalidate link",
    "revoking": "Invalidating link…",
    "revoked": "The unused pairing link is invalid. A browser that already paired retains its access.",
    "expired": "The pairing link has expired. Generate a new one if you still need it.",
    "revokeFailed": "The link is hidden, but revocation could not be confirmed. It may remain valid until its five-minute expiry. Retry invalidation.",
    "retryRevoke": "Retry invalidation",
    "maintenanceTitle": "Remote access controls",
    "maintenanceDescription": "Recheck the local forwarding setup, or turn remote access off. No operation below pairs a device.",
    "reconcile": "Check and repair",
    "reconciling": "Checking setup…",
    "pause": "Turn off remote access",
    "pausing": "Turning off…",
    "pauseWarning": "This disconnects remote devices. If you are using DSH remotely, you may need the Desktop app to turn access back on.",
    "pauseConfirm": "Turn off and disconnect",
    "resume": "Turn on remote access",
    "resuming": "Turning on…",
    "resumeWarning": "This enables access through Tailscale. Previously paired browsers may reconnect with full owner access. No new device will be paired automatically.",
    "resumeConfirm": "Enable Tailscale access",
    "legacy": "A previous forwarding setup was detected. Review its status before changing remote access.",
    "takeover": "The Host reports an existing setup that can be adopted. Use Check and repair to review or maintain it.",
    "operationDone": "Remote access status updated.",
    "operationNeedsAttention": "The operation did not complete successfully. The Host still reports a problem; review Connection status below before trying again.",
    "errorTitle": "Could not complete the request",
    "errorNetwork": "Could not reach this DSH Host. Check the connection and try again.",
    "errorTimeout": "The Host did not respond in time. Refresh status before retrying a change.",
    "errorAuth": "Your DSH session is no longer authenticated. Return to the Desktop app or reconnect, then try again.",
    "errorForbidden": "The Host refused this operation. Full owner access is required.",
    "errorMissing": "The remote access Host API is unavailable. Confirm the plugin is enabled and compatible, then refresh.",
    "errorConflict": "The Host cannot perform this action in its current state. Refresh status and try again.",
    "errorResponse": "The Host returned an unexpected response. No pairing link will be shown. Refresh and try again.",
    "errorServer": "The Host could not complete this operation. Refresh status for details, then retry.",
    "errorTransport": "This page has no supported authenticated transport. Open the DSH Desktop app or its authenticated Web page."
  },
  "zh": {
    "title": "远程访问",
    "intro": "通过 Tailscale，在你自己的设备上使用此 Desktop。",
    "security": "仅限 Tailscale",
    "securityDescription": "另一台设备须连接同一 Tailscale 网络。这不会将 DSH 向公网开放。",
    "statusTitle": "连接状态",
    "loading": "正在检查状态…",
    "online": "在线",
    "paused": "远程访问已关闭",
    "checking": "正在检查连接",
    "needsAttention": "需要处理",
    "unknown": "状态尚未确认",
    "lastChecked": "检查时间：{time}",
    "stale": "当前显示上次已知状态。配对前请先刷新。",
    "hostname": "设备",
    "refresh": "刷新状态",
    "refreshing": "正在刷新…",
    "retry": "重试",
    "urlTitle": "远程访问地址",
    "urlDescription": "此固定地址不含登录凭证。新浏览器需要先配对，才能使用 DSH。",
    "urlUnavailable": "Host 返回有效的 HTTPS 地址后，将在此显示远程地址。",
    "urlLabel": "不含登录凭证的远程地址",
    "copyAddress": "复制地址",
    "copiedAddress": "已复制地址。",
    "copyFailed": "复制失败。请选中上方地址后手动复制。",
    "pairTitle": "连接可信设备",
    "pairDescription": "只配对你自己控制的设备。请勿将配对链接或二维码分享给他人。",
    "pairButton": "配对新设备",
    "pairUnavailable": "仅在成功检查并确认远程访问在线后，才可配对。",
    "ownerWarning": "配对后的浏览器拥有此 DSH 的完整所有者权限，包括会话、本机文件、工具执行与权限审批。这不是只读链接或访客链接。",
    "confirmTitle": "授予此设备完整所有者权限？",
    "confirmDescription": "先在可信设备上连接 Tailscale，再扫描二维码或打开一次性链接。仅当你确实希望授予完整控制权限时继续。",
    "confirmPair": "生成配对链接",
    "cancel": "取消",
    "pairing": "正在生成一次性链接…",
    "pairLinkLabel": "保密的一次性配对链接",
    "pairQrAlt": "用于本次一次性设备配对的二维码",
    "pairExpiry": "5 分钟内有效，首次使用后失效。",
    "pairUntil": "失效时间：{time}",
    "pairSteps": "用可信设备扫码，或复制链接并在该设备打开。请保持两台设备的 Tailscale 连接。",
    "pairHidden": "隐藏应用或离开页面会清空二维码，但已复制的链接在首次使用或五分钟到期前仍有效。如需立即失效，请选择“取消配对”。",
    "pairHiddenNotice": "已清空配对展示。已复制的链接在首次使用或五分钟到期前仍有效。",
    "activePairUntil": "未使用的配对链接在 {time} 前仍可能有效。",
    "hiddenPairDescription": "不会重新显示已隐藏的保密链接和二维码。你仍可在此取消该链接；生成新链接也会使此前未使用的链接失效。",
    "cancelCurrentPair": "取消当前配对链接",
    "copyPair": "复制配对链接",
    "copiedPair": "已复制配对链接。它包含临时凭证，请勿分享。",
    "closePair": "取消配对并使链接失效",
    "revoking": "正在使链接失效…",
    "revoked": "未使用的配对链接已失效。已完成配对的浏览器仍保有访问权限。",
    "expired": "配对链接已过期。如仍需配对，请重新生成。",
    "revokeFailed": "链接已隐藏，但无法确认撤销成功。在五分钟有效期结束前，它可能仍可使用。请重试撤销。",
    "retryRevoke": "重试使链接失效",
    "maintenanceTitle": "远程访问控制",
    "maintenanceDescription": "检查本机转发配置，或关闭远程访问。下方操作不会配对任何设备。",
    "reconcile": "检查并修复",
    "reconciling": "正在检查配置…",
    "pause": "关闭远程访问",
    "pausing": "正在关闭…",
    "pauseWarning": "此操作会断开远程设备。如果你正在远程使用 DSH，之后可能需要在 Desktop 应用中重新开启。",
    "pauseConfirm": "关闭并断开连接",
    "resume": "开启远程访问",
    "resuming": "正在开启…",
    "resumeWarning": "此操作会开启 Tailscale 访问。此前已配对的浏览器可能以完整所有者权限重新连接，不会自动配对新设备。",
    "resumeConfirm": "开启 Tailscale 访问",
    "legacy": "检测到原有转发配置。更改远程访问前，请先检查其状态。",
    "takeover": "Host 检测到可接管的现有配置。可使用“检查并修复”检查或维护它。",
    "operationDone": "远程访问状态已更新。",
    "operationNeedsAttention": "操作未成功完成，Host 仍报告异常。请先查看下方“连接状态”的详细原因，再决定是否重试。",
    "errorTitle": "未能完成请求",
    "errorNetwork": "无法连接此 DSH Host。请检查连接后重试。",
    "errorTimeout": "Host 响应超时。重新执行更改前，请先刷新状态。",
    "errorAuth": "当前 DSH 会话的身份验证已失效。请返回 Desktop 应用或重新连接后重试。",
    "errorForbidden": "Host 拒绝了此操作。需要完整所有者权限。",
    "errorMissing": "远程访问 Host 接口不可用。请确认插件已启用且版本兼容，再刷新。",
    "errorConflict": "Host 当前状态无法执行此操作。请刷新状态后重试。",
    "errorResponse": "Host 返回了意外的响应，不会显示配对链接。请刷新后重试。",
    "errorServer": "Host 未能完成此操作。请刷新状态查看详情后重试。",
    "errorTransport": "当前页面没有受支持的已认证传输通道。请打开 DSH Desktop 应用或其已认证网页。"
  }
};
    const PHASES = new Set(['idle', 'starting', 'running', 'paused', 'offline', 'conflict', 'error', 'disposed']);
    const REQUEST_TIMEOUT_MS = 20000;
    const PAIR_MAX_AGE_MS = 5 * 60 * 1000;

    const CSS = `
      .lra-page{box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5;min-width:0;width:100%}
      .lra-page *{box-sizing:border-box}
      .lra-main{height:100%;overflow:auto;padding:28px clamp(20px,4vw,48px) 48px}
      .lra-content{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:24px;min-width:0}
      .lra-settings .lra-content{gap:20px}
      .lra-page h1{font-size:20px;font-weight:500;line-height:28px;margin:0}
      .lra-page h2{font-size:15px;font-weight:600;line-height:22px;margin:0}
      .lra-page h3{font-size:14px;font-weight:600;margin:0}
      .lra-page p{margin:6px 0 0;overflow-wrap:anywhere}
      .lra-subtle{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
      .lra-head,.lra-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .lra-head{align-items:flex-start}
      .lra-section{border:1px solid var(--dsw-alias-border-l3);border-radius:12px;padding:18px;min-width:0;background:var(--dsw-alias-bg-layer-1)}
      .lra-stack{display:flex;flex-direction:column;gap:12px;min-width:0}
      .lra-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:14px}
      .lra-page button{font:inherit;font-size:13px;line-height:20px;min-height:36px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;padding:7px 12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);cursor:pointer;max-width:100%;white-space:normal}
      .lra-page button:disabled{opacity:.5;cursor:not-allowed}
      .lra-page button:focus-visible,.lra-page input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
      .lra-page button.lra-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:var(--dsw-alias-button-primary-fill)}
      .lra-page button.lra-danger{color:var(--dsw-alias-state-error-primary)}
      .lra-badge{display:inline-flex;gap:6px;align-items:center;border-radius:6px;padding:3px 8px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
      .lra-online{color:var(--dsw-alias-state-success-primary)}
      .lra-error{color:var(--dsw-alias-state-error-primary)}
      .lra-status{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}
      .lra-dot{width:7px;height:7px;flex:none;border-radius:50%;background:currentColor}
      .lra-warning{border:1px solid var(--dsw-alias-border-l3);border-left:3px solid var(--dsw-alias-state-warn-primary);border-radius:8px;padding:12px;background:var(--dsw-alias-bg-layer-2)}
      .lra-warning p:first-child{margin-top:0}
      .lra-message{padding:12px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;overflow-wrap:anywhere}
      .lra-page input{display:block;width:100%;min-width:0;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;margin-top:12px}
      .lra-url-label{display:block;margin-top:12px;font-size:13px;color:var(--dsw-alias-label-secondary)}
      .lra-url-label input{margin-top:6px}
      .lra-qr{display:block;width:min(240px,100%);height:auto;aspect-ratio:1;margin:16px auto;border-radius:8px}
      .lra-divider{border:0;border-top:1px solid var(--dsw-alias-border-l3);margin:16px 0}
      .lra-confirm{margin-top:14px}
      @media(hover:hover){.lra-page button:not(:disabled):hover{background:var(--dsw-alias-interactive-bg-hover)}.lra-page button.lra-primary:not(:disabled):hover{background:var(--dsw-alias-button-primary-hover)}}
      @media(max-width:520px){.lra-section{padding:14px}.lra-main{padding:24px 16px 40px}.lra-actions button{min-height:44px;flex:1 1 auto}.lra-head>button{min-height:44px}.lra-page input{font-size:16px}}
      @media(pointer:coarse){.lra-page button{min-height:44px}.lra-page input{font-size:16px}}
    `;

    class ViewError extends Error {
      constructor(key) { super(key); this.key = key; }
    }

    function cleanPublicUrl(value) {
      if (typeof value !== 'string' || value.length > 2048) return null;
      try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
        return url.href;
      } catch { return null; }
    }

    // Host messages are diagnostic data, not UI copy. Never echo a query credential.
    function safeMessage(value) {
      if (typeof value !== 'string') return '';
      return value.replace(/https?:\/\/[^\s<>"']+/gi, raw => {
        try { const url = new URL(raw); return `${url.origin}${url.pathname}${url.search || url.hash ? ' …' : ''}`; }
        catch { return ''; }
      }).replace(/\b(token|code|secret|cookie|authorization)\s*[:=]\s*\S+/gi, '$1: …').slice(0, 500);
    }

    function readStatus(value) {
      if (!value || typeof value !== 'object' || typeof value.enabled !== 'boolean' || typeof value.phase !== 'string') {
        throw new ViewError('errorResponse');
      }
      const checkedAt = typeof value.lastCheckedAt === 'number' ? value.lastCheckedAt : Date.parse(value.lastCheckedAt);
      return {
        enabled: value.enabled,
        phase: PHASES.has(value.phase) ? value.phase : 'unknown',
        hasError: value.lastError !== undefined && value.lastError !== null,
        lastCheckedAt: Number.isFinite(checkedAt) && checkedAt > 0 && checkedAt <= 8640000000000000 ? checkedAt : Date.now(),
        publicUrl: cleanPublicUrl(value.publicUrl),
        hostname: typeof value.hostname === 'string' ? value.hostname.slice(0, 253) : '',
        message: safeMessage(value.message || value.lastError?.message),
        legacyWrapper: value.legacyWrapper === true,
        takeoverAvailable: value.takeoverAvailable === true,
      };
    }

    function readPair(value, publicUrl) {
      const expiresAt = typeof value?.expiresAt === 'number' ? value.expiresAt : Date.parse(value?.expiresAt);
      if (!value || typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{8,200}$/.test(value.id)
        || typeof value.url !== 'string' || value.url.length > 8192
        || typeof value.svg !== 'string' || value.svg.length > 262144
        || !/^\s*<svg[\s>]/i.test(value.svg)
        || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + PAIR_MAX_AGE_MS + 15000) {
        throw new ViewError('errorResponse');
      }
      try {
        const url = new URL(value.url);
        if (url.protocol !== 'https:' || url.origin !== new URL(publicUrl).origin || url.username || url.password
          || url.hash || url.searchParams.has('token')) throw new ViewError('errorResponse');
        return { id: value.id, url: url.href, svg: value.svg, expiresAt };
      } catch { throw new ViewError('errorResponse'); }
    }

    function statusNeedsAttention(status) {
      return status.hasError || ['error', 'conflict', 'offline', 'unknown'].includes(status.phase);
    }

    // Only non-secret cancellation metadata survives a page unmount. This store is
    // created inside apply and disposed with the plugin; URLs/SVGs never enter it.
    function createPairMetadataStore() {
      let value = null;
      let timer = null;
      let disposed = false;
      const listeners = new Set();
      const emit = () => { for (const listener of listeners) listener(); };
      const clear = id => {
        if (!value || (id !== undefined && value.id !== id)) return;
        clearTimeout(timer); timer = null; value = null; emit();
      };
      return {
        getSnapshot: () => value,
        subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
        remember({ id, expiresAt }) {
          if (disposed || expiresAt <= Date.now() || (value && value.expiresAt > expiresAt)) return false;
          clearTimeout(timer);
          value = Object.freeze({ id, expiresAt });
          timer = setTimeout(() => clear(id), Math.max(0, expiresAt - Date.now()));
          emit();
          return true;
        },
        clear,
        dispose() { disposed = true; clearTimeout(timer); timer = null; value = null; listeners.clear(); },
      };
    }

    function errorKey(error) {
      if (error instanceof ViewError) return error.key;
      if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return 'errorTimeout';
      return 'errorNetwork';
    }

    // Same carrier choice and document-relative paths as DSH Connection's official RPC client.
    // Desktop's dsh-app://app protocol adds authentication in the main process. Do not
    // resolve against streamBaseUrl, inspect cookies, or manufacture authorization headers.
    async function request(action, { method = 'POST', body, signal, keepalive = false } = {}) {
      const transport = globalThis.__DSH_TRANSPORT__;
      const send = typeof transport?.fetch === 'function'
        ? transport.fetch.bind(transport)
        : globalThis.fetch.bind(globalThis);
      const scheme = globalThis.location?.protocol;
      if (!transport?.fetch && !['http:', 'https:', 'dsh-app:'].includes(scheme)) throw new ViewError('errorTransport');
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) controller.abort();
      else signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
      const payload = method === 'POST' ? (body ?? {}) : body;
      try {
        const response = await send(`api/local-remote-access/${action}`, {
          method, credentials: 'same-origin', cache: 'no-store', redirect: 'error', keepalive,
          headers: { Accept: 'application/json', 'Cache-Control': 'no-store', ...(payload ? { 'Content-Type': 'application/json' } : {}) },
          ...(payload ? { body: JSON.stringify(payload) } : {}), signal: controller.signal,
        });
        if (!response.ok) {
          const key = response.status === 401 ? 'errorAuth' : response.status === 403 ? 'errorForbidden'
            : response.status === 404 ? 'errorMissing' : response.status === 409 ? 'errorConflict' : 'errorServer';
          // Error bodies can contain details from a failed command. Never expose a pairing secret via diagnostics.
          throw new ViewError(key);
        }
        if (action === 'unpair' || response.status === 204) return null;
        try { return await response.json(); } catch { throw new ViewError('errorResponse'); }
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    }

    function RemoteIcon({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 2.5, y: 4, width: 13, height: 10, rx: 2 }),
        h('path', { d: 'M9 14v4m-3 0h6M18 7h2.5a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H16a1 1 0 0 1-1-1v-2' }),
        h('path', { d: 'M18 17.5h.5' }));
    }

    function RemotePage({ t, main = false, pairMetadata }) {
      const baseId = useId();
      const activePair = useSyncExternalStore(pairMetadata.subscribe, pairMetadata.getSnapshot, pairMetadata.getSnapshot);
      const [status, setStatus] = useState(null);
      const [checkedAt, setCheckedAt] = useState(null);
      const [fresh, setFresh] = useState(false);
      const [busy, setBusy] = useState('status');
      const [error, setError] = useState(null);
      const [notice, setNotice] = useState(null);
      const [confirm, setConfirm] = useState(null);
      const [pair, setPair] = useState(null);
      const [revokeId, setRevokeId] = useState(null);
      const mounted = useRef(false);
      const busyRef = useRef(null);
      const pairRef = useRef(null);
      const pendingRevoke = useRef(null);
      const pairEpoch = useRef(0);
      const statusAbort = useRef(null);
      const pairButton = useRef(null);
      const confirmButton = useRef(null);
      const pairCloseButton = useRef(null);
      const restorePairFocus = useRef(false);
      const previousPairMetadata = useRef(activePair);

      const report = useCallback((key) => { if (mounted.current) setNotice(key); }, []);
      const release = useCallback(async (id, announce = true) => {
        if (!id) return true;
        pendingRevoke.current = id;
        if (mounted.current) { setRevokeId(id); if (announce) setNotice('revoking'); }
        try {
          await request('unpair', { body: { id }, keepalive: true });
          pairMetadata.clear(id);
          if (pendingRevoke.current === id) {
            pendingRevoke.current = null;
            if (mounted.current) { setRevokeId(null); if (announce) setNotice('revoked'); }
          }
          return true;
        } catch {
          if (mounted.current && pendingRevoke.current === id) { setNotice(null); setError({ key: 'revokeFailed', action: 'unpair' }); }
          return false;
        }
      }, [pairMetadata]);

      const clearPair = useCallback((revoke = false) => {
        pairEpoch.current += 1;
        const current = pairMetadata.getSnapshot();
        pairRef.current = null;
        if (mounted.current) {
          setPair(null); setConfirm(null);
          if (current && !revoke) setNotice('pairHiddenNotice');
        }
        // Hiding must not invalidate a link the user just copied to another app.
        // Only the explicit cancellation action revokes its own pairing id.
        if (current && revoke) void release(current.id, true);
      }, [release, pairMetadata]);

      const loadStatus = useCallback(async () => {
        if (busyRef.current) return;
        busyRef.current = 'status';
        const controller = new AbortController();
        statusAbort.current = controller;
        if (mounted.current) { setBusy('status'); setError(null); setFresh(false); }
        try {
          const next = readStatus(await request('status', { method: 'GET', signal: controller.signal }));
          if (!mounted.current || controller.signal.aborted) return;
          setStatus(next); setCheckedAt(next.lastCheckedAt); setFresh(true);
          if (next.phase !== 'running' || !next.enabled) clearPair(false);
        } catch (failure) {
          if (mounted.current && !controller.signal.aborted) setError({ key: errorKey(failure), action: 'status' });
        } finally {
          if (statusAbort.current === controller) {
            statusAbort.current = null;
            busyRef.current = null;
            if (mounted.current) setBusy(null);
          }
        }
      }, [clearPair]);

      useEffect(() => {
        mounted.current = true;
        void loadStatus();
        const hide = () => clearPair(false);
        const visibility = () => { if (document.visibilityState !== 'visible') hide(); };
        window.addEventListener('pagehide', hide);
        document.addEventListener('visibilitychange', visibility);
        return () => {
          mounted.current = false;
          statusAbort.current?.abort();
          statusAbort.current = null;
          if (busyRef.current === 'status') busyRef.current = null;
          const retryId = pendingRevoke.current;
          clearPair(false);
          // Retry only this view's earlier failed revocation, not a newly started one.
          if (retryId) void release(retryId, false);
          window.removeEventListener('pagehide', hide);
          document.removeEventListener('visibilitychange', visibility);
        };
      }, [clearPair, loadStatus, release]);

      useEffect(() => {
        const previous = previousPairMetadata.current;
        previousPairMetadata.current = activePair;
        if (pairRef.current && pairRef.current.id !== activePair?.id) {
          pairRef.current = null; setPair(null); setConfirm(null);
        }
        if (previous && !activePair && previous.expiresAt <= Date.now()) {
          if (pendingRevoke.current === previous.id) {
            pendingRevoke.current = null; setRevokeId(null);
            setError(current => current?.action === 'unpair' ? null : current);
          }
          report('expired');
        }
      }, [activePair, report]);

      useEffect(() => {
        if (confirm) confirmButton.current?.focus();
        else if (!pair && !busy && !revokeId && restorePairFocus.current) {
          restorePairFocus.current = false;
          pairButton.current?.focus();
        }
      }, [confirm, pair, busy, revokeId]);
      useEffect(() => {
        if (!pair) return undefined;
        pairCloseButton.current?.focus();
        const timer = setTimeout(() => { clearPair(false); report('expired'); }, Math.max(0, pair.expiresAt - Date.now()));
        return () => clearTimeout(timer);
      }, [pair, clearPair, report]);

      const canPair = fresh && status?.enabled && !statusNeedsAttention(status) && status.phase === 'running' && !!status.publicUrl;
      const displayPhase = !status ? (error ? 'needsAttention' : 'loading') : !fresh ? 'unknown'
        : statusNeedsAttention(status) ? 'needsAttention'
        : status.phase === 'running' && status.enabled ? 'online' : status.phase === 'starting' ? 'checking'
        : ['paused', 'disposed'].includes(status.phase) || !status.enabled ? 'paused' : 'unknown';
      const time = value => new Date(value).toLocaleTimeString(document.documentElement.lang || undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const button = (key, onClick, options = {}) => h('button', { type: 'button', onClick, ...options }, t(key));

      async function copy(value, secret = false) {
        try {
          if (secret && (!pairRef.current || pairRef.current.expiresAt <= Date.now())) { clearPair(false); report('expired'); return; }
          await navigator.clipboard.writeText(value);
          report(secret ? 'copiedPair' : 'copiedAddress');
        } catch { report('copyFailed'); }
      }

      async function makePair() {
        if (busyRef.current || !canPair || pendingRevoke.current) return;
        const epoch = ++pairEpoch.current;
        busyRef.current = 'pair'; setBusy('pair'); setError(null); setNotice(null); setConfirm(null);
        let response;
        try {
          // A late response never repopulates a hidden view. The Host still enforces
          // the five-minute, single-use lifetime when the user leaves this page.
          response = await request('pair', { body: { confirmOwnerAccess: true } });
          const next = readPair(response, status.publicUrl);
          if (!pairMetadata.remember({ id: next.id, expiresAt: next.expiresAt })) return;
          if (!mounted.current || pairEpoch.current !== epoch || document.visibilityState !== 'visible') return;
          pairRef.current = next; setPair(next);
        } catch (failure) {
          if (mounted.current && pairEpoch.current === epoch) setError({ key: errorKey(failure), action: 'pair' });
        } finally {
          busyRef.current = null;
          if (mounted.current) setBusy(null);
        }
      }

      async function maintain(action) {
        if (busyRef.current || pendingRevoke.current) return;
        busyRef.current = action; setBusy(action); setConfirm(null); setError(null); setNotice(null); setFresh(false);
        clearPair(false);
        try {
          const next = readStatus(await request(action));
          if (!mounted.current) return;
          setStatus(next); setCheckedAt(next.lastCheckedAt); setFresh(true);
          if (statusNeedsAttention(next)) {
            setNotice(null);
            setError({ key: 'operationNeedsAttention', action });
          } else {
            if (action === 'pause') pairMetadata.clear();
            setNotice('operationDone');
          }
        } catch (failure) {
          if (mounted.current) setError({ key: errorKey(failure), action });
        } finally {
          busyRef.current = null;
          if (mounted.current) setBusy(null);
        }
      }

      function retry() {
        const action = error?.action;
        setError(null);
        if (action === 'unpair') { void release(pendingRevoke.current); return; }
        // Permission grants always require a fresh visible confirmation, never an automatic retry.
        if (action === 'pair' || action === 'resume' || action === 'pause') setConfirm(action);
        else if (action === 'reconcile') void maintain('reconcile');
        else void loadStatus();
      }

      function cancelConfirm() { setConfirm(null); pairButton.current?.focus(); }
      function confirmation(action) {
        const pairAction = action === 'pair';
        return h('div', { className: 'lra-warning lra-confirm', role: 'group', 'aria-labelledby': `${baseId}-confirm`, onKeyDown: event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelConfirm(); }
        } },
          h('h3', { id: `${baseId}-confirm` }, t(pairAction ? 'confirmTitle' : action === 'resume' ? 'resume' : 'pause')),
          h('p', null, t(pairAction ? 'ownerWarning' : `${action}Warning`)),
          pairAction ? h('p', { className: 'lra-subtle' }, t('confirmDescription')) : null,
          h('div', { className: 'lra-actions' },
            button(pairAction ? 'confirmPair' : `${action}Confirm`, () => { if (pairAction) void makePair(); else void maintain(action); }, {
              ref: confirmButton, className: action === 'pause' ? 'lra-danger' : 'lra-primary', disabled: !!busy || !!revokeId || (pairAction && !canPair),
            }), button('cancel', cancelConfirm, { disabled: !!busy })));
      }

      return h('section', { className: `lra-page ${main ? 'lra-main' : 'lra-settings'}`, 'aria-labelledby': `${baseId}-title` },
        h('style', null, CSS),
        h('div', { className: 'lra-content' },
          h('header', { className: 'lra-head' },
            h('div', null, h('h1', { id: `${baseId}-title` }, t('title')), h('p', { className: 'lra-subtle' }, t('intro'))),
            button(busy === 'status' ? 'refreshing' : 'refresh', () => { void loadStatus(); }, { disabled: !!busy })),
          error ? h('div', { className: 'lra-message', role: 'alert' },
            h('h2', { className: 'lra-error' }, t('errorTitle')), h('p', null, t(error.key)),
            h('div', { className: 'lra-actions' }, button(error.action === 'unpair' ? 'retryRevoke' : 'retry', retry, { disabled: !!busy }))) : null,
          notice ? h('p', { className: 'lra-subtle', role: 'status', 'aria-live': 'polite' }, t(notice)) : null,
          h('section', { className: 'lra-section', 'aria-labelledby': `${baseId}-status` },
            h('div', { className: 'lra-row' }, h('h2', { id: `${baseId}-status` }, t('statusTitle')), h('span', { className: 'lra-badge' }, h(RemoteIcon, { size: 14 }), t('security'))),
            h('div', { className: `lra-status ${displayPhase === 'online' ? 'lra-online' : displayPhase === 'needsAttention' ? 'lra-error' : ''}`, role: 'status' },
              h('span', { className: 'lra-dot', 'aria-hidden': true }), t(displayPhase)),
            h('p', { className: 'lra-subtle' }, t('securityDescription')),
            status?.hostname ? h('p', { className: 'lra-subtle' }, `${t('hostname')}: ${status.hostname}`) : null,
            status?.message ? h('p', { className: 'lra-subtle' }, status.message) : null,
            checkedAt ? h('p', { className: 'lra-subtle' }, t('lastChecked', { time: time(checkedAt) })) : null,
            status && !fresh ? h('p', { className: 'lra-subtle' }, t('stale')) : null,
            status?.legacyWrapper ? h('p', { className: 'lra-subtle' }, t('legacy')) : null,
            status?.takeoverAvailable ? h('p', { className: 'lra-subtle' }, t('takeover')) : null),
          h('section', { className: 'lra-section', 'aria-labelledby': `${baseId}-address` },
            h('h2', { id: `${baseId}-address` }, t('urlTitle')), h('p', { className: 'lra-subtle' }, t('urlDescription')),
            status?.publicUrl ? h(React.Fragment, null,
              h('input', { value: status.publicUrl, readOnly: true, 'aria-label': t('urlLabel'), spellCheck: false, autoComplete: 'off', onFocus: event => event.currentTarget.select() }),
              h('div', { className: 'lra-actions' }, button('copyAddress', () => { void copy(status.publicUrl); })))
              : h('p', { className: 'lra-subtle' }, t('urlUnavailable'))),
          h('section', { className: 'lra-section', 'aria-labelledby': `${baseId}-pair` },
            h('h2', { id: `${baseId}-pair` }, t('pairTitle')), h('p', { className: 'lra-subtle' }, t('pairDescription')),
            h('p', { className: 'lra-subtle' }, t('ownerWarning')),
            pair ? h('div', { className: 'lra-confirm', role: 'group', 'aria-label': t('pairTitle'), onKeyDown: event => {
              if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); clearPair(); restorePairFocus.current = true; }
            } },
              h('p', null, t('pairExpiry')), h('p', { className: 'lra-subtle' }, t('pairUntil', { time: time(pair.expiresAt) })),
              h('img', { className: 'lra-qr', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pair.svg)}`, alt: t('pairQrAlt'), width: 240, height: 240, draggable: false }),
              h('p', { className: 'lra-subtle' }, t('pairSteps')),
              h('label', { className: 'lra-url-label' }, t('pairLinkLabel'), h('input', { value: pair.url, readOnly: true, spellCheck: false, autoComplete: 'off', autoCapitalize: 'off', onFocus: event => event.currentTarget.select() })),
              h('div', { className: 'lra-actions' }, button('copyPair', () => { void copy(pair.url, true); }),
                button('closePair', () => { clearPair(true); restorePairFocus.current = true; }, { ref: pairCloseButton })),
              h('p', { className: 'lra-subtle' }, t('pairHidden')))
              : h(React.Fragment, null,
                activePair ? h('div', { className: 'lra-warning lra-confirm' },
                  h('p', null, t('activePairUntil', { time: time(activePair.expiresAt) })),
                  h('p', { className: 'lra-subtle' }, t('hiddenPairDescription')),
                  h('div', { className: 'lra-actions' }, button('cancelCurrentPair', () => { clearPair(true); restorePairFocus.current = true; }, { disabled: !!busy || !!revokeId }))) : null,
                h('div', { className: 'lra-actions' }, button(busy === 'pair' ? 'pairing' : 'pairButton', () => { setNotice(null); setConfirm('pair'); }, {
                  ref: pairButton, className: 'lra-primary', disabled: !canPair || !!busy || !!revokeId || confirm === 'pair',
                }))),
            !canPair ? h('p', { className: 'lra-subtle' }, t('pairUnavailable')) : null,
            confirm === 'pair' ? confirmation('pair') : null),
          h('section', { className: 'lra-section', 'aria-labelledby': `${baseId}-controls` },
            h('h2', { id: `${baseId}-controls` }, t('maintenanceTitle')), h('p', { className: 'lra-subtle' }, t('maintenanceDescription')),
            h('div', { className: 'lra-actions' },
              button(busy === 'reconcile' ? 'reconciling' : 'reconcile', () => { void maintain('reconcile'); }, { disabled: !!busy || !!revokeId }),
              status?.enabled ? button(busy === 'pause' ? 'pausing' : 'pause', () => setConfirm('pause'), { className: 'lra-danger', disabled: !!busy || !!revokeId })
                : button(busy === 'resume' ? 'resuming' : 'resume', () => setConfirm('resume'), { disabled: !status || !!busy || !!revokeId })),
            ['pause', 'resume'].includes(confirm) ? confirmation(confirm) : null)));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'local-remote-access: dictionaries');
        const t = ctx.locale.bind(NS);
        const pairMetadata = createPairMetadataStore();
        ctx.effect(() => () => pairMetadata.dispose(), 'local-remote-access: pairing metadata');
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: PANEL_ID, order: 65, label: () => t('title'), locale: NS,
          inject: () => ({ pairMetadata }),
        }, RemotePage));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: PANEL_ID,
        }, RemoteIcon));
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ main: true, pairMetadata }) }, RemotePage);
          // Keep the sidebar entry owned by the main registration, so it never selects a missing key.
          yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: PANEL_ID, order: 45, label: () => t('title'), locale: NS,
          }, RemoteIcon));
        });
      },
    };
  },
});
