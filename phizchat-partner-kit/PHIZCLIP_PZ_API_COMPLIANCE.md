# PhizClip `pz.*` API Compliance & Technical Mapping

Este documento detalha o mapeamento técnico completo de todas as chamadas à API nativa `pz.*` do **PhizChat (`PhizClip`)** utilizadas nos **4 PhizClips Brasileiros** da suíte **SuperApp MiniApps Factory**, incluindo políticas de detecção de capacidades (`pz.canIUse`), ciclo de vida, tratamento de falhas e fallback seguro.

---

## 1. Matriz de Uso das APIs `pz.*` por PhizClip

| API `pz.*` | Finalidade Técnica | FiscalZap / NFe Pocket | Radar Leilões Caixa & PNCP | Engenharia & Campo Pocket | AI Web & Price Spy |
|---|---|:---:|:---:|:---:|:---:|
| `pz.env` | Detecção de ambiente (`production` / `sandbox`), versão do host e diretório de cache local | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório |
| `pz.getSystemInfo` | Leitura de `screenWidth`, `safeArea`, `theme` (dark/light), `language` (`pt-BR`) e `platform` (iOS/Android) | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório |
| `pz.canIUse` | Feature-detection defensivo antes de invocar câmera, pagamento ou compartilhamento | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório |
| `pz.onAppShow` | Restauração de estado, leitura de parâmetros de deep link (`query.calc`, `query.ref`, `query.lot`) e atualização de entitlement | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório |
| `pz.onAppHide` | Persistência imediata do estado em `localStorage` / cache offline e liberação de timers | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório | ✅ Obrigatório |
| `pz.scanCode` | Leitura nativa de QR Code da NFC-e / chave de acesso NF-e (44 dígitos) e códigos de barras EAN-13 | ✅ Principal | ➖ Não usa | ➖ Opcional (etiqueta equipamento) | ✅ Leitor EAN-13 |
| `pz.requestPayment` | Checkout nativo **PhizPay / Pix** para assinatura Pro e desbloqueio de relatórios sem sair do PhizChat | ✅ R$ 14,90/mês | ✅ R$ 29,90/mês | ✅ R$ 19,90/mês | ✅ R$ 19,90/mês |
| `pz.shareAppMessage` | Compartilhamento nativo de cards ricos em grupos PhizChat com deep link de retorno (`path` + `ref`) | ✅ Rateio Cupom | ✅ Card Leilão | ✅ Memória de Cálculo | ✅ Alerta Oferta |

---

## 2. Contrato de Integração & Payloads Padronizados (`sdk/platform-bridge.js`)

Todos os 4 PhizClips consomem a camada unificada `platform-bridge.js` (com fallback embutido para execução offline standalone), garantindo comportamento determinístico:

### 2.1 Inicialização & Feature Detection (`pz.env`, `pz.getSystemInfo`, `pz.canIUse`)
```javascript
if (typeof window.pz !== 'undefined') {
  const env = window.pz.env || {};
  const canScan = typeof window.pz.canIUse === 'function' ? window.pz.canIUse('scanCode') : false;
  const canPay = typeof window.pz.canIUse === 'function' ? window.pz.canIUse('requestPayment') : false;

  if (typeof window.pz.getSystemInfo === 'function') {
    window.pz.getSystemInfo({
      success(info) {
        document.documentElement.dataset.theme = info.theme || 'dark';
        document.documentElement.dataset.safeTop = String((info.safeArea && info.safeArea.top) || 0);
      }
    });
  }
}
```

### 2.2 Ciclo de Vida & Deep Linking (`pz.onAppShow`, `pz.onAppHide`)
```javascript
if (window.pz && typeof window.pz.onAppShow === 'function') {
  window.pz.onAppShow((options) => {
    const query = (options && options.query) || {};
    // Ex.: phizchat://phizclip/phizclip-eng-campo-pocket?calc=voltmaster&ref=pz_9821
    if (query.calc) selectCalculator(query.calc);
    if (query.ref) trackReferralAttribution(query.ref);
  });
}

if (window.pz && typeof window.pz.onAppHide === 'function') {
  window.pz.onAppHide(() => {
    persistOfflineState();
  });
}
```

### 2.3 Scanner Nativo (`pz.scanCode`) — FiscalZap & Price Spy
```javascript
if (window.pz && window.pz.canIUse && window.pz.canIUse('scanCode')) {
  window.pz.scanCode({
    onlyFromCamera: false,
    scanType: ['qrCode', 'barCode'],
    success(res) {
      // res.result -> URL QR Code NFC-e SEFAZ ou EAN-13
      handleScannedPayload(res.result);
    },
    fail(err) {
      showFallbackManualInput(err);
    }
  });
}
```

### 2.4 Checkout PhizPay / Pix (`pz.requestPayment`)
```javascript
window.pz.requestPayment({
  skuId: 'eng_campo_pro_monthly_brl',
  amountCents: 1990,
  currency: 'BRL',
  description: 'Engenharia & Campo Pro — Mensal (Laudo PDF + Sem Anúncios)',
  success(receipt) {
    activateProEntitlement(receipt);
  },
  fail(err) {
    notifyPaymentCancelled(err);
  }
});
```

### 2.5 Compartilhamento Viral em Grupos (`pz.shareAppMessage`)
```javascript
window.pz.shareAppMessage({
  title: '📐 Memória de Cálculo: VoltMaster NEC (Queda de Tensão 2.4%)',
  desc: 'Confira os parâmetros completos e simule direto no PhizChat.',
  path: 'index.html?calc=voltmaster&ref=pz_user_123'
});
```

---

## 3. Tabela de SKUs PhizPay (BRL / Pix)

| PhizClip `appId` | `skuId` | Preço (BRL) | Entregável Desbloqueado |
|---|---|---:|---|
| `phizclip-fiscalzap-nfe` | `fiscalzap_pro_monthly_brl` | R$ 14,90 | Leituras ilimitadas + exportação CSV/PDF contábil + simulador IBS/CBS |
| `phizclip-radar-leiloes-pncp` | `radar_leiloes_pro_monthly_brl` | R$ 29,90 | Alertas em tempo real Caixa/PNCP + calculadora de ROI líquido completa |
| `phizclip-eng-campo-pocket` | `eng_campo_pro_monthly_brl` | R$ 19,90 | Laudo Técnico em PDF sem marca d'água + remoção de anúncios + presets |
| `phizclip-ai-price-spy` | `price_spy_pro_monthly_brl` | R$ 19,90 | Monitoramento contínuo de produtos + alertas de queda para grupos |

---

## 4. Checklist de Segurança & Homologação PhizClip

- [x] **Zero `eval()` / Zero código dinâmico remoto:** 100% do JS é estático e auditável dentro do pacote `.zip`.
- [x] **Permissões Mínimas Declaradas:** Cada `phizclip.json` solicita estritamente as APIs `pz.*` que invoca.
- [x] **Graceful Degradation:** Chamadas `pz.*` sempre protegidas por `pz.canIUse` e blocos `try/catch` para manter estabilidade em versões anteriores do cliente PhizChat.
- [x] **Privacidade & LGPD:** Nenhum CPF, chave de nota fiscal ou dado sensível é transmitido a terceiros sem consentimento explícito; cálculos técnicos rodam 100% client-side.
