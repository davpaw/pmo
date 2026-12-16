# Local UI launcher setup

The developer selector is `npm run ui`; its guide is [UI-LAUNCHER.md](../../../docs/UI-LAUNCHER.md). This is local developer tooling, separate from institutional activation.

Optional external configuration is `.data/ui-launcher/tools.json` in the chosen HigherEd checkout, or an explicit `--config` file. Record only tool IDs/titles, credential-free URLs, executable/argument arrays, checkout directories and readiness timeout. The operator reviews these local commands before use; nothing scans or executes adjacent repositories automatically. A URL-only entry opens an already managed tool. A command entry owns only its started child group and requires a loopback address.

Use each tool's existing secret store and setup process. Record a credential's reference and rotation owner there, never a value in launcher JSON or argv. Rotation is performed in that owning tool/secret store; restart its managed process when that tool requires it, without editing the launcher command to embed credentials. The launcher introduces no credential. Existing Atlas TLS and key setup remain authoritative.

Validate with `npm run ui -- --config /path/tools.json --list`, then choose the intended ID with `--no-open` to check readiness and the printed checkout/URL. Verify backend/login health separately. Remove entries or the local file to remove configuration; stop only owned children with Ctrl+C. Never stop an unrelated service merely because a port is occupied.
