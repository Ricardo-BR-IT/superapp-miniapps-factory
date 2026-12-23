# Engenharia & Campo Pocket — 10 Calculadoras Técnicas

Mini-App 100% offline-first (Telegram Mini App, PhizChat `PhizClip` e WhatsApp Flow) reunindo **10 calculadoras técnicas determinísticas** de campo em um único pacote ultra-leve com custo de servidor `$0.00/mês`.

## 10 Calculadoras Incluídas (`calculators.js`)
1. **VoltMaster NEC** — Queda de tensão 1Φ/3Φ (`VD = 2/√3 × K × I × L / CM`), ocupação de eletroduto EMT (NEC ≤40%), derating térmico e disjuntor contínuo 125%.
2. **DuctFlow Pro** — Duto redondo equivalente (`D_eq`), perda de carga (`ΔP`), velocidade (FPM), bulbo úmido/entalpia e capacidade térmica (`BTU/h` & TR).
3. **AgroMix Field** — Calibração de pulverizador (`GPA = GPM × 5940 / (MPH × espaçamento)`), volume de calda e dose de produto por tanque.
4. **FreightClass IQ** — Cubagem de pallets, densidade `PCF` e tabela completa de 13 faixas NMFC (Class 50 a 400).
5. **MachinistSpeeds** — Usinagem CNC (`RPM`, `IPM`, `MRR` e potência de spindle `HP/kW`) com 6 presets de ligas metálicas.
6. **MedInfuse Pro** — Infusão IV baseada em peso (`mcg/kg/min → mL/h`), gotejamento gravitacional (`gtt/min`) e concentração de solução.
7. **StructiCalc** — Volume de concreto (`yd³` e `m³` com margem de perda), sacos 80-lb, malha de vergalhão e peso total de aço.
8. **RFLinkMaster** — Perda em espaço livre Friis (`FSPL`), potência recebida (`Prx`), Fade Margin, 1ª Zona de Fresnel (`R1` e 60%) e EIRP.
9. **SolarOffGrid** — Dimensionamento de arranjo fotovoltaico (`Wp`), banco de baterias (`LiFePO4` / AGM / Chumbo-Ácido) e controlador MPPT.
10. **DraftSurveyor** — Calado médio `M/M/M`, trim, 1ª correção de trim, correção por densidade da água (`ρ/1.025`) e carga líquida estimada (MT).

## Viral Loop Integrado
- Botão **"📤 Enviar Memória de Cálculo para o Grupo"**: gera um cartão técnico padronizado (entradas, resultados, status de conformidade e fórmula) com link de indicação (`startapp=ref_...`) pronto para Telegram (`switchInlineQuery`), PhizChat (`pz.shareAppMessage`) ou WhatsApp.

## Monetização
- **AdsGram** (`blockId: int-eng-campo-pocket-01`): exibido de forma não-intrusiva a cada 3 cálculos no plano gratuito.
- **Plano Pro (`150 Telegram Stars/mês` ou `R$ 19,90/mês` via PhizPay/Pix)**: desbloqueia exportação de **Laudo Técnico em PDF sem marca d'água**, modo 100% sem anúncios e presets salvos localmente.
