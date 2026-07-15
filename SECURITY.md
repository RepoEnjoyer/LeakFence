# Security policy

## Supported version

Security fixes are applied to the latest release and the `main` branch.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting feature from the repository's **Security** tab. Do not open a public issue for a vulnerability that could expose private information, bypass redaction, escape archive limits, execute code, or leak credentials.

Include safe reproduction steps using synthetic values. Do not attach a real repository, credential, identity term, or private document.

Ordinary bugs and false positives may use the issue templates, which also require removal of private data.

## Highest-priority security boundaries

- Matched values must never enter reports or uncaught error messages.
- Paths containing private terms must be redacted.
- Public configuration must reject private identity terms.
- Archive parsing must enforce traversal and expansion limits.
- The scanner must not make network requests or add telemetry.
