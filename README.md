# DSH Desktop Tailnet

[中文](README.zh.md) · Experimental source preview · Not an official DeepSeek or Tailscale project

**Status:** source for review and controlled testing, not a qualified stable release or turnkey install. The sanitized candidate still needs clean-install and real-device acceptance. See the [release gates](RELEASE_CHECKLIST.md).

Use the **existing DSH Desktop**, its conversations and tools, from your own phone or computer through private Tailscale HTTPS. No second DSH profile, conversation copy, custom mobile chat client, application relay server, or public Funnel endpoint.

> Pairing gives the browser **full DSH owner access**, including local files, command execution and permission approvals. This is not guest access, read-only sharing or a multi-user security boundary. Cancelling an unused pairing link does **not** revoke an already authenticated browser. Read [SECURITY.md](SECURITY.md) before enabling.

## Why another remote plugin?

This project chooses a small scope: loopback-only proxy, Tailscale Serve, DSH's native browser authentication, explicit pairing and conservative route ownership. Other projects offer LAN access, device revocation, mobile-wide CSS or self-hosted relays; see [RELATED_PROJECTS.md](RELATED_PROJECTS.md). Those capabilities may suit you better. This project does not claim to be first, faster, or more secure overall.

## What it does

- Reuses the currently running Desktop Host and official web UI, including features supported by that DSH version.
- Binds the proxy only to `127.0.0.1`; requires a single exact Tailscale DNS hostname and private Serve HTTPS.
- Keeps native Host/Origin checks and browser cookies. It does not replace or monkey-patch DSH authentication.
- Generates a local QR code and a random 256-bit link, usable once within five minutes. The DSH process token is exchanged in memory and is not returned to UI or agent tools.
- Detects conflicting Serve configurations and refuses to overwrite unknown routes. Cleanup targets only its verified, recorded root route; it does not call `serve reset`.
- Streams HTTP and WebSocket traffic with backpressure; cleans up cancelled handshakes. No message parsing, conversation cache or protocol reimplementation.
- Offers aggregate local-proxy diagnostics without recording message bodies, cookies, request URLs or session IDs. These metrics **do not measure phone end-to-end latency**.
- Exposes only status and pause to the agent tool. Pairing and enabling access are signed-in browser-owner actions. This is a tool-interface restriction, not protection against an agent already permitted to run unrestricted shell commands.

## Compatibility and current status

The predecessor local installation was exercised on **macOS Desktop, DSH 0.2.2-rc.5**, and its user reported comfortable iPhone use and successful image uploads. That is one deployment report, not a controlled cross-network benchmark or certification of this sanitized candidate. The candidate has a separate identity, storage namespace, explicit configuration and off-by-default first use; its clean-machine installation still requires acceptance testing.

The manifest deliberately pins DSH `0.2.2-rc.5`. Development tests use Node **24.9+**. Windows/Linux, other DSH versions, and packaged-app upgrades are not qualified. Desktop must remain running, awake and connected. Tailscale/DERP can still introduce high latency or timeouts; this plugin does not guarantee direct connectivity or fix campus NAT.

## Configure and install locally

This source preview is **not published to npm** (`private: true`). Repository: [Yingming-Mao/dsh-desktop-tailnet](https://github.com/Yingming-Mao/dsh-desktop-tailnet). Clone it for review; install only from a trusted private copy after configuration review and at a safe maintenance time.

```bash
git clone https://github.com/Yingming-Mao/dsh-desktop-tailnet.git
cd dsh-desktop-tailnet
npm test
npm run check:release
```

No dependency install is needed for these isolated tests. They do not install or activate the plugin. Keep the public checkout unconfigured; make a private copy before the steps below.

1. On the Mac and phone, sign in to your own tailnet. Enable Tailscale HTTPS as required by Serve. Verify you have permission to use remote access on that network.
2. Obtain the Mac's exact Tailscale DNS hostname and the absolute Tailscale CLI executable path. The CLI must already be installed and authenticated. Do not paste private keys, cookies or pairing URLs into issues.
3. In a **private, uninstalled copy** of [cordis.patch.yml](cordis.patch.yml), fill `hostname` and `tailscalePath`. Keep `legacyTakeover: false`; legacy adoption is only for the known predecessor wrapper, not arbitrary services. Do not commit the configured copy.
4. Have the DSH configuration owner add that hostname to the existing Connection `trustedHosts`, **preserving all existing Connection fields and hosts** through the supported configuration editor/approved configuration bundle. This package intentionally does not perform that change. Do not copy a replacement Connection block over unknown settings, disable authentication or use wildcard hosts. Validate compatibility before activation; schedule disruptive configuration changes for a safe time.
5. When prerequisites are ready, set `disabled: false` in the private package patch, then use **Plugins → Add plugin** with that directory, or ask the DSH assistant to install it through its plugin manager. No manual profile package-manager writes are needed. Read any pending/restart/failure result; installation does not itself prove access works. Do not force a restart while work is active.
6. A fresh installation starts with remote access **off**. In **Remote access**, explicitly choose **Turn on remote access**, check the status, then choose **Pair a new device** and accept the full-owner warning. On the phone, open the one-use link or scan the QR code. Afterwards bookmark the clean HTTPS address, not the pairing link.

Do not co-install this candidate with the predecessor `@local/remote-access-plugin`: they own the same service/UI/API and Serve root. Migration is not automatic. First pause and remove the old bundle through the plugin manager, verify its owned route cleanup, and then install the candidate at an agreed maintenance time. The candidate uses separate storage and refuses to claim an unknown leftover route. Rollback likewise needs deliberate removal/reinstallation, not a hot edit of an installed directory.

## Day-to-day behavior and recovery

- **Refresh status** observes state; **Check and repair** retries an already enabled setup. Neither operation pairs a new device.
- Startup restores a saved enabled preference. If Tailscale is not ready, status can remain offline until the user retries; there is no unattended recovery supervisor in this preview.
- Hiding the pairing panel clears the displayed secret; only explicit cancellation invalidates an unused link before expiry.
- **Turn off remote access** closes this route and disconnects remote clients. It does not revoke DSH cookies. Returning to the Mac may be necessary to re-enable it.
- If an existing Serve route is unknown, stop and inspect it. Do not run `serve reset` or delete other services to force installation.
- For repeated reconnects, compare native DSH, proxy diagnostics and `tailscale ping`/`netcheck`. Do not infer mobile latency from proxy timing.

The separate experimental heartbeat override and unpublished core first-page optimization from local development are **not included**. This bundle never changes Gateway heartbeat, restarts Desktop, or updates itself. Keep a last-known-good version and read the plugin manager's actual outcome.

## Tests and limitations

```bash
node --test controller.test.mjs plugin.test.mjs service.test.mjs diagnostics.test.mjs runtime-contract.test.mjs release.test.mjs
node scripts/check-release.mjs
```

Tests use fake CLI commands and disposable loopback servers, not your real Tailscale settings or login. Two installed-runtime checks skip without `DSH_INSTALL_DIR`; when that variable points inside Desktop ASAR, run with the supplied ASAR-aware Electron executable and `ELECTRON_RUN_AS_NODE=1`. CI without DSH does not prove live integration. See [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) for remaining acceptance gates.

No per-browser revocation, roles, password login, device inventory, application relay, mobile-wide CSS replacement, guaranteed weak-network recovery, or full security audit. One Serve HTTPS root on port 443 is supported. Multiple instances or simultaneous external edits of that route are unsupported. Tailscale configuration has no cross-process compare-and-swap; ownership checks reduce but cannot eliminate races.

## License

MIT for original plugin code, maintained by [Yingming-Mao](https://github.com/Yingming-Mao); the vendored QR encoder retains its MIT notice. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
