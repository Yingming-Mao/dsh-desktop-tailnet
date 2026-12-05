# Security and trust model

## Intended use

Single-owner access to an existing DSH Desktop from devices the owner controls. This is not a multi-user gateway, read-only share, Internet-facing service or security sandbox. The package is experimental and pins one tested DSH release; no external security audit has been performed.

## Trust boundaries

1. The owner trusts the local DSH process, this plugin, the OS and installed Tailscale client.
2. Tailscale transport and tailnet access policy control network reachability. DERP relays carry WireGuard-encrypted traffic; this plugin does not add a separate end-to-end encryption layer or protect against a compromised endpoint.
3. Tailscale Serve terminates private HTTPS and forwards to the IPv4 loopback proxy. The proxy preserves the external Host/Origin, strips hop headers, and tightens browser cookies to Secure, host-only, Path=/.
4. DSH authenticates application requests. Successful one-use pairing exchanges the process token locally for the original DSH browser cookie. The token is never delivered to the phone by this plugin; the browser necessarily receives an owner cookie.
5. The proxy is not an API allowlist. A paired browser can use the full native DSH owner surface, including future capabilities added by that DSH version.

## Pairing and revocation

- Only an authenticated browser owner can create a link after explicit confirmation. Each link is random 32-byte base64url, one-use, expires within five minutes and exists only in process memory. Reserving before asynchronous work prevents double redemption.
- The link is a bearer secret. Do not share it, include it in public screenshots, or send it to preview/scanning services. A browser/link preview can consume it; generate a new one if needed. No-store and no-referrer headers do not guarantee erasure from browser history, clipboard or screenshots.
- Expiration/revocation applies to the **unused link**, not cookies already issued. There is no per-device cookie revocation API in this plugin. Pausing/closing the route cuts reachability but does not revoke login; previously authenticated browsers can return when access resumes.
- For a lost/compromised device, immediately pause remote access from a trusted local client, revoke the device/access in Tailscale, and follow the exact installed DSH version's documented credential revocation process. Do not assume removing this plugin destroys issued credentials.
- Agent-facing tools expose status/pause only. This does not confine an agent that already has owner access, permission to execute shell commands, or other privileged APIs.

## Defaults and failure behavior

The shipped row is disabled and unconfigured. A fresh storage namespace defaults to access off; enabling the plugin is distinct from the user's explicit enable-access action. It never broadens trustedHosts, binds a public listener, enables Funnel, installs Tailscale or restarts Desktop. Configured legacy adoption is off by default. Unknown routes, malformed state and ownership conflicts fail closed for new access. Existing DSH/Tailscale services are not globally reset.

Settings are deployment-sensitive. Connection config edits and plugin replacement may interrupt the Host/client; do not hot-reload core services on an active work session. Restart only with the operator's explicit agreement.

## Retained data

Durable storage contains only enabled preference and route ownership data (hostname, local proxy origin, exact Serve configuration). It contains no pairing code, launch token or cookie. Diagnostics contain fixed numeric/enumerated aggregates, not request history; they are process-memory-only. Status still exposes host and route metadata to authorized owners.

The aggregate HTTP timing measures local forwarding, not phone receipt or browser rendering. WS close-source labels are observations, not protocol close codes or proof of root cause. Host logging or unrelated middleware is outside this plugin's no-body-log claim.

## Known limitations

- No independent rate limiter or denial-of-service defense; relies on restricted tailnet reachability, high-entropy pairing and native authentication. Never expose it to an untrusted public network.
- No guest roles, individual-device management or credential expiry policy of its own.
- Only one exclusive Serve HTTPS root is supported. CLI checks cannot make an atomic transaction with another process modifying Serve; do not run competing managers.
- An offline Tailscale client at startup may require user-triggered repair. No promise of uninterrupted mobile background operation, direct routing, mainland-China performance or recovery from every fault.
- Tested predecessor integration is macOS + one DSH release. The sanitized, default-off candidate requires a clean-install acceptance run; tests do not certify security.

## Reporting a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/Yingming-Mao/dsh-desktop-tailnet/security/advisories/new) for this repository. Maintainer: [Yingming-Mao](https://github.com/Yingming-Mao). If the private form is unavailable, open a public issue asking for a private contact **without vulnerability details or secrets**, and wait for a private channel. Do not post credentials, pairing links, cookies, tailnet identities or private logs in a public issue. Non-sensitive reproduction steps should use synthetic devices and disposable local test servers. Publish privately reported details only after coordinated assessment and remediation.
