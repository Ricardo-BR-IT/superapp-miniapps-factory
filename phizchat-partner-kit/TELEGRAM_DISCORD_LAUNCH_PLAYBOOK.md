# Telegram, AdsGram & Discord — Launch Playbook Operacional

Guia passo a passo com comandos exatos para publicar, monetizar e escalar os Mini-Apps **Engenharia & Campo Pocket** (Telegram + PhizChat + AdsGram + Stars) e **Discord Server Ops & AI Guard** (Discord Embedded Activity + Bot + Premium App Subscriptions).

---

## 1. Telegram Mini App Setup (`@BotFather`)

Abra o chat oficial com **[@BotFather](https://t.me/BotFather)** no Telegram e execute exatamente na ordem abaixo:

### 1.1 Criar Bot & Mini App
```text
/newbot
Engenharia & Campo Pocket
EngCampoPocketBot
```
Salve o `BOT_TOKEN` gerado. Em seguida, registre o Web App:
```text
/newapp
@EngCampoPocketBot
Engenharia & Campo Pocket
10 calculadoras técnicas 100% offline (NEC, HVAC, Agro, LTL, CNC, IV, Concreto, RF, Solar, Naval) com Memória de Cálculo para grupos.
<upload foto 640x360 dark-mode>
/empty
https://miniapps.superappfactory.br/eng-campo-pocket/index.html
app
```
> Seu deep link oficial ficará ativo em: `https://t.me/EngCampoPocketBot/app?startapp=ref_<uid>_<calc>`

### 1.2 Configurar Botão de Menu, Comandos & Inline Mode (Viral Loop)
```text
/setmenubutton
@EngCampoPocketBot
https://miniapps.superappfactory.br/eng-campo-pocket/index.html
📐 Abrir Calculadoras
```
```text
/setcommands
@EngCampoPocketBot
start - Abrir Engenharia & Campo Pocket (10 calculadoras offline)
calc - Escolher calculadora técnica direta
pro - Assinar Plano Pro (150 Telegram Stars / mês)
help - Lista de fórmulas e suporte
```
```text
/setinline
@EngCampoPocketBot
Enviar Memória de Cálculo para o grupo...
```

### 1.3 Emitir Fatura Telegram Stars (`150 XTR`) via Bot API
Use `currency: "XTR"` e `provider_token: ""` (string vazia obrigatória para Telegram Stars):
```bash
curl -X POST "https://api.telegram.org/bot${BOT_TOKEN}/createInvoiceLink" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Engenharia & Campo Pro (30 dias)",
    "description": "Laudo Técnico PDF sem marca d agua, zero anúncios e presets ilimitados.",
    "payload": "eng_campo_pro_monthly_stars",
    "provider_token": "",
    "currency": "XTR",
    "prices": [{"label": "Assinatura Mensal Pro", "amount": 150}]
  }'
```

---

## 2. Diretórios de Descoberta (`tapps.center` & `FindMini.app`)

### 2.1 Submissão no `tapps.center` (Telegram Apps Center Oficial)
1. Acesse **https://tapps.center** e clique em **Submit App** (via bot `@tapps_bot`).
2. Preencha os campos obrigatórios:
   - **Bot Username:** `@EngCampoPocketBot`
   - **Mini App URL:** `https://t.me/EngCampoPocketBot/app`
   - **Category:** `Tools & Utilities`
   - **Tags:** `engineering, offline, nec, hvac, solar, cnc, construction, calculator`
   - **Languages:** `Portuguese (pt-BR), English (en)`
   - **Monetization:** `Telegram Stars + AdsGram`
3. Anexe 3 screenshots verticais (`720x1280` dark-mode): (1) VoltMaster NEC, (2) Cartão Viral de Memória de Cálculo, (3) Modal Pro Stars/Pix.

### 2.2 Submissão no `FindMini.app`
1. Acesse **https://findmini.app/submit** (ou via `@FindMiniBot`).
2. Informe o handle `@EngCampoPocketBot`, selecione **Offline Ready = Yes** e destaque o botão viral de compartilhamento inline para grupos de obra/engenharia.

---

## 3. AdsGram Publisher & `blockId` Setup

1. Cadastre sua conta Publisher em **https://partner.adsgram.ai** e crie a plataforma vinculada ao `@EngCampoPocketBot`.
2. Crie um **Ad Block** do tipo **Interstitial / Rewarded**:
   - **Block Name:** `EngCampo Free Calc Interstitial`
   - **Block ID gerado:** substitua `int-eng-campo-pocket-01` em `miniapps/eng-campo-pocket/index.html` e `telegram-manifest.json`.
   - **Cadência configurada:** 1 exibição leve a cada 3 trocas/cálculos gratuitos (usuários Pro têm `AdsGram` 100% desativado).
3. Verifique o script oficial já incluído no `<head>`:
   ```html
   <script src="https://sad.adsgram.ai/js/sad.min.js" async></script>
   ```
4. Configure o saque em **TON / USDT** no painel AdsGram (liquidação semanal automática).

---

## 4. Discord Developer Portal — Activity, Bot & Premium SKU Setup

### 4.1 Criar Aplicação & Embedded Activity
1. Acesse **https://discord.com/developers/applications** → **New Application** → nome: `Discord Server Ops & AI Guard`.
2. Em **Activities → Settings**, habilite **Enable Activities**.
3. Em **Activities → URL Mappings**, adicione:
   - Prefix `/` → `miniapps.superappfactory.br/discord-server-ops-guard`
   - Prefix `/api` → `opsguard-bot.superappfactory.br`
4. Em **General Information**, configure:
   - **Interactions Endpoint URL:** `https://opsguard-bot.superappfactory.br/interactions`
   - Copie o **Public Key (Ed25519)** e defina `DISCORD_PUBLIC_KEY` no ambiente do servidor Node.js (`bot/index.js`).

### 4.2 Registrar Slash Commands Globais via Discord REST API
```bash
export DISCORD_APP_ID="<SEU_APPLICATION_ID>"
export DISCORD_BOT_TOKEN="<SEU_BOT_TOKEN>"

curl -X PUT "https://discord.com/api/v10/applications/${DISCORD_APP_ID}/commands" \
  -H "Authorization: Bot ${DISCORD_BOT_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @<(node -e "const m=require('./miniapps/discord-server-ops-guard/discord-manifest.json'); console.log(JSON.stringify(m.bot.slash_commands));")
```

### 4.3 Configurar Discord Premium App Subscriptions (85% Rev Share em USD)
1. No Developer Portal, abra **Monetization → Get Started** e complete o onboarding **Stripe Connect** (recebimento direto em USD com **85% de repasse líquido ao desenvolvedor**).
2. Em **Monetization → Subscriptions → Create SKU**, crie exatamente os 2 SKUs de servidor (Guild Subscription, `type: 5`):
   - **SKU 1 (`Pro Server`)**:
     - Nome: `Pro Server`
     - Preço: **`$9.99 / month`** (líquido desenvolvedor: `$8.49/mês`)
     - Benefícios: Leak Shield ilimitado + DecisionVault SHA-256 export + EscalateBridge 500 tickets/mês.
   - **SKU 2 (`Enterprise Server`)**:
     - Nome: `Enterprise Server`
     - Preço: **`$29.99 / month`** (líquido desenvolvedor: `$25.49/mês`)
     - Benefícios: DLP customizado + SOC2 Dual-Approval AccessGate com JIT TTL + P0 War-Room.
3. Copie os dois `sku_id` gerados pelo Discord e configure as variáveis de ambiente do bot:
   ```bash
   export DISCORD_SKU_PRO_SERVER="<SKU_ID_PRO>"
   export DISCORD_SKU_ENTERPRISE_SERVER="<SKU_ID_ENTERPRISE>"
   export DISCORD_PUBLIC_KEY="<PUBLIC_KEY_ED25519>"
   export PORT=8787
   node miniapps/discord-server-ops-guard/bot/index.js
   ```
4. Atualize os mesmos `sku_id` nos botões `startDiscordPurchase(...)` de `miniapps/discord-server-ops-guard/index.html` e envie o App para revisão do **Discord App Directory**.
