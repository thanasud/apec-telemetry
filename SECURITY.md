# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report vulnerabilities privately using GitHub's **"Report a vulnerability"** button under the repository's **Security** tab (GitHub Private Security Advisories).

Please include:

- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Any suggested remediation, if known

## Scope

In scope for security reports:

- Core telemetry and local IPC/HTTP handling (`core/`, `sidecars/`, `mcp/`, `hooks/`)
- Input/transcript/MCP metadata parsing and sanitization
- Cross-site scripting (XSS) or injection risks in the Sidecar / MCP App UI (`ui/`, `dist/index.html`)
- Unintended exposure of local Antigravity data over network interfaces

## Local-Only Architecture Note

APEC Telemetry is a **local-only** Antigravity plugin. It reads local Antigravity transcripts, local Language Server metadata, and local MCP/skill definitions on your machine, and does not send external network telemetry or analytics.
