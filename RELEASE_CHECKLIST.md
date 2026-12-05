# Release gates

This repository is an **experimental source preview**, not a stable release or an npm publication. Public source review is separate from installation qualification: the open acceptance items below remain requirements before a stable release or broad compatibility/performance claims.

## Source-preview scope

- [x] Owner approved `Yingming-Mao/dsh-desktop-tailnet` and the MIT license for public source sharing.
- [x] Separate, allowlisted source tree; do not upload the original workspace, private configs, logs, images, reference clones or local experiment history.
- [x] Explicit hostname/CLI configuration, shipped row disabled, fresh access off, independent persistent namespace, legacy adoption off.
- [x] Full-owner authority, absence of device revocation, pinned DSH compatibility and safe migration/rollback documented.
- [x] Preserve third-party QR notices; publish no credentials or personal deployment defaults.
- [x] Keep heartbeat/core-history experiments out; no automatic host restart, update or authentication changes.
- [x] Provide dependency-free isolated tests, content checks and a read-only-permission CI workflow with pinned action commits.
- [x] Provide maintainer/repository metadata and a private vulnerability reporting link with safe fallback instructions.

The release operator must verify the actual repository visibility, uploaded commit/file inventory, private vulnerability reporting setting and CI result after pushing. A checked-in workflow is not evidence that CI executed; its run history is authoritative. The `private: true` npm field is deliberate and does not make the GitHub repository private.

## Required before a stable or ready-to-install release

- [ ] Clean installation of this exact candidate, preserving existing trustedHosts settings, confirming default-off behavior and avoiding concurrent remote plugins.
- [ ] Real iPhone acceptance: pairing, initial load, uploads, multiple chats, foreground reconnect, background/foreground, pause/resume and clear revocation limitations.
- [ ] DSH quit/relaunch and Tailscale-unavailable startup: user-triggered repair, route-conflict refusal, removal and rollback.
- [ ] Record the exact tested DSH/OS/Tailscale versions; expand compatibility only with evidence.
- [ ] Exercise the official CI workflow and inspect failures/skips before tagging a qualified release.
- [ ] Final security and package inventory review, including any new git history and configured-copy leakage.

## Required before performance claims

- [ ] Record cold/warm loads, route type, RTT and phone-visible timings on a controlled workload.
- [ ] Separate proxy overhead, static caching, application preparation and network transport costs.
- [ ] Perform comparable workloads before claiming superiority over another project. A comfortable report from one deployment is not an A/B benchmark.

## npm and operational deployment are separate decisions

Keep `private: true` for this GitHub source preview. An npm release requires explicit authorization, a confirmed available package name, package inventory review and deliberate removal of that guard. Do not add a downloader that auto-restarts DSH or silently changes authentication. Publishing this repository does not install it into the maintainer's running DSH.
