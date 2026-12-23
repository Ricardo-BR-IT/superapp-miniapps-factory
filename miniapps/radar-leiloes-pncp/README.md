# Radar de Leilões Caixa & Dispensas PNCP (Mini-App #2)

Mini-App mobile-first (dark mode, max-width 480px) alimentado com os **12 deals autênticos dos 10 feeds brasileiros** extraídos de `mined_dealflow_opportunities.json`:
- **PNCP Dispensas Eletrônicas (Art. 75 Lei 14.133/21)** & Pregões TI/Saúde/FNDE
- **Imóveis Caixa Econômica Federal (>40% desconto)** (Freguesia/RJ, Sorocaba/SP, Terreno BR-381 Betim/MG)
- **Receita Federal e-CAC (SLE)** (Lote Viracopos iPhones 15 Pro Max + MacBooks Air M2)
- **Veículos Judiciais (<50% FIPE)** (Hilux SRX 4x4 2023 2ª Praça)
- **Falências & Maquinário Industrial** (Centro de Usinagem ROMI D800 CNC)
- **Precatórios TRF** (Precatório Federal União Orçamento 2027, 48% deságio)

## Fluxo de Monetização & Crescimento
- **Camada Gratuita**: exibe todos os lotes de ontem desbloqueados + **AdsGram Rewarded Ad** (*"Assistir anúncio curto para liberar +1 Dossiê VIP de Hoje"*).
- **Paywall Alertas 07h00 VIP**: `250 Telegram Stars/mês (XTR)`, planos `R$ 49/mês` (Essencial) e `R$ 97/mês` (All-Access) via **Stripe**, **PhizPay** e **Pix (`souza@usa.com`)**.
- **Dossiê Executivo de Risco & Margem Líquida**: modal em 1 clique com decomposição de custos ocultos (ITBI, comissão 5%, impostos, frete/rigging), link oficial do edital e **Simulador Interativo de Lance**.
- **Loop Viral**: *"Indique 1 amigo = +3 dias VIP grátis"* com contador persistido e compartilhamento nativo Telegram/PhizChat/Web.

## Arquivos do Pacote
- `index.html` — Aplicação completa com suporte a `../../sdk/platform-bridge.js` e fallback offline.
- `phizclip.json` — Manifesto PhizChat (`pz.requestPayment`, `pz.shareAppMessage`, `pz.openUrl`).
- `telegram-manifest.json` — BotFather menu, comandos, Stars `250 XTR` e AdsGram.
- `whatsapp-flow.json` — Meta WhatsApp Flows v6.0 JSON.
