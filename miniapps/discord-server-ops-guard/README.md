# Discord Server Ops & AI Guard (Embedded Activity + Bot)

Complete **Discord Embedded Activity** (`index.html`) + **Zero-Dependency Slash-Command Bot** (`bot/index.js`) built for engineering, DevOps, and SaaS teams operating inside Discord servers.

## Core Modules
1. **🛡️ PII & Secret Leak Shield**: Real-time redaction using Luhn credit card checksum validation, Brazilian CPF mod-11 check-digit validation, and secret regex detection (AWS `AKIA...`, OpenAI `sk-...`, Stripe `sk_live_...`, GitHub `ghp_...`, Discord Bot Tokens, PEM Private Keys).
2. **🗳️ DecisionVault**: Interactive channel polls and formal architecture decisions sealed with a chained **SHA-256 tamper-evident audit hash** and JSON/Markdown log export.
3. **🎫 EscalateBridge & 🔐 AccessGate**: P0–P3 SLA incident ticket triage routing + SOC2-style just-in-time role elevation gate enforcing anti-self-approval, dual approvers for privileged roles, and automatic TTL expiration.

## Native Discord Monetization (85% Developer Revenue Share in USD)
- **Pro Server (`$9.99/mo` → `$8.49` net USD)**: Unlimited channel Leak Shield, DecisionVault SHA-256 audit export, EscalateBridge SLA routing.
- **Enterprise Server (`$29.99/mo` → `$25.49` net USD)**: Custom DLP regex rules, SOC2 dual-approval AccessGate with JIT TTL & SIEM webhook, P0 War-Room automation.
- Uses Discord's native Premium Button (`style: 6`, `sku_id`) in bot replies and `discordSdk.commands.startPurchase({ sku_id })` inside the Embedded Activity.

## Quick Verification
```bash
node --check bot/index.js
node bot/index.js --self-test
```
