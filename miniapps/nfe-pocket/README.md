# FiscalZap — NFe Pocket (Mini-App #1)

Mini-App mobile-first (dark mode, max-width 480px) para consulta de **NF-e / NFC-e de 44 dígitos** integrada à API em produção **`https://sefaz-ai-nfe-api.onrender.com/api/v1/nfe/fetch`**, com fallback offline validado e suporte nativo multi-plataforma.

## Recursos Principais
- **Validador Mod-11 em Tempo Real**: decodifica UF, AAMM, CNPJ, Modelo (55/65), Série, Número e valida o Dígito Verificador instantaneamente.
- **Scanner & Chave Exemplo**: botão 1-clique com 3 chaves válidas (Mod-11) + leitura via câmera (`pz.scanCode` no PhizChat, `Telegram.WebApp.showScanQrPopup` no Telegram).
- **3 Abas Especializadas**:
  1. **Resumo IA (-90,7% tokens)**: economia de tokens de XML bruto para resumo estruturado + auditoria fiscal automática.
  2. **DANFE Visual**: layout DANFE pronto para visualização mobile e impressão/PDF (`window.print()`).
  3. **XML Oficial**: pré-visualização, cópia em 1 clique e download `<chave>-nfe.xml`.
- **Freemium & Paywall Multi-Canal**:
  - 5 consultas grátis/mês com barra de progresso persistida por mês.
  - **Stripe Live**: Starter R$ 39/mês (`https://buy.stripe.com/8x214pgMF3lU3tWcEr9MY00`) e Pro R$ 129/mês (`https://buy.stripe.com/00w6oJdAt1dM9Skawj9MY01`).
  - **Telegram Stars**: `199 XTR/mês`.
  - **PhizPay** (`pz.requestPayment`) + **Pix** (`souza@usa.com`) + **AdsGram Rewarded Ad** (+2 consultas extras).
- **Compartilhamento Viral**: botão *"Enviar Resumo da NF-e no Chat"* via `Telegram.WebApp.switchInlineQuery`, `pz.shareAppMessage`, Web Share API ou área de transferência.

## Arquivos do Pacote
- `index.html` — Aplicação HTML5+CSS+JS completa (carrega `../../sdk/platform-bridge.js` com fallback inline).
- `phizclip.json` — Manifesto oficial PhizChat Mini-App (`pz.*`).
- `telegram-manifest.json` — Configuração BotFather, comandos, Stars `XTR` e AdsGram.
- `whatsapp-flow.json` — Meta WhatsApp Flows v6.0 JSON (`NFE_INPUT` -> `NFE_RESULT` / `PLAN_UPGRADE`).
