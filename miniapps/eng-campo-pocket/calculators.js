/**
 * Engenharia & Campo Pocket — 10 Deterministic Offline Technical Calculators
 * Pure JS (Browser + Node.js dual-compatible), zero external dependencies, $0.00 server cost.
 * Formulas sourced from Offline Technical Mobile Micro-Utility Fleet specifications.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EngCampoCalculators = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NEC_WIRE_CM = {
    '14 AWG Cu': { cm: 4110, k: 12.9, areaIn2: 0.0097, ampacity75C: 20 },
    '12 AWG Cu': { cm: 6530, k: 12.9, areaIn2: 0.0133, ampacity75C: 25 },
    '10 AWG Cu': { cm: 10380, k: 12.9, areaIn2: 0.0211, ampacity75C: 35 },
    '8 AWG Cu':  { cm: 16510, k: 12.9, areaIn2: 0.0366, ampacity75C: 50 },
    '6 AWG Cu':  { cm: 26240, k: 12.9, areaIn2: 0.0507, ampacity75C: 65 },
    '4 AWG Cu':  { cm: 41740, k: 12.9, areaIn2: 0.0824, ampacity75C: 85 },
    '2 AWG Cu':  { cm: 66360, k: 12.9, areaIn2: 0.1158, ampacity75C: 115 },
    '1/0 AWG Cu':{ cm: 105600, k: 12.9, areaIn2: 0.1855, ampacity75C: 150 },
    '2/0 AWG Cu':{ cm: 133100, k: 12.9, areaIn2: 0.2223, ampacity75C: 175 },
    '4/0 AWG Cu':{ cm: 211600, k: 12.9, areaIn2: 0.3237, ampacity75C: 230 },
    '6 AWG Al':  { cm: 26240, k: 21.2, areaIn2: 0.0507, ampacity75C: 50 },
    '2 AWG Al':  { cm: 66360, k: 21.2, areaIn2: 0.1158, ampacity75C: 90 },
    '2/0 AWG Al':{ cm: 133100, k: 21.2, areaIn2: 0.2223, ampacity75C: 135 }
  };

  // NEC Chapter 9 Table 4 — EMT 100% total internal area (in²)
  const NEC_CONDUIT_AREA = {
    '1/2 in EMT': 0.304,
    '3/4 in EMT': 0.533,
    '1 in EMT': 0.864,
    '1-1/4 in EMT': 1.496,
    '1-1/2 in EMT': 2.036,
    '2 in EMT': 3.356
  };

  const STANDARD_BREAKERS = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400];

  const CNC_MATERIALS = {
    '6061-T6 Aluminum': { sfm: 650, unitPower: 0.30 },
    '1018 Mild Steel':  { sfm: 280, unitPower: 0.90 },
    '304 Stainless':    { sfm: 140, unitPower: 1.35 },
    'Ti-6Al-4V Titanium': { sfm: 110, unitPower: 1.25 },
    'C360 Brass':       { sfm: 500, unitPower: 0.40 },
    'Acetal / Delrin':  { sfm: 900, unitPower: 0.15 }
  };

  const REBAR_UNIT_WEIGHT = {
    '#3 (3/8 in)': 0.376,
    '#4 (1/2 in)': 0.668,
    '#5 (5/8 in)': 1.043,
    '#6 (3/4 in)': 1.502,
    '#8 (1 in)':   2.670
  };

  const BATTERY_DOD = {
    'LiFePO4 (85% DoD)': 0.85,
    'LiFePO4 (80% DoD)': 0.80,
    'AGM / Gel (50% DoD)': 0.50,
    'Flooded Lead-Acid (50% DoD)': 0.50
  };

  function num(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function round(val, decimals) {
    const p = Math.pow(10, decimals == null ? 2 : decimals);
    return Math.round(val * p) / p;
  }

  function calcVoltMaster(inp) {
    const systemType = inp.system_type || '1-Phase 120V';
    const isThreePhase = systemType.indexOf('3-Phase') !== -1;
    const voltage = Math.max(1, num(inp.voltage, 120));
    const current = Math.max(0.1, num(inp.current_amps, 28));
    const distanceFt = Math.max(1, num(inp.one_way_distance_ft, 140));
    const wireKey = NEC_WIRE_CM[inp.wire_gauge] ? inp.wire_gauge : '10 AWG Cu';
    const conduitKey = NEC_CONDUIT_AREA[inp.conduit_trade_size] ? inp.conduit_trade_size : '3/4 in EMT';
    const numConductors = Math.max(1, Math.round(num(inp.num_conductors, 3)));
    const tempC = num(inp.conduit_temp_c, 30);

    const wire = NEC_WIRE_CM[wireKey];
    const conduitTotalArea = NEC_CONDUIT_AREA[conduitKey];
    const phaseFactor = isThreePhase ? Math.sqrt(3) : 2.0;

    // VD = (2 or sqrt(3)) * K * I * L / CM
    const vd = (phaseFactor * wire.k * current * distanceFt) / wire.cm;
    const vdPct = (vd / voltage) * 100;
    const loadVoltage = Math.max(0, voltage - vd);

    // Conduit Fill % (NEC max 40% for 3+ conductors, 31% for 2, 53% for 1)
    const maxFillAllowed = numConductors === 1 ? 53 : (numConductors === 2 ? 31 : 40);
    const totalWireArea = wire.areaIn2 * numConductors;
    const conduitFillPct = (totalWireArea / conduitTotalArea) * 100;

    // Temperature derating factor (NEC 310.15(B)(1) 75C column approximation)
    let tempFactor = 1.0;
    if (tempC > 30 && tempC <= 35) tempFactor = 0.94;
    else if (tempC > 35 && tempC <= 40) tempFactor = 0.88;
    else if (tempC > 40 && tempC <= 45) tempFactor = 0.82;
    else if (tempC > 45 && tempC <= 50) tempFactor = 0.75;
    else if (tempC > 50) tempFactor = 0.67;

    const adjustedAmpacity = wire.ampacity75C * tempFactor;
    const minBreakerAmps = current * 1.25;
    const recommendedBreaker = STANDARD_BREAKERS.find(b => b >= minBreakerAmps) || Math.ceil(minBreakerAmps / 50) * 50;

    const statusOk = vdPct <= 3.0 && conduitFillPct <= maxFillAllowed && adjustedAmpacity >= current;
    const statusLabel = statusOk
      ? 'CONFORME NEC (≤3% VD & Fill OK)'
      : (vdPct > 5.0 ? 'CRÍTICO: Queda >5% — Subir bitola' : 'ATENÇÃO: Revisar bitola / eletroduto');

    return {
      status: statusOk ? 'ok' : (vdPct > 5.0 ? 'danger' : 'warn'),
      statusLabel,
      primary: { label: 'Queda de Tensão (%VD)', value: `${round(vdPct, 2)}%`, sub: `${round(vd, 2)} V (${round(loadVoltage, 1)} V na carga)` },
      metrics: [
        { label: 'Queda de Tensão (VD)', value: `${round(vd, 2)} V` },
        { label: 'Ocupação Eletroduto', value: `${round(conduitFillPct, 1)}% (máx ${maxFillAllowed}%)` },
        { label: 'Disjuntor Contínuo (125%)', value: `${recommendedBreaker} A` },
        { label: 'Ampacidade Corrigida', value: `${round(adjustedAmpacity, 1)} A (${tempC}°C)` }
      ],
      formulaNote: isThreePhase
        ? 'VD = √3 × K × I × L / CM | Disjuntor ≥ I × 1.25'
        : 'VD = 2 × K × I × L / CM | Disjuntor ≥ I × 1.25'
    };
  }

  function calcDuctFlow(inp) {
    const cfm = Math.max(10, num(inp.target_cfm, 1400));
    const ductType = inp.duct_type || 'Rectangular';
    const widthIn = Math.max(2, num(inp.duct_width_in, 18));
    const heightIn = Math.max(2, num(inp.duct_height_in, 12));
    const tDb = num(inp.dry_bulb_temp_f, 75);
    const rh = Math.min(100, Math.max(5, num(inp.relative_humidity_pct, 50)));
    const deltaT = num(inp.delta_t_f, 20);

    // Equivalent Round Duct: D_eq = 1.30 * ((a * b)^0.625) / ((a + b)^0.25)
    const dEq = ductType === 'Round'
      ? widthIn
      : 1.30 * Math.pow(widthIn * heightIn, 0.625) / Math.pow(widthIn + heightIn, 0.25);

    // Friction Loss: delta_P = 0.109136 * (CFM^1.9) / (D_equiv^5.02)
    const frictionLoss = 0.109136 * Math.pow(cfm, 1.9) / Math.pow(dEq, 5.02);

    // Area (sq ft) & Velocity (FPM)
    const areaSqFt = ductType === 'Round'
      ? (Math.PI * Math.pow(widthIn / 2, 2)) / 144
      : (widthIn * heightIn) / 144;
    const velocityFpm = cfm / areaSqFt;

    // Psychrometrics (Stull wet-bulb in C, then converted back to F; enthalpy BTU/lb)
    const tC = (tDb - 32) * 5 / 9;
    const twC = tC * Math.atan(0.151977 * Math.pow(rh + 8.313659, 0.5))
      + Math.atan(tC + rh) - Math.atan(rh - 1.676331)
      + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
    const twF = twC * 9 / 5 + 32;

    // Saturation vapor pressure (psi) & humidity ratio W
    const pSat = 0.0886 * Math.exp((17.27 * tC) / (tC + 237.3));
    const pVapor = (rh / 100) * pSat;
    const W = 0.62198 * pVapor / Math.max(0.1, 14.696 - pVapor);
    const enthalpy = 0.24 * tDb + W * (1061 + 0.444 * tDb);

    // Sensible Heat: Q_sensible = 1.08 * CFM * delta_T_db
    const qSensible = 1.08 * cfm * deltaT;
    // Assume coil leaving air ~55°F / 90% RH (~22.6 BTU/lb) for total capacity delta_h
    const deltaH = Math.max(1.0, Math.abs(enthalpy - 22.6));
    const qTotal = 4.5 * cfm * deltaH;
    const tons = qTotal / 12000;

    const ok = frictionLoss <= 0.12 && velocityFpm <= 1600;
    return {
      status: ok ? 'ok' : (velocityFpm > 2000 ? 'danger' : 'warn'),
      statusLabel: ok ? 'FLUXO BALANCEADO (ASHRAE OK)' : 'ATENÇÃO: Ruído/Perda de carga elevada',
      primary: { label: 'Perda de Carga (ΔP)', value: `${round(frictionLoss, 3)} in.w.g.`, sub: `D_eq = ${round(dEq, 2)}" • ${round(velocityFpm, 0)} FPM` },
      metrics: [
        { label: 'Duto Redondo Eq. (D_eq)', value: `${round(dEq, 2)} in` },
        { label: 'Velocidade do Ar', value: `${round(velocityFpm, 0)} FPM` },
        { label: 'Bulbo Úmido / Entalpia', value: `${round(twF, 1)}°F / ${round(enthalpy, 1)} BTU/lb` },
        { label: 'Calor Sensível / Total', value: `${round(qSensible / 1000, 1)}k / ${round(qTotal / 1000, 1)}k BTU/h (${round(tons, 2)} TR)` }
      ],
      formulaNote: 'ΔP = 0.109136 × CFM^1.9 / D_eq^5.02 | Q_s = 1.08 × CFM × ΔT'
    };
  }

  function calcAgroMix(inp) {
    const tankGal = Math.max(1, num(inp.tank_size_gal, 800));
    const targetGpa = Math.max(0.5, num(inp.target_gpa, 15));
    const productRateOzAcre = Math.max(0, num(inp.product_rate_oz_acre, 24));
    const sprayWidthFt = Math.max(1, num(inp.spray_width_ft, 90));
    const speedMph = Math.max(0.5, num(inp.speed_mph, 12.5));
    const nozzleSpacingIn = Math.max(4, num(inp.nozzle_spacing_in, 20));

    // Acres_per_Tank = Tank_Capacity_Gallons / GPA
    const acresPerTank = tankGal / targetGpa;
    const hectaresPerTank = acresPerTank * 0.404686;

    // Product = Tank_Capacity * (Product_Rate_per_Acre / Total_GPA)
    const totalProductOz = tankGal * (productRateOzAcre / targetGpa);
    const totalProductGal = totalProductOz / 128;
    const totalProductLiters = totalProductGal * 3.78541;

    // Required Nozzle GPM from GPA = (GPM * 5940) / (MPH * Nozzle_Spacing_inches)
    const nozzleGpm = (targetGpa * speedMph * nozzleSpacingIn) / 5940;
    const nozzleCount = Math.max(1, Math.round((sprayWidthFt * 12) / nozzleSpacingIn));
    const totalBoomGpm = nozzleGpm * nozzleCount;
    const acresPerHour = (sprayWidthFt * speedMph) / 8.25;

    // Travel Speed Calibration Check: time to cover 300 ft at target MPH -> sec = (300*60)/(MPH*88)
    const secFor300ft = (300 * 60) / (speedMph * 88);

    const ok = nozzleGpm >= 0.1 && nozzleGpm <= 1.2;
    return {
      status: ok ? 'ok' : 'warn',
      statusLabel: ok ? 'CALIBRAÇÃO DE PONTA IDEAL' : 'VERIFICAR PRESSÃO / PONTA DE PULVERIZAÇÃO',
      primary: { label: 'Vazão por Bico (GPM)', value: `${round(nozzleGpm, 3)} GPM`, sub: `${round(nozzleGpm * 3.78541, 2)} L/min (${nozzleCount} bicos)` },
      metrics: [
        { label: 'Área por Tanque', value: `${round(acresPerTank, 1)} ac (${round(hectaresPerTank, 1)} ha)` },
        { label: 'Produto por Tanque', value: `${round(totalProductGal, 2)} gal (${round(totalProductLiters, 2)} L)` },
        { label: 'Vazão Total Barra', value: `${round(totalBoomGpm, 1)} GPM` },
        { label: 'Rendimento / Check 300ft', value: `${round(acresPerHour, 1)} ac/h • ${round(secFor300ft, 1)} s` }
      ],
      formulaNote: 'GPA = (GPM × 5940) / (MPH × Espaçamento_in) | Produto = Tanque × (Dose / GPA)'
    };
  }

  function calcFreightClass(inp) {
    const numPallets = Math.max(1, Math.round(num(inp.num_pallets, 4)));
    const l = Math.max(1, num(inp.length_in, 48));
    const w = Math.max(1, num(inp.width_in, 40));
    const h = Math.max(1, num(inp.height_in, 62));
    const wtPerPallet = Math.max(1, num(inp.weight_per_pallet_lbs, 680));
    const hazmat = inp.hazmat_status || 'Non-Hazmat';

    const cuFtPerPallet = (l * w * h) / 1728;
    const totalCuFt = cuFtPerPallet * numPallets;
    const totalWeightLbs = wtPerPallet * numPallets;
    const pcf = totalWeightLbs / totalCuFt;

    let nmfcClass = '400';
    if (pcf >= 50) nmfcClass = '50';
    else if (pcf >= 35) nmfcClass = '55';
    else if (pcf >= 30) nmfcClass = '60';
    else if (pcf >= 22.5) nmfcClass = '65';
    else if (pcf >= 15) nmfcClass = '70';
    else if (pcf >= 12) nmfcClass = '85';
    else if (pcf >= 10) nmfcClass = '92.5';
    else if (pcf >= 8) nmfcClass = '100';
    else if (pcf >= 6) nmfcClass = '125';
    else if (pcf >= 4) nmfcClass = '175';
    else if (pcf >= 2) nmfcClass = '250';
    else if (pcf >= 1) nmfcClass = '300';

    // Density adjusted minimum (standard 6 PCF LTL threshold or 194 cu in dim)
    const dimWeight = Math.ceil(totalCuFt * 12);
    const billableWeight = Math.max(totalWeightLbs, dimWeight);

    return {
      status: hazmat !== 'Non-Hazmat' ? 'warn' : 'ok',
      statusLabel: hazmat !== 'Non-Hazmat' ? `CARGA PERIGOSA (${hazmat}) — Exige Manifesto` : `CLASSE NMFC ${nmfcClass} DETERMINADA`,
      primary: { label: 'Classe NMFC LTL', value: `Class ${nmfcClass}`, sub: `Densidade: ${round(pcf, 2)} PCF (lb/ft³)` },
      metrics: [
        { label: 'Volume por Pallet', value: `${round(cuFtPerPallet, 2)} ft³` },
        { label: 'Volume Total', value: `${round(totalCuFt, 1)} ft³ (${round(totalCuFt * 0.0283168, 2)} m³)` },
        { label: 'Peso Total Real', value: `${round(totalWeightLbs, 0)} lbs (${round(totalWeightLbs * 0.453592, 0)} kg)` },
        { label: 'Peso Taxável Est.', value: `${round(billableWeight, 0)} lbs` }
      ],
      formulaNote: 'PCF = Peso_Total / ((L × W × H / 1728) × Pallets) | Tabela NMFC 13 faixas'
    };
  }

  function calcMachinist(inp) {
    const material = CNC_MATERIALS[inp.material] ? inp.material : '6061-T6 Aluminum';
    const matInfo = CNC_MATERIALS[material];
    const sfm = Math.max(10, num(inp.surface_speed_sfm, matInfo.sfm));
    const diameter = Math.max(0.03125, num(inp.tool_diameter_in, 0.5));
    const flutes = Math.max(1, Math.round(num(inp.flute_count, 3)));
    const chipLoad = Math.max(0.0002, num(inp.chip_load_ipt, 0.0035));
    const doc = Math.max(0.005, num(inp.axial_depth_doc_in, 0.25));
    const woc = Math.max(0.005, num(inp.radial_width_woc_in, 0.25));

    // RPM = (SFM * 3.82) / D
    const rpm = (sfm * 3.82) / diameter;
    // IPM = RPM * Flutes * ChipLoad
    const ipm = rpm * flutes * chipLoad;
    const mmPerMin = ipm * 25.4;
    // MRR = WOC * DOC * IPM
    const mrr = woc * doc * ipm;
    // HP = MRR * Unit_Power_Factor
    const hp = mrr * matInfo.unitPower;
    const kw = hp * 0.7457;

    const ok = rpm <= 24000 && hp <= 15;
    return {
      status: ok ? 'ok' : 'warn',
      statusLabel: ok ? 'PARÂMETROS CNC DENTRO DA FAIXA' : 'ATENÇÃO: Verificar limite de RPM / Potência Spindle',
      primary: { label: 'Rotação Spindle (RPM)', value: `${Math.round(rpm).toLocaleString('en-US')} RPM`, sub: `Avanço: ${round(ipm, 1)} IPM (${Math.round(mmPerMin)} mm/min)` },
      metrics: [
        { label: 'Avanço Linear (IPM)', value: `${round(ipm, 2)} in/min` },
        { label: 'Taxa Remoção (MRR)', value: `${round(mrr, 2)} in³/min` },
        { label: 'Potência no Spindle', value: `${round(hp, 2)} HP (${round(kw, 2)} kW)` },
        { label: 'Material / Fator Unit.', value: `${material} (${matInfo.unitPower})` }
      ],
      formulaNote: 'RPM = (SFM × 3.82) / D | IPM = RPM × Z × fz | MRR = WOC × DOC × IPM'
    };
  }

  function calcMedInfuse(inp) {
    const weightKg = Math.max(1, num(inp.patient_weight_kg, 72));
    const doseMcgKgMin = Math.max(0.01, num(inp.target_dose_mcg_kg_min, 5));
    const drugMg = Math.max(0.1, num(inp.drug_in_bag_mg, 400));
    const bagMl = Math.max(1, num(inp.bag_volume_ml, 250));
    const dropFactor = Math.max(1, num(inp.drop_factor_gtt_ml, 15));
    const timeMin = Math.max(1, num(inp.infusion_time_min, 60));

    // Drug concentration mcg/mL
    const concMcgMl = (drugMg * 1000) / bagMl;
    // Weight-based pump rate: Rate (mL/hr) = (Dose_mcg_kg_min * Weight_kg * 60) / Conc_mcg_mL
    const weightPumpRate = (doseMcgKgMin * weightKg * 60) / concMcgMl;
    // Gravity Drip Rate: (Volume_mL * Drop_Factor) / Time_Minutes
    const gravityGttMin = (bagMl * dropFactor) / timeMin;
    // Volumetric Pump Rate for bag over infusion_time_min
    const volumetricMlHr = bagMl / (timeMin / 60);
    // Gravity drip corresponding to weight-based dose
    const doseGttMin = (weightPumpRate / 60) * dropFactor;

    return {
      status: weightPumpRate > 250 ? 'warn' : 'ok',
      statusLabel: 'CONFERIR DUPLA CHECAGEM CLÍNICA (PROTOCOLO LOCAL)',
      primary: { label: 'Bomba de Infusão (Dose/Peso)', value: `${round(weightPumpRate, 2)} mL/h`, sub: `Concentração: ${round(concMcgMl, 0)} mcg/mL • ${round(doseGttMin, 1)} gtt/min` },
      metrics: [
        { label: 'Gotejamento Gravitacional (Bolsa)', value: `${round(gravityGttMin, 1)} gtt/min` },
        { label: 'Taxa Volumétrica (Bolsa)', value: `${round(volumetricMlHr, 1)} mL/h` },
        { label: 'Concentração da Solução', value: `${round(concMcgMl, 1)} mcg/mL` },
        { label: 'Dose Total / Hora', value: `${round((doseMcgKgMin * weightKg * 60) / 1000, 2)} mg/h` }
      ],
      formulaNote: 'mL/h = (mcg/kg/min × kg × 60) / (mcg/mL) | gtt/min = (Vol × Fator) / min'
    };
  }

  function calcStructiCalc(inp) {
    const lengthFt = Math.max(1, num(inp.slab_length_ft, 40));
    const widthFt = Math.max(1, num(inp.slab_width_ft, 24));
    const thicknessIn = Math.max(1, num(inp.slab_thickness_in, 6));
    const wastePct = Math.max(0, num(inp.waste_percentage, 10));
    const rebarSize = REBAR_UNIT_WEIGHT[inp.rebar_size] ? inp.rebar_size : '#4 (1/2 in)';
    const spacingIn = Math.max(3, num(inp.rebar_spacing_in, 12));

    const thicknessFt = thicknessIn / 12;
    const rawYards = (lengthFt * widthFt * thicknessFt) / 27;
    const yardsWithWaste = rawYards * (1 + wastePct / 100);
    const cubicMeters = yardsWithWaste * 0.764555;
    const bags80lb = Math.ceil(yardsWithWaste * 45);
    const mixerTrucks = yardsWithWaste / 10;

    // Rebar Linear Feet Grid
    const barsAlongWidth = Math.floor((lengthFt * 12) / spacingIn) + 1;
    const barsAlongLength = Math.floor((widthFt * 12) / spacingIn) + 1;
    const rebarLinearFt = (barsAlongWidth * widthFt) + (barsAlongLength * lengthFt);
    const rebarWeightLbs = rebarLinearFt * REBAR_UNIT_WEIGHT[rebarSize];
    const rebarWeightKg = rebarWeightLbs * 0.453592;
    const bars20ft = Math.ceil(rebarLinearFt / 20);

    return {
      status: 'ok',
      statusLabel: `ORÇAMENTO PRONTO (+${wastePct}% perda inclusa)`,
      primary: { label: 'Volume de Concreto', value: `${round(yardsWithWaste, 2)} yd³`, sub: `${round(cubicMeters, 2)} m³ • ${round(mixerTrucks, 2)} betoneiras (10 yd³)` },
      metrics: [
        { label: 'Sacos Premix 80-lb', value: `${bags80lb.toLocaleString('en-US')} sacos` },
        { label: 'Aço Malha (Comprimento)', value: `${round(rebarLinearFt, 0)} ft (${bars20ft} barras 20ft)` },
        { label: `Peso Aço ${rebarSize}`, value: `${round(rebarWeightLbs, 0)} lbs (${round(rebarWeightKg, 0)} kg)` },
        { label: 'Área da Laje', value: `${round(lengthFt * widthFt, 0)} ft² (${round(lengthFt * widthFt * 0.092903, 1)} m²)` }
      ],
      formulaNote: 'yd³ = (L × W × Esp_ft / 27) × (1 + Perda) | Malha = (L/s+1)×W + (W/s+1)×L'
    };
  }

  function calcRFLink(inp) {
    const ptx = num(inp.tx_power_dbm, 24);
    const gtx = num(inp.tx_antenna_gain_dbi, 18);
    const grx = num(inp.rx_antenna_gain_dbi, 18);
    const freqMhz = Math.max(1, num(inp.frequency_mhz, 5800));
    const distKm = Math.max(0.01, num(inp.distance_km, 8.5));
    const cableLoss = Math.max(0, num(inp.cable_losses_db, 2.5));
    const threshold = num(inp.fade_margin_threshold_dbm, -78);

    // FSPL (dB) = 20*log10(d_km) + 20*log10(f_MHz) + 32.44
    const fspl = 20 * Math.log10(distKm) + 20 * Math.log10(freqMhz) + 32.44;
    const prx = ptx + gtx + grx - fspl - cableLoss;
    const fadeMargin = prx - threshold;

    // 1st Fresnel Zone Radius: R1 (m) = 8.656 * sqrt(distKm / (freqGhz * 4))
    const freqGhz = freqMhz / 1000;
    const r1Meters = 8.656 * Math.sqrt(distKm / (freqGhz * 4));
    const clearance60 = r1Meters * 0.6;

    // EIRP & Watts: Watts = 10^((dBm - 30) / 10)
    const eirpDbm = ptx + gtx - (cableLoss / 2);
    const txWatts = Math.pow(10, (ptx - 30) / 10);

    const status = fadeMargin >= 15 ? 'ok' : (fadeMargin >= 5 ? 'warn' : 'danger');
    const statusLabel = fadeMargin >= 15
      ? `ENLACE ROBUSTO (+${round(fadeMargin, 1)} dB Fade Margin)`
      : (fadeMargin >= 5 ? 'MARGEM REDUZIDA: Risco de chuva/fade' : 'ENLACE INVIÁVEL: Abaixo do limiar RX');

    return {
      status,
      statusLabel,
      primary: { label: 'Sinal Recebido (Prx)', value: `${round(prx, 2)} dBm`, sub: `Fade Margin: ${round(fadeMargin, 1)} dB (Limiar ${threshold} dBm)` },
      metrics: [
        { label: 'Free Space Path Loss', value: `${round(fspl, 2)} dB` },
        { label: '1ª Zona Fresnel (R1)', value: `${round(r1Meters, 2)} m (60%: ${round(clearance60, 2)} m)` },
        { label: 'EIRP Estimado', value: `${round(eirpDbm, 1)} dBm` },
        { label: 'Potência TX (Watts)', value: `${round(txWatts * 1000, 1)} mW (${round(txWatts, 3)} W)` }
      ],
      formulaNote: 'FSPL = 20log10(d) + 20log10(f) + 32.44 | R1 = 8.656 × √(d / (4 × f_GHz))'
    };
  }

  function calcSolarOffGrid(inp) {
    const dailyWh = Math.max(50, num(inp.daily_consumption_wh, 3600));
    const psh = Math.max(1, num(inp.peak_sun_hours, 4.5));
    const autonomyDays = Math.max(0.5, num(inp.days_of_autonomy, 2));
    const sysVoltage = Math.max(12, num(inp.battery_system_voltage, 24));
    const chemKey = BATTERY_DOD[inp.battery_chemistry] ? inp.battery_chemistry : 'LiFePO4 (85% DoD)';
    const dod = BATTERY_DOD[chemKey];
    const panelWatts = Math.max(50, num(inp.panel_wattage_rating, 400));

    // Solar_Watts = Daily_Wh / (PSH * 0.78)
    const requiredSolarW = dailyWh / (psh * 0.78);
    const panelCount = Math.ceil(requiredSolarW / panelWatts);
    const installedSolarW = panelCount * panelWatts;

    // Battery_Ah = (Daily_Wh * Days_Autonomy) / (System_Volts * DoD)
    const batteryAh = (dailyWh * autonomyDays) / (sysVoltage * dod);
    const batteryKwh = (batteryAh * sysVoltage) / 1000;

    // MPPT Controller Amps = Solar_Watts / Battery_Nominal_Voltage (plus 25% NEC headroom)
    const mpptAmps = installedSolarW / sysVoltage;
    const mpptRecommended = Math.ceil((mpptAmps * 1.25) / 10) * 10;

    return {
      status: 'ok',
      statusLabel: `SISTEMA ${sysVoltage}V DIMENSIONADO (${panelCount}× ${panelWatts}W)`,
      primary: { label: 'Banco de Baterias', value: `${Math.ceil(batteryAh)} Ah`, sub: `${round(batteryKwh, 2)} kWh @ ${sysVoltage}V (${chemKey})` },
      metrics: [
        { label: 'Arranjo Solar Necessário', value: `${Math.ceil(requiredSolarW)} Wp` },
        { label: 'Módulos Fotovoltaicos', value: `${panelCount} painéis (${installedSolarW} Wp)` },
        { label: 'Controlador MPPT', value: `${round(mpptAmps, 1)} A (Rec: ${mpptRecommended} A)` },
        { label: 'Autonomia Projetada', value: `${autonomyDays} dias (${round(dailyWh / 1000, 2)} kWh/dia)` }
      ],
      formulaNote: 'W_solar = Wh / (HSP × 0.78) | Ah = (Wh × Autonomia) / (V × DoD)'
    };
  }

  function calcDraftSurveyor(inp) {
    const dFwd = Math.max(0.5, num(inp.draft_fwd_m, 8.42));
    const dMid = Math.max(0.5, num(inp.draft_mid_m, 8.65));
    const dAft = Math.max(0.5, num(inp.draft_aft_m, 8.90));
    const density = Math.max(0.99, Math.min(1.04, num(inp.water_density_kg_m3, 1.018)));
    const tpc = Math.max(1, num(inp.tpc_tons_per_cm, 42.5));
    const lightship = Math.max(100, num(inp.lightship_displacement_mt, 12500));
    const ballast = Math.max(0, num(inp.ballast_onboard_mt, 3200));

    // Quarter Mean Draft (M/M/M): (Fwd + 6*Mid + Aft) / 8
    const qMeanDraft = (dFwd + 6 * dMid + dAft) / 8;
    const trimMeters = dAft - dFwd;

    // Estimated table displacement from TPC * mean draft (or baseline vessel curve)
    const tableDisplacement = qMeanDraft * 100 * tpc;

    // 1st Trim Correction assuming standard LCF/LBP ratio = 0.018 when hydrostatic table not uploaded
    const trimCorr1 = trimMeters * 0.018 * tpc * 100;
    const dispAfterTrim = tableDisplacement + trimCorr1;

    // Density Correction: Corr_Disp = Disp * (Observed_Density / 1.025)
    const densityCorrectedDisp = dispAfterTrim * (density / 1.025);
    const netCargoMt = Math.max(0, densityCorrectedDisp - lightship - ballast);

    const status = Math.abs(trimMeters) > 2.5 ? 'warn' : 'ok';
    return {
      status,
      statusLabel: Math.abs(trimMeters) > 2.5 ? 'TRIM ELEVADO — Conferir 2ª Correção (Nemoto)' : 'DRAFT SURVEY CALCULADO (M/M/M + DENSIDADE)',
      primary: { label: 'Carga Líquida Estimada', value: `${Math.round(netCargoMt).toLocaleString('en-US')} MT`, sub: `Desloc. Corrigido: ${Math.round(densityCorrectedDisp).toLocaleString('en-US')} MT` },
      metrics: [
        { label: 'Calado Médio (M/M/M)', value: `${round(qMeanDraft, 3)} m` },
        { label: 'Trim (Aft − Fwd)', value: `${trimMeters >= 0 ? '+' : ''}${round(trimMeters, 2)} m` },
        { label: '1ª Correção de Trim', value: `${trimCorr1 >= 0 ? '+' : ''}${round(trimCorr1, 1)} MT` },
        { label: 'Correção Densidade', value: `${density} / 1.025 (×${round(density / 1.025, 4)})` }
      ],
      formulaNote: 'M/M/M = (Fwd + 6×Mid + Aft)/8 | Disp_corr = Disp × (ρ_obs / 1.025)'
    };
  }

  const CALCULATORS = [
    {
      id: 'voltmaster',
      shortName: 'VoltMaster NEC',
      name: 'VoltMaster NEC — Bitola & Queda de Tensão',
      category: 'Elétrica',
      icon: '⚡',
      accent: '#F59E0B',
      whyOffline: 'Subestações, trincheiras e subsolos industriais sem sinal.',
      fields: [
        { key: 'system_type', label: 'Sistema Elétrico', type: 'select', options: ['1-Phase 120V', '1-Phase 240V', '3-Phase 208V', '3-Phase 480V'], default: '1-Phase 120V' },
        { key: 'voltage', label: 'Tensão Fonte (V)', type: 'number', step: '1', default: 120 },
        { key: 'current_amps', label: 'Corrente de Carga (A)', type: 'number', step: '0.5', default: 28 },
        { key: 'one_way_distance_ft', label: 'Distância Ida (ft)', type: 'number', step: '1', default: 140 },
        { key: 'wire_gauge', label: 'Condutor (AWG)', type: 'select', options: Object.keys(NEC_WIRE_CM), default: '10 AWG Cu' },
        { key: 'conduit_trade_size', label: 'Eletroduto (EMT)', type: 'select', options: Object.keys(NEC_CONDUIT_AREA), default: '3/4 in EMT' },
        { key: 'num_conductors', label: 'Nº Condutores', type: 'number', step: '1', default: 3 },
        { key: 'conduit_temp_c', label: 'Temp. Ambiente (°C)', type: 'number', step: '1', default: 30 }
      ],
      compute: calcVoltMaster
    },
    {
      id: 'ductflow',
      shortName: 'DuctFlow HVAC',
      name: 'DuctFlow Pro — Dutos CFM & Psicrometria',
      category: 'HVAC',
      icon: '🌬️',
      accent: '#06B6D4',
      whyOffline: 'Casas de máquinas, forros técnicos e subsolos blindados.',
      fields: [
        { key: 'target_cfm', label: 'Vazão Alvo (CFM)', type: 'number', step: '10', default: 1400 },
        { key: 'duct_type', label: 'Formato do Duto', type: 'select', options: ['Rectangular', 'Round'], default: 'Rectangular' },
        { key: 'duct_width_in', label: 'Largura / Diâm. (in)', type: 'number', step: '1', default: 18 },
        { key: 'duct_height_in', label: 'Altura (in)', type: 'number', step: '1', default: 12 },
        { key: 'dry_bulb_temp_f', label: 'Bulbo Seco (°F)', type: 'number', step: '0.5', default: 75 },
        { key: 'relative_humidity_pct', label: 'Umidade Relativa (%)', type: 'number', step: '1', default: 50 },
        { key: 'delta_t_f', label: 'Delta T Serpentina (°F)', type: 'number', step: '1', default: 20 }
      ],
      compute: calcDuctFlow
    },
    {
      id: 'agromix',
      shortName: 'AgroMix Field',
      name: 'AgroMix — Calda & Calibração de Pulverizador',
      category: 'Agro',
      icon: '🌱',
      accent: '#22C55E',
      whyOffline: 'Talhões rurais remotos e fazendas fora de cobertura 4G/5G.',
      fields: [
        { key: 'tank_size_gal', label: 'Tanque (galões)', type: 'number', step: '10', default: 800 },
        { key: 'target_gpa', label: 'Taxa Alvo (GPA)', type: 'number', step: '0.5', default: 15 },
        { key: 'product_rate_oz_acre', label: 'Dose Produto (oz/ac)', type: 'number', step: '1', default: 24 },
        { key: 'spray_width_ft', label: 'Largura Barra (ft)', type: 'number', step: '1', default: 90 },
        { key: 'speed_mph', label: 'Velocidade (MPH)', type: 'number', step: '0.5', default: 12.5 },
        { key: 'nozzle_spacing_in', label: 'Espaçamento Bicos (in)', type: 'number', step: '1', default: 20 }
      ],
      compute: calcAgroMix
    },
    {
      id: 'freightclass',
      shortName: 'FreightClass IQ',
      name: 'FreightClass IQ — Densidade LTL & NMFC',
      category: 'Logística',
      icon: '📦',
      accent: '#F97316',
      whyOffline: 'Docas metálicas, câmaras frias e contêineres (gaiola de Faraday).',
      fields: [
        { key: 'num_pallets', label: 'Nº de Pallets', type: 'number', step: '1', default: 4 },
        { key: 'length_in', label: 'Comprimento (in)', type: 'number', step: '1', default: 48 },
        { key: 'width_in', label: 'Largura (in)', type: 'number', step: '1', default: 40 },
        { key: 'height_in', label: 'Altura (in)', type: 'number', step: '1', default: 62 },
        { key: 'weight_per_pallet_lbs', label: 'Peso / Pallet (lbs)', type: 'number', step: '5', default: 680 },
        { key: 'hazmat_status', label: 'Status Hazmat', type: 'select', options: ['Non-Hazmat', 'Class 3 Flammable', 'Class 8 Corrosive', 'Class 9 Misc'], default: 'Non-Hazmat' }
      ],
      compute: calcFreightClass
    },
    {
      id: 'machinist',
      shortName: 'MachinistSpeeds',
      name: 'MachinistSpeeds — CNC RPM, IPM & MRR',
      category: 'Usinagem CNC',
      icon: '⚙️',
      accent: '#14B8A6',
      whyOffline: 'Chão de fábrica blindado com alto ruído eletromagnético.',
      fields: [
        { key: 'material', label: 'Material da Peça', type: 'select', options: Object.keys(CNC_MATERIALS), default: '6061-T6 Aluminum' },
        { key: 'surface_speed_sfm', label: 'Vel. Corte (SFM)', type: 'number', step: '10', default: 650 },
        { key: 'tool_diameter_in', label: 'Diâm. Fresa (in)', type: 'number', step: '0.0625', default: 0.5 },
        { key: 'flute_count', label: 'Nº de Cortes (Z)', type: 'number', step: '1', default: 3 },
        { key: 'chip_load_ipt', label: 'Avanço/Dente (IPT)', type: 'number', step: '0.0005', default: 0.0035 },
        { key: 'axial_depth_doc_in', label: 'Prof. Axial DOC (in)', type: 'number', step: '0.05', default: 0.25 },
        { key: 'radial_width_woc_in', label: 'Larg. Radial WOC (in)', type: 'number', step: '0.05', default: 0.25 }
      ],
      compute: calcMachinist
    },
    {
      id: 'medinfuse',
      shortName: 'MedInfuse Pro',
      name: 'MedInfuse Pro — Infusão IV & Gotejamento',
      category: 'Clínica / UTI',
      icon: '🩺',
      accent: '#EF4444',
      whyOffline: 'Centros cirúrgicos, UTIs em subsolo e resgate aeromédico.',
      fields: [
        { key: 'patient_weight_kg', label: 'Peso Paciente (kg)', type: 'number', step: '0.5', default: 72 },
        { key: 'target_dose_mcg_kg_min', label: 'Dose (mcg/kg/min)', type: 'number', step: '0.5', default: 5 },
        { key: 'drug_in_bag_mg', label: 'Fármaco na Bolsa (mg)', type: 'number', step: '10', default: 400 },
        { key: 'bag_volume_ml', label: 'Volume Bolsa (mL)', type: 'number', step: '10', default: 250 },
        { key: 'drop_factor_gtt_ml', label: 'Fator Equipo (gtt/mL)', type: 'select', options: ['10', '15', '20', '60'], default: '15' },
        { key: 'infusion_time_min', label: 'Tempo Infusão (min)', type: 'number', step: '5', default: 60 }
      ],
      compute: calcMedInfuse
    },
    {
      id: 'structicalc',
      shortName: 'StructiCalc',
      name: 'StructiCalc — Concreto & Malha de Aço',
      category: 'Civil / Obra',
      icon: '🏗️',
      accent: '#3B82F6',
      whyOffline: 'Canteiros de fundação, escavações e obras rurais sem antena.',
      fields: [
        { key: 'slab_length_ft', label: 'Comprimento (ft)', type: 'number', step: '1', default: 40 },
        { key: 'slab_width_ft', label: 'Largura (ft)', type: 'number', step: '1', default: 24 },
        { key: 'slab_thickness_in', label: 'Espessura (in)', type: 'number', step: '0.5', default: 6 },
        { key: 'waste_percentage', label: 'Margem Perda (%)', type: 'number', step: '1', default: 10 },
        { key: 'rebar_size', label: 'Bitola Vergalhão', type: 'select', options: Object.keys(REBAR_UNIT_WEIGHT), default: '#4 (1/2 in)' },
        { key: 'rebar_spacing_in', label: 'Espaçamento Malha (in)', type: 'number', step: '1', default: 12 }
      ],
      compute: calcStructiCalc
    },
    {
      id: 'rflink',
      shortName: 'RFLinkMaster',
      name: 'RFLinkMaster — Enlace Friis & Zona de Fresnel',
      category: 'Telecom / RF',
      icon: '📡',
      accent: '#38BDF8',
      whyOffline: 'Torres em serras, repetidoras offshore e alinhamento PTP.',
      fields: [
        { key: 'tx_power_dbm', label: 'Potência TX (dBm)', type: 'number', step: '1', default: 24 },
        { key: 'tx_antenna_gain_dbi', label: 'Ganho Antena TX (dBi)', type: 'number', step: '0.5', default: 18 },
        { key: 'rx_antenna_gain_dbi', label: 'Ganho Antena RX (dBi)', type: 'number', step: '0.5', default: 18 },
        { key: 'frequency_mhz', label: 'Frequência (MHz)', type: 'number', step: '10', default: 5800 },
        { key: 'distance_km', label: 'Distância Enlace (km)', type: 'number', step: '0.1', default: 8.5 },
        { key: 'cable_losses_db', label: 'Perdas Cabos/Con. (dB)', type: 'number', step: '0.5', default: 2.5 },
        { key: 'fade_margin_threshold_dbm', label: 'Sensibilidade RX (dBm)', type: 'number', step: '1', default: -78 }
      ],
      compute: calcRFLink
    },
    {
      id: 'solaroffgrid',
      shortName: 'SolarOffGrid',
      name: 'SolarOffGrid — Arranjo PV & Baterias LiFePO4',
      category: 'Energia Solar',
      icon: '☀️',
      accent: '#EAB308',
      whyOffline: 'Sítios isolados, motorhomes, embarcações e microrredes.',
      fields: [
        { key: 'daily_consumption_wh', label: 'Consumo Diário (Wh)', type: 'number', step: '100', default: 3600 },
        { key: 'peak_sun_hours', label: 'Horas de Sol Pleno', type: 'number', step: '0.1', default: 4.5 },
        { key: 'days_of_autonomy', label: 'Dias de Autonomia', type: 'number', step: '0.5', default: 2 },
        { key: 'battery_system_voltage', label: 'Tensão Banco (V)', type: 'select', options: ['12', '24', '48'], default: '24' },
        { key: 'battery_chemistry', label: 'Química Bateria', type: 'select', options: Object.keys(BATTERY_DOD), default: 'LiFePO4 (85% DoD)' },
        { key: 'panel_wattage_rating', label: 'Potência Painel (Wp)', type: 'number', step: '10', default: 400 }
      ],
      compute: calcSolarOffGrid
    },
    {
      id: 'draftsurveyor',
      shortName: 'DraftSurveyor',
      name: 'DraftSurveyor — Deslocamento Naval & Lastro',
      category: 'Marítimo',
      icon: '🚢',
      accent: '#10B981',
      whyOffline: 'Alto-mar, fundeadouros externos e porões de aço.',
      fields: [
        { key: 'draft_fwd_m', label: 'Calado Proa Fwd (m)', type: 'number', step: '0.01', default: 8.42 },
        { key: 'draft_mid_m', label: 'Calado Meio Mid (m)', type: 'number', step: '0.01', default: 8.65 },
        { key: 'draft_aft_m', label: 'Calado Popa Aft (m)', type: 'number', step: '0.01', default: 8.90 },
        { key: 'water_density_kg_m3', label: 'Densidade Água (t/m³)', type: 'number', step: '0.001', default: 1.018 },
        { key: 'tpc_tons_per_cm', label: 'TPC (t/cm)', type: 'number', step: '0.5', default: 42.5 },
        { key: 'lightship_displacement_mt', label: 'Navio Leve (MT)', type: 'number', step: '100', default: 12500 },
        { key: 'ballast_onboard_mt', label: 'Lastro a Bordo (MT)', type: 'number', step: '50', default: 3200 }
      ],
      compute: calcDraftSurveyor
    }
  ];

  function getDefaults(calc) {
    const out = {};
    calc.fields.forEach(f => { out[f.key] = f.default; });
    return out;
  }

  function formatCalculationCard(calc, inputs, result, referralUrl) {
    const now = new Date();
    const stamp = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const inputLines = calc.fields
      .map(f => `• ${f.label}: ${inputs[f.key]}`)
      .join('\n');
    const metricLines = result.metrics
      .map(m => `▸ ${m.label}: ${m.value}`)
      .join('\n');

    return [
      `📐 MEMÓRIA DE CÁLCULO — ${calc.shortName.toUpperCase()}`,
      `Status: ${result.statusLabel}`,
      `────────────────────────`,
      `🎯 ${result.primary.label}: ${result.primary.value}`,
      `   (${result.primary.sub})`,
      ``,
      `📊 RESULTADOS TÉCNICOS:`,
      metricLines,
      ``,
      `⚙️ PARÂMETROS DE ENTRADA:`,
      inputLines,
      ``,
      `🧮 Fórmula: ${result.formulaNote}`,
      `🕒 ${stamp} | 100% Offline Determinístico`,
      `────────────────────────`,
      `🚀 Calcule grátis no seu grupo (10 calculadoras de campo):`,
      referralUrl || 'https://t.me/EngCampoPocketBot/app?startapp=ref_field_card'
    ].join('\n');
  }

  return {
    CALCULATORS,
    NEC_WIRE_CM,
    NEC_CONDUIT_AREA,
    CNC_MATERIALS,
    REBAR_UNIT_WEIGHT,
    BATTERY_DOD,
    getDefaults,
    formatCalculationCard
  };
}));
