# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems.

Report them privately through GitHub instead: **Security → Report a vulnerability** on this repository. Include the steps to reproduce the issue, the version or commit you tested, and the impact you expect.

You'll get an acknowledgement within 7 days. Fixes are released as soon as they are ready, and you'll be credited unless you'd rather not be.

## Supported versions

TIMS is in early development. Only the latest commit on `main` receives security fixes.

## Design

[`docs/SECURITY-DESIGN.md`](docs/SECURITY-DESIGN.md) explains how TIMS handles sign-in, sessions and roles, and how it addresses each risk in the OWASP Top 10:2025.
