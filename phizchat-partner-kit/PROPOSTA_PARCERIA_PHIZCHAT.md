# Proposta de Parceria Pioneira — Ecossistema PhizClip & PhizPay

**Destinatário:** Phiz App LTDA — Equipe de Ecossistema PhizClip, Parcerias Estratégicas & PhizPay  
**Assunto Sugerido (E-mail Executivo):** `[Parceria PhizClip Pioneira] 4 Mini-Apps Brasileiros Prontos no Dia 1 com PhizPay Nativo`  
**Status:** Pronto para Onboarding Técnico & Homologação Imediata  

---

## 1. E-mail Executivo de Apresentação (Pronto para Envio)

> **Assunto:** Parceria PhizClip Pioneira — 4 Mini-Apps de Utilidade Brasileira prontos no Dia 1 (100% `pz.*` + PhizPay)
>
> Olá, Equipe **Phiz App LTDA / PhizClip & PhizPay**,
>
> Acompanhamos de perto a consolidação do **PhizChat** como o primeiro SuperApp brasileiro de mensagens com arquitetura nativa de Mini-Apps (**PhizClips**) e pagamentos integrados (**PhizPay**).
>
> Desenvolvemos uma suíte de **4 PhizClips de alta utilidade e retenção diária voltados especificamente ao público brasileiro**, todos já implementados com a camada nativa `pz.*` (`pz.env`, `pz.getSystemInfo`, `pz.canIUse`, `pz.onAppShow`, `pz.onAppHide`, `pz.scanCode`, `pz.requestPayment`, `pz.shareAppMessage`), prontos para homologação imediata no Dia 1:
>
> 1. **FiscalZap / NFe Pocket** — Leitura instantânea de QR Code NFC-e/NF-e via `pz.scanCode`, divisão inteligente de conta para grupos, conferência fiscal e simulador MEI/Simples/Reforma Tributária (IBS/CBS).
> 2. **Radar de Leilões Caixa & PNCP** — Descoberta de imóveis de leilão da Caixa e oportunidades públicas do PNCP com calculadora de viabilidade/margem de arremate e alertas compartilháveis em grupos.
> 3. **Engenharia & Campo Pocket** — 10 calculadoras técnicas 100% offline (Elétrica NEC, HVAC, Agro, Logística, CNC, UTI, Obra Civil, RF, Solar Off-Grid e Naval) com viral loop nativo de **"Memória de Cálculo para o Grupo"** via `pz.shareAppMessage`.
> 4. **AI Web & Price Spy** — Monitoramento de quedas de preço, comparador de ofertas e alertas instantâneos para grupos de compras e revendedores.
>
> **Nossa proposta de contrapartida mútua:**
> - **Nós entregamos:** 4 PhizClips auditados, 100% compatíveis com o runtime `pz.*`, checkout **exclusivamente via PhizPay/Pix** (zero evasão para links externos), conformidade total LGPD e suporte técnico dedicado para a equipe Phiz.
> - **Solicitamos em troca:** Destaque na vitrine **Featured Store / Parceiros Pioneiros do PhizClip** no lançamento, acesso antecipado ao sandbox/homologação `PhizPay` e co-marketing nas comunicações oficiais de desenvolvedores.
>
> Podemos agendar uma demonstração técnica de 15 minutos ainda esta semana ou enviar imediatamente os 4 pacotes `.zip` + dossiê de conformidade `pz.*`?
>
> Atenciosamente,  
> **Diretoria de Produto & Engenharia — SuperApp MiniApps Factory**

---

## 2. Portfólio dos 4 PhizClips Prontos no Dia 1

| # | PhizClip | Vertical & Dor Brasileira | APIs `pz.*` Principais | Monetização PhizPay (BRL/Pix) | Motor Viral em Grupos PhizChat |
|---|---|---|---|---|---|
| 1 | **FiscalZap / NFe Pocket** | Varejo, MEI, Autônomos & Grupos (leitura NFC-e + divisão de conta + imposto) | `pz.scanCode`, `pz.requestPayment`, `pz.shareAppMessage` | R$ 14,90/mês (Exportação Contábil + NF-e ilimitada) | Cartão de rateio da nota fiscal enviado no grupo com botão *"Pagar minha parte via PhizPay"* |
| 2 | **Radar de Leilões Caixa & PNCP** | Investidores de imóveis, corretores e licitantes públicos | `pz.shareAppMessage`, `pz.requestPayment`, `pz.onAppShow` | R$ 29,90/mês (Alertas prioritários + Dossiê de viabilidade) | Card de oportunidade (desconto %, lance mínimo e ROI estimado) compartilhado em grupos de investimento |
| 3 | **Engenharia & Campo Pocket** | Eletricistas, engenheiros, agrônomos, obras, solar e técnicos de campo | `pz.shareAppMessage`, `pz.requestPayment`, `pz.getSystemInfo` | R$ 19,90/mês (Laudo Técnico PDF sem marca d'água + zero ads) | Botão **"📤 Enviar Memória de Cálculo para o Grupo"** com parâmetros, fórmula e deep link de convite |
| 4 | **AI Web & Price Spy** | Compradores, caçadores de ofertas e grupos de varejo/afiliados | `pz.shareAppMessage`, `pz.requestPayment`, `pz.canIUse` | R$ 19,90/mês (Monitoramento contínuo + alertas multi-loja) | Alerta de queda de preço formatado com histórico e comparação direta para grupos de compras |

---

## 3. Compromissos Técnicos, Comerciais & LGPD

- **Retenção 100% In-App (Zero Link Out):** Todos os fluxos de pagamento utilizam exclusivamente `pz.requestPayment` (PhizPay/Pix), maximizando o TPV dentro do PhizChat.
- **Performance Extrema (< 150 KB por pacote):** Bundle HTML5/JS puro sem frameworks pesados, abertura instantânea (< 300ms) mesmo em redes 3G/4G brasileiras e operação **100% offline** para o módulo de Engenharia & Campo.
- **Conformidade LGPD (Lei nº 13.709/2018):** Processamento local-first no dispositivo do usuário, minimização de dados pessoais, ausência de rastreadores de terceiros invasivos e política de privacidade explícita em `pt-BR`.
- **SLA de Parceiro Pioneiro:** Correção de qualquer ajuste de compatibilidade do SDK `pz.*` em até **24 horas úteis** e participação ativa no programa de feedback da equipe de engenharia do PhizChat.

---

## 4. Próximos Passos para Onboarding

1. **Validação Técnica (`PHIZCLIP_PZ_API_COMPLIANCE.md`):** Revisão pela engenharia PhizChat da matriz completa de chamadas `pz.*`.
2. **Credenciamento Sandbox PhizPay:** Emissão dos `appId` e `merchantId` de homologação para os 4 PhizClips.
3. **Upload dos Pacotes `.zip`:** Submissão dos 4 arquivos validados em `dist/` para revisão editorial.
4. **Go-Live em Destaque:** Publicação coordenada na vitrine **Featured Store** do PhizChat.
