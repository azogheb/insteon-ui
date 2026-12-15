# Security Policy

## Supported versions

insteon-ui is maintained on its latest release. Security fixes go into a new
patch release of the current minor version.

| Version | Supported |
| ------- | --------- |
| 0.4.x (latest; ≥ 0.4.2 strongly recommended) | ✅ |
| < 0.4 | ❌ |

Use `ghcr.io/bartei/insteon-ui:latest`, or pin a release and update when a
patch is out.

## Scope and deployment model

insteon-ui is designed for a **trusted home LAN**. It has **no built-in
authentication**: anyone who can reach its web port can read your link databases
and, once Read-only is switched off, change them. Don't expose it to the
internet. Put it behind a VPN or an authenticating reverse proxy if you need
remote access.

Your hub's login lives in `config/config.yaml` on the host. It is never sent to
the browser, and it isn't written to the logs or the audit log.

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them
privately through GitHub: **Security → Report a vulnerability** on
[this repository](https://github.com/bartei/insteon-ui/security/advisories/new).

Include what's affected, how to reproduce it, and its impact. You'll get an
acknowledgement within a week. A confirmed issue gets a fix in a patch release
and a published advisory crediting you, unless you'd rather stay anonymous. If a
report is declined, you'll get the reason.
