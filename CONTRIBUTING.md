# Contributing

Use Node 24.9+; ordinary isolated tests need no package install or external service. The only vendored dependency is the unchanged QR encoder with its retained MIT notice.

```bash
npm test
npm run check:release
```

Tests create fake controllers/CLI children and disposable loopback HTTP/WS servers. They must not read browser profiles, mint live DSH credentials, change real Tailscale Serve state or start a product server. `runtime-contract.test.mjs` uses installed public helper APIs only when `DSH_INSTALL_DIR` is available; those checks skip without an installation. If the installation is inside ASAR, run through its ASAR-aware Electron runtime. Do not report skips as passes.

Do not install or hot-edit a development copy into a working profile to run tests. Integration acceptance uses an explicitly authorized separate environment and real browser; unit tests, syntax checks or installation receipts are not visual/phone evidence. Coordinate critical service reloads with the operator and do not auto-restart the application.

Keep pairing/resume user-only in the tool interface, authentication native, the listener loopback-only and all forwarded bytes opaque. Test failure, cancellation, backpressure, route conflict, owner cleanup and retained-secret boundaries. Do not silently replay a mutating application request whose outcome is unknown. Client dictionary changes must update both JSON locales and the inlined loader dictionaries; the release checks pin parity.

The project does not accept configured deployment domains, private images/logs or credentials. Use synthetic fixtures. New platforms and DSH versions need explicit compatibility evidence before widening the manifest.
