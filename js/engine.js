/**
 * js/engine.js - Clinical Pharmacy Calculation, CRRT/ARC, ACS/Anticoag, Diabetes & Audit Engine (v2)
 */
const ClinicalEngine = (function () {
  const rd = (v, step) => Math.round(v / step) * step;

  function calcPatientMetrics(pt) {
    const age = Number(pt.age) || 0;
    const wt = Number(pt.wt) || 0;
    const ht = Number(pt.ht) || 0;
    const crRaw = Number(pt.cr) || 0;
    const crMg = pt.crUnit === 'umol' ? crRaw / 88.4 : crRaw;
    const kVal = pt.k !== '' && pt.k != null ? Number(pt.k) : null;
    const hba1c = pt.hba1c !== '' && pt.hba1c != null ? Number(pt.hba1c) : null;
    const glucose = pt.glucose !== '' && pt.glucose != null ? Number(pt.glucose) : null;
    const renalMode = pt.renalMode || (pt.hd ? 'hd' : 'none');

    const bmi = (wt > 0 && ht > 0) ? wt / Math.pow(ht / 100, 2) : null;
    const ibwBase = ht > 0 ? (pt.sex === 'M' ? 50 : 45.5) + 2.3 * ((ht / 2.54) - 60) : null;
    const ibw = ibwBase ? Math.max(ibwBase, pt.sex === 'M' ? 45 : 40) : null;
    const adjbw = (ibw && wt > 0) ? (wt > 1.2 * ibw ? ibw + 0.4 * (wt - ibw) : wt) : wt;
    const dosingWt = (ibw && wt > 0) ? (wt < ibw ? wt : (wt > 1.2 * ibw ? adjbw : ibw)) : wt;

    let crcl = null;
    if (age > 0 && wt > 0 && crMg > 0 && renalMode === 'none') {
      const wtForCG = (ibw && wt > 1.2 * ibw) ? adjbw : Math.min(wt, ibw || wt);
      crcl = ((140 - age) * wtForCG) / (72 * crMg) * (pt.sex === 'F' ? 0.85 : 1);
    }

    let egfr = null;
    if (age > 0 && crMg > 0 && renalMode === 'none') {
      const kappa = pt.sex === 'F' ? 0.7 : 0.9;
      const alpha = pt.sex === 'F' ? -0.241 : -0.302;
      const ratio = crMg / kappa;
      egfr = 142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, age) * (pt.sex === 'F' ? 1.012 : 1);
    }

    const isARC = (renalMode === 'none') && (Boolean(pt.arcManual) || (crcl != null && crcl >= 130));

    let renalStage = 'Chưa đủ dữ liệu';
    if (renalMode === 'crrt') {
      renalStage = `CRRT (dịch lọc ~${pt.crrtEffluent || 25} mL/kg/h)`;
    } else if (renalMode === 'hd') {
      renalStage = 'Lọc máu chu kỳ (IHD)';
    } else if (isARC) {
      renalStage = crcl ? `ARC — Tăng thanh thải thận (CrCl ${Math.round(crcl)})` : 'Nghi ngờ ARC (ICU)';
    } else if (crcl != null) {
      if (crcl >= 90) renalStage = 'Bình thường (≥90)';
      else if (crcl >= 60) renalStage = 'Giảm nhẹ (60–89)';
      else if (crcl >= 30) renalStage = 'Giảm vừa (30–59) — Chỉnh liều';
      else if (crcl >= 15) renalStage = 'Giảm nặng (15–29) — Chỉnh liều chặt';
      else renalStage = 'Suy thận giai đoạn cuối (<15)';
    }

    let glucoseStatus = 'Chưa nhập';
    if (glucose != null && !isNaN(glucose)) {
      if (glucose < 3.9) glucoseStatus = 'Hạ đường huyết (<3,9)';
      else if (glucose <= 10.0) glucoseStatus = 'Trong đích nội viện (3,9–10,0)';
      else if (glucose <= 13.9) glucoseStatus = 'Tăng đường huyết (>10,0)';
      else glucoseStatus = 'Tăng ĐH nặng (>13,9 — soát ceton/HHS)';
    }

    return {
      crMg, bmi, ibw, adjbw, dosingWt, crcl, egfr, kVal, hba1c, glucose,
      renalMode, isARC, renalStage, glucoseStatus
    };
  }

  function evalDrugDose(drugKey, drugObj, pt, metrics) {
    if (!drugObj) return { doseText: 'Không có dữ liệu', adjusted: false, modeBadge: '', notes: [] };
    const notes = [];
    let doseText = drugObj.standard_dose;
    let adjusted = false;
    let modeBadge = '';

    // 1. Priority: CRRT -> HD -> ARC -> Renal Bands
    if (metrics.renalMode === 'crrt') {
      adjusted = true;
      modeBadge = 'CRRT';
      if (drugObj.crrt_dose) {
        doseText = drugObj.crrt_dose;
        notes.push(`Đang chạy CRRT (effluent ~${pt.crrtEffluent || 25} mL/kg/h): luôn kiểm tra chế độ lọc (CVVH/CVVHD/CVVHDF), lưu lượng dịch lọc thực tế và tình trạng tắc quả lọc.`);
      } else {
        doseText = `${drugObj.standard_dose} — Chưa có quy đổi CRRT cố định, cần tra cứu Sanford/Micromedex theo effluent.`;
      }
    } else if (metrics.renalMode === 'hd') {
      doseText = drugObj.hd_dose || drugObj.standard_dose;
      adjusted = true;
      modeBadge = 'HD';
    } else if (metrics.isARC && drugObj.arc_dose) {
      doseText = drugObj.arc_dose;
      adjusted = true;
      modeBadge = 'ARC';
      notes.push('Bệnh nhân có ARC (CrCl ≥ 130 mL/phút hoặc nguy cơ ICU): nguy cơ cao nồng độ thuốc dưới ngưỡng MIC — ưu tiên liều trần, truyền kéo dài/liên tục và TDM sớm.');
    } else if (metrics.crcl != null && Array.isArray(drugObj.renal_bands)) {
      const bands = drugObj.renal_bands;
      for (let i = 0; i < bands.length; i++) {
        if (metrics.crcl >= bands[i][0]) {
          doseText = bands[i][1];
          if (i > 0) { adjusted = true; modeBadge = 'Thận'; }
          break;
        }
      }
    }

    // Weight-based dynamic calculations (Vancomycin, Amikacin)
    if (drugObj.weight_dosing && pt.wt > 0) {
      const wd = drugObj.weight_dosing;
      const wUse = wd.weight_type === 'dosing' ? (metrics.dosingWt || pt.wt) : pt.wt;
      if (drugKey === 'van') {
        const load = Math.min(rd(wUse * (metrics.isARC ? 27.5 : wd.load_mg_kg), wd.step), wd.load_max);
        const maint = Math.min(rd(wUse * wd.maint_mg_kg, wd.step), wd.maint_max);
        if (metrics.renalMode === 'crrt') {
          const crrtMaint = Math.max(500, rd(wUse * 10, 250));
          doseText = `Liều nạp ${load} mg IV (1 lần); CRRT duy trì ~${crrtMaint} mg mỗi 12 giờ (7,5–10 mg/kg) + BẮT BUỘC TDM sau 24 giờ`;
        } else if (metrics.isARC) {
          doseText = `Liều nạp ${load} mg IV; ARC duy trì ${maint} mg mỗi 8 giờ (hoặc truyền liên tục) + BẮT BUỘC TDM sớm`;
        } else {
          doseText = `Liều nạp ${load} mg IV (1 lần); Duy trì ${maint} mg — ${doseText}`;
        }
      } else if (drugKey === 'amk') {
        const mgKg = (metrics.isARC || metrics.renalMode === 'crrt') ? 20 : wd.maint_mg_kg;
        const maint = Math.min(rd(wUse * mgKg, wd.step), metrics.isARC ? 2000 : wd.maint_max);
        const label = metrics.renalMode === 'crrt' ? `Liều nạp ~${maint} mg (${mgKg} mg/kg DW)` : `Liều ~${maint} mg (${mgKg} mg/kg DW)`;
        doseText = `${label} — ${doseText}`;
      }
    }

    // Special Apixaban ABC dose reduction hint
    if (drugKey === 'apix' && metrics.renalMode === 'none') {
      let abc = 0;
      if (pt.age >= 80) abc++;
      if (pt.wt > 0 && pt.wt <= 60) abc++;
      if (metrics.crMg >= 1.5) abc++;
      if (abc >= 2) {
        doseText = '2,5 mg PO x 2 lần/ngày (đạt ≥ 2 tiêu chí giảm liều ABC: Tuổi ≥80 / Cân ≤60 kg / Cr ≥133 µmol/L)';
        adjusted = true;
        modeBadge = 'ABC';
      }
    }

    // Hepatic note
    if (pt.child && pt.child !== 'none' && drugObj.hepatic_note) {
      notes.push(`Gan (Child-Pugh ${pt.child}): ${drugObj.hepatic_note}`);
    }
    if (pt.preg && drugObj.pregnancy_risk === 'avoid') {
      notes.push('THAI KỲ: Tránh dùng / Chống chỉ định — cần đổi thuốc an toàn hơn.');
    }
    if (drugObj.beta_lactam_loading && (adjusted || metrics.renalMode !== 'none')) {
      notes.push('Lưu ý PK/PD: Luôn giữ nguyên LIỀU ĐẦU (liều nạp đầy đủ), chỉ chỉnh các liều duy trì tiếp theo.');
    }

    return { doseText, adjusted, modeBadge, notes };
  }

  function getPrepInstructions(drugKey, drugObj, pt, metrics) {
    if (!drugObj || !drugObj.prep) return null;
    if (drugObj.prep.dynamic === 'vancomycin') {
      const w = pt.wt || 60;
      const load = Math.min(rd(w * 25, 250), 3000);
      const maint = Math.min(rd(w * 15, 250), 2000);
      const volL = Math.max(250, Math.ceil(load / 5 / 50) * 50);
      const minL = Math.max(60, Math.ceil(load / 10 / 30) * 30);
      const volM = Math.max(200, Math.ceil(maint / 5 / 50) * 50);
      const minM = Math.max(60, Math.ceil(maint / 10 / 30) * 30);
      return {
        steps: [
          { lab: `Liều nạp ${load} mg`, how: `Pha ${load} mg trong ≥ ${volL} mL NaCl 0,9%/G5% (≤ 5 mg/mL), truyền ≥ ${minL} phút (≤ 10 mg/phút)`, vol: volL, min: minL },
          { lab: `Liều duy trì ${maint} mg`, how: `Pha ${maint} mg trong ≥ ${volM} mL NaCl 0,9%/G5%, truyền ≥ ${minM} phút`, vol: volM, min: minM }
        ],
        note: drugObj.prep.note
      };
    }
    if (drugObj.prep.dynamic === 'amikacin') {
      const w = metrics.dosingWt || pt.wt || 60;
      const d = Math.min(rd(w * 15, 50), 1500);
      return {
        steps: [{ lab: `Liều ${d} mg`, how: `Pha ${d} mg vào 100–200 mL NaCl 0,9% hoặc G5%, truyền 30–60 phút`, vol: 100, min: 60 }],
        note: drugObj.prep.note
      };
    }
    return drugObj.prep;
  }

  function auditPrescription(drugKeys, pt, metrics, kb) {
    const alerts = [];
    const drugsMap = (kb.drugs && kb.drugs.drugs) || {};
    const rules = kb.interactions || { pair_rules: [], duplication_rules: [] };
    const uniqueKeys = [...new Set(drugKeys)].filter(k => drugsMap[k]);
    const hasTag = (k, tag) => (drugsMap[k].tags || []).includes(tag);

    // 1. Pairwise interaction rules
    (rules.pair_rules || []).forEach(rule => {
      let matched = false;
      let involved = [];
      if (rule.drugs_a && rule.drugs_b) {
        const hitA = uniqueKeys.filter(k => rule.drugs_a.includes(k));
        const hitB = uniqueKeys.filter(k => rule.drugs_b.includes(k));
        if (hitA.length && hitB.length) {
          matched = true;
          involved = [...new Set([...hitA, ...hitB])];
        }
      } else if (rule.tag_match && rule.tag_match.length === 2) {
        const [t1, t2] = rule.tag_match;
        if (t1 === t2) {
          const hits = uniqueKeys.filter(k => hasTag(k, t1));
          if (hits.length >= 2) { matched = true; involved = hits; }
        } else {
          const h1 = uniqueKeys.filter(k => hasTag(k, t1));
          const h2 = uniqueKeys.filter(k => hasTag(k, t2));
          if (h1.length && h2.length) { matched = true; involved = [...new Set([...h1, ...h2])]; }
        }
      }
      if (matched) {
        alerts.push({
          id: rule.id,
          severity: rule.severity,
          category: 'Tương tác thuốc',
          title: rule.title,
          drugsInvolved: involved.map(k => drugsMap[k].inn),
          detail: rule.mechanism,
          action: rule.recommendation,
          pcne: rule.pcne_suggest,
          source: rule.source
        });
      }
    });

    // 2. Duplication rules
    (rules.duplication_rules || []).forEach(rule => {
      let matched = false;
      let involved = [];
      if (rule.drugs_a && rule.drugs_b) {
        const hitA = uniqueKeys.filter(k => rule.drugs_a.includes(k));
        const hitB = uniqueKeys.filter(k => rule.drugs_b.includes(k));
        if (hitA.length && hitB.length) { matched = true; involved = [...new Set([...hitA, ...hitB])]; }
      } else if (rule.same_group) {
        const hits = uniqueKeys.filter(k => drugsMap[k].group === rule.same_group);
        if (hits.length >= 2) { matched = true; involved = hits; }
      }
      if (matched) {
        alerts.push({
          id: rule.id,
          severity: rule.severity,
          category: 'Trùng lặp trị liệu',
          title: rule.title,
          drugsInvolved: involved.map(k => drugsMap[k].inn),
          detail: rule.mechanism,
          action: rule.recommendation,
          pcne: rule.pcne_suggest,
          source: rule.source
        });
      }
    });

    // 3. Antithrombotic & Bleeding Stewardship Rules (ACS / AFib / Anticoag)
    const anticoagKeys = uniqueKeys.filter(k => hasTag(k, 'anticoagulant'));
    const antiplateletKeys = uniqueKeys.filter(k => hasTag(k, 'antiplatelet'));
    const antithrombKeys = uniqueKeys.filter(k => hasTag(k, 'antithrombotic'));
    const hasPPI = uniqueKeys.some(k => hasTag(k, 'ppi'));

    if (anticoagKeys.length >= 2) {
      const isBridge = anticoagKeys.includes('warf') && (anticoagKeys.includes('enox') || anticoagKeys.includes('ufh'));
      alerts.push({
        id: 'ANTICOAG_DUP',
        severity: isBridge ? 'moderate' : 'critical',
        category: 'Chống đông / Xuất huyết',
        title: isBridge
          ? 'Đang phối hợp VKA + Heparin/LMWH: Xác nhận giai đoạn bắc cầu (Bridging)?'
          : 'Trùng lặp ≥ 2 thuốc chống đông: Nguy cơ xuất huyết nghiêm trọng',
        drugsInvolved: anticoagKeys.map(k => drugsMap[k].inn),
        detail: isBridge
          ? 'Chỉ phối hợp tạm thời khi bắc cầu chờ INR đạt ngưỡng điều trị (2,0–3,0) ≥ 24 giờ.'
          : 'Dùng đồng thời nhiều thuốc chống đông làm tăng mạnh nguy cơ chảy máu đe dọa tính mạng.',
        action: isBridge
          ? 'Theo dõi INR sát và có kế hoạch ngừng ngay Heparin/Enoxaparin khi INR đạt đích.'
          : 'Kiểm tra y lệnh ngay và ngừng thuốc chống đông trùng lặp.',
        pcne: { p: 'P2.1', c: 'C1.4', i: 'I3.5' },
        source: 'ESC AF/ACS Guideline'
      });
    }

    // Triple antithrombotic therapy (Anticoagulant + Aspirin + P2Y12i)
    const hasAsa = uniqueKeys.includes('asa');
    const hasP2y12 = uniqueKeys.some(k => drugsMap[k].group === 'p2y12');
    if (anticoagKeys.length >= 1 && hasAsa && hasP2y12) {
      alerts.push({
        id: 'TRIPLE_ANTITHROMB',
        severity: 'major',
        category: 'Phác đồ Ba thuốc (Triple Therapy)',
        title: 'Phác đồ Ba thuốc (Kháng đông + Aspirin + P2Y12i): Giới hạn thời gian ngắn nhất',
        drugsInvolved: [...anticoagKeys, 'asa', ...uniqueKeys.filter(k => drugsMap[k].group === 'p2y12')].map(k => drugsMap[k].inn),
        detail: 'Phác đồ ba thuốc làm tăng gấp 2–3 lần nguy cơ xuất huyết nặng. Theo ESC ACS/AF, thường chỉ duy trì 1 tuần (hoặc tối đa 1 tháng nếu nguy cơ huyết khối stent rất cao), sau đó chuyển Dual Therapy (DOAC + Clopidogrel).',
        action: 'Xác định rõ ngày ngừng Aspirin (sau 7–30 ngày), ưu tiên Clopidogrel thay vì Ticagrelor, và BẮT BUỘC có PPI bảo vệ dạ dày (Pantoprazole/Rabeprazole).',
        pcne: { p: 'P2.1', c: 'C4.2', i: 'I1.3' },
        source: 'ESC ACS 2023 / ESC AF 2024'
      });
    }

    // Missing PPI when >= 2 antithrombotics
    if (antithrombKeys.length >= 2 && !hasPPI) {
      alerts.push({
        id: 'MISSING_PPI_GI',
        severity: 'major',
        category: 'Dự phòng Xuất huyết tiêu hóa',
        title: 'Đang phối hợp ≥ 2 thuốc chống huyết khối nhưng THIẾU thuốc bảo vệ dạ dày (PPI)',
        drugsInvolved: antithrombKeys.map(k => drugsMap[k].inn),
        detail: 'Bệnh nhân dùng DAPT (Aspirin + P2Y12i) hoặc Kháng đông + Kháng kết tập tiểu cầu có nguy cơ xuất huyết tiêu hóa trên cao.',
        action: 'Đề xuất bổ sung Pantoprazole 40 mg hoặc Rabeprazole 20 mg mỗi ngày (tránh Omeprazole/Esomeprazole nếu đang dùng Clopidogrel).',
        pcne: { p: 'P1.3', c: 'C1.5', i: 'I3.6' },
        source: 'ESC ACS / AF Guideline'
      });
    }

    // 4. Diabetes / Acute Inpatient Safety Rules
    if (uniqueKeys.includes('metf')) {
      const egfrLow = (metrics.egfr != null && metrics.egfr < 30) || metrics.renalMode === 'hd' || metrics.renalMode === 'crrt';
      const acuteOrLiver = pt.acuteSick || pt.child === 'C';
      if (egfrLow || acuteOrLiver) {
        const reasons = [];
        if (egfrLow) reasons.push(metrics.renalMode !== 'none' ? `đang ${metrics.renalMode.toUpperCase()}` : `eGFR = ${Math.round(metrics.egfr)} (<30)`);
        if (pt.acuteSick) reasons.push('đang nội viện nặng/sepsis/sốc/nhịn ăn');
        if (pt.child === 'C') reasons.push('xơ gan Child-Pugh C');
        alerts.push({
          id: 'METF_CONTRA',
          severity: 'critical',
          category: 'Đái tháo đường / An toàn',
          title: 'Metformin: CHỐNG CHỈ ĐỊNH / Cần tạm ngừng ngay (Nguy cơ Nhiễm toan lactic)',
          drugsInvolved: ['Metformin'],
          detail: `Phát hiện yếu tố nguy cơ cao: ${reasons.join(', ')}. Metformin tích lũy gây nhiễm toan lactic tỷ lệ tử vong cao.`,
          action: 'Ngừng Metformin ngay; chuyển sang phác đồ Insulin nội viện (Basal-Bolus hoặc bơm tiêm điện nếu ICU). Khởi lại khi ổn định và eGFR ≥ 30.',
          pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.5' },
          source: 'ADA Standards / BYT ĐTĐ'
        });
      }
    }

    if (uniqueKeys.includes('sglt2i') && (pt.acuteSick || metrics.renalMode === 'crrt')) {
      alerts.push({
        id: 'SGLT2_EDKA',
        severity: 'major',
        category: 'Đái tháo đường / ICU',
        title: 'SGLT2i trên bệnh nhân cấp tính/ICU/CRRT: Nguy cơ Nhiễm toan ceton đường huyết bình thường (euglycemic DKA)',
        drugsInvolved: [drugsMap.sglt2i.inn],
        detail: 'Trong sepsis, nhịn ăn, phẫu thuật, giảm thể tích tuần hoàn hoặc ICU, SGLT2i có thể gây toan ceton ngay cả khi đường huyết < 13,9 mmol/L.',
        action: 'Tạm ngừng SGLT2i trong giai đoạn bệnh cấp/nội viện nặng (Sick Day Rules) và theo dõi khí máu/ceton nếu toan chuyển hóa tăng khoảng trống anion; khởi lại trước xuất viện khi ổn định.',
        pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.5' },
        source: 'ADA Inpatient Care / ESC HF'
      });
    }

    if (metrics.glucose != null && metrics.glucose < 3.9 && uniqueKeys.some(k => hasTag(k, 'hypoglycemia_high'))) {
      alerts.push({
        id: 'HYPOGLYCEMIA_ACT',
        severity: 'critical',
        category: 'Cấp cứu Đường huyết',
        title: `Hạ đường huyết (${metrics.glucose} mmol/L < 3,9) khi đang dùng Insulin/Sulfonylurea`,
        drugsInvolved: uniqueKeys.filter(k => hasTag(k, 'hypoglycemia_high')).map(k => drugsMap[k].inn),
        detail: 'Nguy cơ hôn mê hạ đường huyết, rối loạn nhịp tim và tổn thương thần kinh không hồi phục.',
        action: 'Xử trí nâng đường huyết ngay (Glucose uống/truyền TM theo phác đồ), rà soát giảm 20–30% liều Insulin hoặc ngừng ngay Sulfonylurea.',
        pcne: { p: 'P2.1', c: 'C3.2', i: 'I3.2' },
        source: 'ADA Standards of Care'
      });
    }

    // 5. Enoxaparin Renal Accumulation
    if (uniqueKeys.includes('enox')) {
      if (metrics.renalMode === 'hd' || metrics.renalMode === 'crrt' || (metrics.crcl != null && metrics.crcl < 15)) {
        alerts.push({
          id: 'ENOX_RENAL_CRIT',
          severity: 'critical',
          category: 'Chống đông / Thận',
          title: 'Enoxaparin khi CrCl < 15 / HD / CRRT: Nguy cơ tích lũy xuất huyết nặng',
          drugsInvolved: [drugsMap.enox.inn],
          detail: 'Enoxaparin thải trừ chủ yếu qua thận, tích lũy mạnh khi suy thận nặng hoặc lọc máu, khó trung hòa hoàn toàn bằng Protamine.',
          action: 'Đề xuất chuyển sang Heparin không phân đoạn (UFH) truyền bơm tiêm điện chỉnh theo aPTT.',
          pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.1' },
          source: 'ESC ACS / BYT'
        });
      } else if (metrics.crcl != null && metrics.crcl < 30) {
        alerts.push({
          id: 'ENOX_RENAL_MOD',
          severity: 'major',
          category: 'Chống đông / Thận',
          title: `Enoxaparin khi CrCl ${Math.round(metrics.crcl)} mL/phút (15–29): BẮT BUỘC giảm 50% liều`,
          drugsInvolved: [drugsMap.enox.inn],
          detail: 'Dùng liều điều trị q12h gây tích lũy và tăng gấp đôi nguy cơ xuất huyết nặng.',
          action: 'Giảm liều điều trị còn 1 mg/kg SC mỗi 24 giờ (hoặc dự phòng 20–30 mg q24h); cân nhắc UFH nếu nguy cơ chảy máu cao.',
          pcne: { p: 'P2.1', c: 'C3.2', i: 'I3.2' },
          source: 'ESC ACS / SmPC'
        });
      }
    }

    // 6. CRRT & ARC Active Dosing Stewardship Alerts
    if (metrics.renalMode === 'crrt') {
      const crrtDrugs = uniqueKeys.filter(k => hasTag(k, 'crrt_key'));
      if (crrtDrugs.length) {
        alerts.push({
          id: 'CRRT_DOSE_ALERT',
          severity: 'major',
          category: 'Hiệu chỉnh CRRT (ICU)',
          title: `Đang lọc máu liên tục (CRRT ~${pt.crrtEffluent || 25} mL/kg/h): ${crrtDrugs.length} thuốc cần tối ưu liều CRRT`,
          drugsInvolved: crrtDrugs.map(k => drugsMap[k].inn),
          detail: 'CRRT thải trừ tốt các kháng sinh thân nước gắn protein thấp (Beta-lactam, Vancomycin, Amikacin, Levofloxacin). Chỉnh liều sai như suy thận không lọc máu sẽ gây thiếu liều trầm trọng, ngược lại tắc quả lọc gây ngộ độc.',
          action: 'Áp dụng liều nạp đầy đủ + liều CRRT trong bảng bên dưới, ưu tiên truyền kéo dài 3–4 giờ cho Beta-lactam và TDM Vancomycin/Amikacin sau 24 giờ.',
          pcne: { p: 'P1.2', c: 'C3.1', i: 'I3.2' },
          source: 'Sanford / ICU CRRT PK-PD'
        });
      }
    }

    if (metrics.isARC) {
      const arcDrugs = uniqueKeys.filter(k => hasTag(k, 'arc_key'));
      if (arcDrugs.length) {
        alerts.push({
          id: 'ARC_SUBTHERAPEUTIC',
          severity: 'major',
          category: 'ARC — Tăng thanh thải thận',
          title: `Phát hiện ARC (${metrics.crcl ? 'CrCl ' + Math.round(metrics.crcl) : 'cờ ICU'}): Nguy cơ THIẾU LIỀU dưới ngưỡng điều trị`,
          drugsInvolved: arcDrugs.map(k => drugsMap[k].inn),
          detail: 'Tăng thanh thải thận (CrCl ≥ 130 mL/phút — thường gặp ở BN ICU trẻ, chấn thương, bỏng, sepsis sớm) đào thải quá nhanh Beta-lactam, Vancomycin, Amikacin làm thất bại điều trị và chọn lọc vi khuẩn kháng thuốc.',
          action: 'Tăng lên liều trần ARC, chuyển Beta-lactam sang truyền kéo dài 3–4 giờ hoặc truyền liên tục (sau liều nạp), và lấy mẫu TDM Vancomycin/Amikacin sớm.',
          pcne: { p: 'P1.2', c: 'C3.1', i: 'I3.4' },
          source: 'IDSA / Surviving Sepsis / ICU PK-PD'
        });
      }
    }

    // 7. Standard Allergy / Pregnancy / Child-Pugh C / Hyperkalemia / Cefepime Neurotox
    uniqueKeys.forEach(k => {
      const d = drugsMap[k];
      if (pt.allergy === 'severe' && (d.allergy_group === 'penicillin' || d.group === 'beta_lactam_antipseudomonal')) {
        alerts.push({
          id: 'ALLERGY_BL_' + k, severity: 'critical', category: 'Dị ứng thuốc',
          title: `Dị ứng nặng Beta-lactam với ${d.inn}`,
          drugsInvolved: [d.inn],
          detail: 'Bệnh nhân có tiền sử phản vệ/SCARs với Penicillin/Beta-lactam.',
          action: 'Ngừng ngay; cân nhắc Aztreonam hoặc nhóm không Beta-lactam phù hợp.',
          pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.1' }, source: 'BYT / IDSA'
        });
      }
      if (pt.preg && d.pregnancy_risk === 'avoid') {
        alerts.push({
          id: 'PREG_' + k, severity: 'critical', category: 'Thai kỳ',
          title: `Chống chỉ định/Tránh dùng trong thai kỳ: ${d.inn}`,
          drugsInvolved: [d.inn],
          detail: 'Nguy cơ gây quái thai hoặc độc tính thai nhi.',
          action: 'Đổi sang lựa chọn an toàn trong thai kỳ (VD: Beta-lactam/Insulin/LMWH tùy bệnh cảnh).',
          pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.1' }, source: 'Dược thư QG / FDA'
        });
      }
      if (pt.child === 'C' && ['arni', 'apix', 'riva', 'tica', 'su'].includes(k)) {
        alerts.push({
          id: 'HEPATIC_C_' + k, severity: 'critical', category: 'Suy gan Child-Pugh C',
          title: `Chống chỉ định / Tránh dùng khi xơ gan Child-Pugh C: ${d.inn}`,
          drugsInvolved: [d.inn],
          detail: d.hepatic_note || 'Tăng phơi nhiễm thuốc, rối loạn đông máu hoặc nguy cơ hạ đường huyết nặng.',
          action: 'Rà soát ngừng hoặc đổi sang thuốc an toàn hơn trên nền xơ gan mất bù.',
          pcne: { p: 'P2.1', c: 'C1.1', i: 'I3.1' }, source: 'SmPC / ESC / ADA'
        });
      }
      if (metrics.kVal != null && metrics.kVal > 5.0 && (hasTag(k, 'hyperkalemia_risk') || hasTag(k, 'potassium_sparing'))) {
        alerts.push({
          id: 'HYPERK_' + k, severity: metrics.kVal > 5.5 ? 'critical' : 'major', category: 'Điện giải / Tăng K+',
          title: `Kali máu cao (${metrics.kVal} mmol/L) khi dùng ${d.inn}`,
          drugsInvolved: [d.inn],
          detail: 'Nguy cơ rối loạn nhịp tim nặng do tăng Kali máu.',
          action: metrics.kVal > 5.5 ? 'Tạm ngừng thuốc, kiểm tra ECG và xử trí hạ Kali máu.' : 'Theo dõi sát K+ và Creatinin; tránh khởi trị/tăng liều MRA.',
          pcne: { p: 'P2.1', c: 'C3.2', i: 'I3.5' }, source: 'ESC HF Guideline'
        });
      }
      if (k === 'fep' && ((metrics.crcl != null && metrics.crcl < 30) || metrics.renalMode === 'hd' || metrics.renalMode === 'crrt')) {
        alerts.push({
          id: 'FEP_NEURO', severity: 'major', category: 'Độc tính thần kinh',
          title: 'Cefepime trên nền suy thận nặng / lọc máu: Cảnh giác bệnh não',
          drugsInvolved: [d.inn],
          detail: 'Tích lũy Cefepime (hoặc khi tắc quả lọc CRRT) có thể gây lú lẫn, giật cơ, động kinh không co giật.',
          action: 'Đảm bảo chỉnh đúng liều và theo dõi sát tri giác; cân nhắc Meropenem nếu xuất hiện triệu chứng thần kinh.',
          pcne: { p: 'P2.1', c: 'C3.2', i: 'I4.1' }, source: 'Sanford / FDA Safety'
        });
      }
    });

    const order = { critical: 0, major: 1, moderate: 2, info: 3 };
    alerts.sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));
    return alerts;
  }

  // ==================== PROTOCOL BRANCH A: ANTIBIOTICS ====================
  function buildAbxProtocol(cfg, pt, metrics, kb) {
    const drugsMap = (kb.drugs && kb.drugs.drugs) || {};
    const abg = kb.antibiogram || {};
    const picked = [];
    const notes = [];
    let title = '';
    const severeAllergy = pt.allergy === 'severe';

    if (cfg.syndrome === 'cap') {
      if (cfg.capSeverity === 'out') {
        title = 'CAP Ngoại trú (BYT / IDSA)';
        if (!cfg.capComorb) {
          picked.push(severeAllergy ? 'dox' : 'amx');
          notes.push('Không bệnh nền: Amoxicillin liều cao (hoặc Doxycycline/Macrolide).');
        } else {
          if (severeAllergy) { picked.push('lvx'); } else { picked.push('amc', 'azm'); }
          notes.push('Có bệnh nền: phối hợp Beta-lactam + Macrolide/Doxycycline, hoặc FQ hô hấp.');
        }
      } else if (cfg.capSeverity === 'ward') {
        title = 'CAP Nội trú không ICU (BYT / IDSA)';
        if (cfg.mrsa) picked.push('van');
        if (cfg.pseudo) {
          picked.push(severeAllergy ? 'atm' : 'fep');
          notes.push('Có nguy cơ Pseudomonas: ưu tiên Beta-lactam phổ kháng Pseudomonas.');
        } else {
          if (severeAllergy) picked.push('lvx');
          else picked.push('cro', 'azm');
        }
      } else {
        title = 'CAP Nặng / ICU (BYT / IDSA)';
        if (cfg.pseudo) picked.push(severeAllergy ? 'atm' : 'fep', 'azm');
        else picked.push(severeAllergy ? 'atm' : 'cro', 'azm');
        if (cfg.mrsa) picked.push('van');
        notes.push('Cấy máu + đờm trước kháng sinh; rà soát xuống thang sau 48–72 giờ.');
      }
    } else if (cfg.syndrome === 'hap') {
      title = 'HAP / VAP — Viêm phổi bệnh viện / thở máy (BYT / IDSA)';
      picked.push(severeAllergy ? 'atm' : (cfg.mrsa ? 'fep' : 'tzp'));
      if (cfg.mrsa) {
        picked.push('van');
        notes.push('Ưu tiên Cefepime + Vancomycin thay vì TZP + Vancomycin để giảm nguy cơ AKI.');
      }
      if (cfg.shock) {
        picked.push('amk');
        notes.push('Sốc nhiễm khuẩn / nguy cơ MDR: cân nhắc phối hợp kép phủ Gram âm ngắn ngày (1–3 ngày).');
      }
    } else if (cfg.syndrome === 'uti') {
      title = 'Nhiễm khuẩn tiết niệu phức tạp / Viêm thận bể thận (BYT / IDSA)';
      if (cfg.esbl || cfg.shock) {
        picked.push(cfg.shock ? 'mem' : 'etp');
        notes.push('Nguy cơ ESBL cao: Carbapenem (Meropenem nếu sốc/ICU; Ertapenem nếu ổn định không nghi Pseudomonas).');
      } else {
        picked.push(severeAllergy ? 'atm' : 'cro');
      }
    } else if (cfg.syndrome === 'iai') {
      title = 'Nhiễm khuẩn ổ bụng (BYT / IDSA)';
      if (cfg.esbl || cfg.shock || cfg.pseudo) {
        picked.push(severeAllergy ? 'atm' : (cfg.shock ? 'mem' : 'tzp'));
        if (severeAllergy) picked.push('mtz');
        notes.push('TZP/Meropenem đã phủ kỵ khí — KHÔNG cộng thêm Metronidazole.');
      } else {
        picked.push(severeAllergy ? 'atm' : 'cro', 'mtz');
      }
    } else if (cfg.syndrome === 'sepsis') {
      title = 'Nhiễm khuẩn huyết / Sốc nhiễm khuẩn chưa rõ ổ (Surviving Sepsis / BYT)';
      picked.push(severeAllergy ? 'atm' : (cfg.esbl ? 'mem' : 'fep'));
      if (cfg.mrsa || cfg.shock) picked.push('van');
      if (cfg.shock) notes.push('Giờ vàng: Truyền kháng sinh trong vòng 1 giờ, luôn dùng LIỀU NẠP đầy đủ!');
    }

    if (metrics.renalMode === 'crrt') {
      notes.push(`Đang chạy CRRT (~${pt.crrtEffluent || 25} mL/kg/h): Tất cả liều bên dưới đã tự động quy đổi theo CRRT. Luôn kiểm tra tắc quả lọc và TDM.`);
    } else if (metrics.isARC) {
      notes.push('Phát hiện ARC (Tăng thanh thải thận): Liều bên dưới đã tự động tăng lên ngưỡng ARC / ưu tiên truyền kéo dài để tránh thất bại điều trị.');
    }

    if (abg && abg.thresholds && abg.thresholds.enterobacterales_ceftriaxone_s_pct != null) {
      const sPct = Number(abg.thresholds.enterobacterales_ceftriaxone_s_pct);
      if (sPct < 80 && picked.includes('cro')) {
        notes.push(`CẢNH BÁO VI SINH TẠI CƠ SỞ: Độ nhạy Ceftriaxone với Enterobacterales chỉ ${sPct}% (<80%) — cân nhắc nâng bậc theo kháng sinh đồ khoa!`);
      }
    }

    const items = [...new Set(picked)].map(k => ({
      key: k,
      inn: drugsMap[k] ? drugsMap[k].inn : k,
      eval: evalDrugDose(k, drugsMap[k], pt, metrics)
    }));

    return { title, items, notes };
  }

  // ==================== PROTOCOL BRANCH B: CARDIOLOGY / ACS / ANTICOAG ====================
  function buildCardioProtocol(cfg, pt, metrics, kb) {
    const drugsMap = (kb.drugs && kb.drugs.drugs) || {};
    const items = [];
    const notes = [];
    let title = '';
    let scoreSummary = '';

    if (cfg.mode === 'hf') {
      title = `Suy tim (${cfg.efType}) — Phác đồ 4 trụ cột (ESC / BYT)`;
      if (cfg.efType === 'HFrEF') {
        ['arni', 'sglt2i', 'mra'].forEach(k => items.push({ key: k, inn: drugsMap[k].inn, eval: evalDrugDose(k, drugsMap[k], pt, metrics) }));
        notes.push('Tứ trụ HFrEF: ARNI (hoặc ACEi/ARB) + Chẹn beta chọn lọc (Bisoprolol/Carvedilol/Metoprolol succinat) + MRA + SGLT2i.');
        notes.push('Chuyển từ ACEi sang ARNI: Bắt buộc rửa trôi tối thiểu 36 giờ.');
        if (metrics.kVal > 5.0) notes.push(`Kali máu hiện tại ${metrics.kVal} mmol/L (>5,0): thận trọng/chưa khởi trị MRA.`);
        if (pt.acuteSick) notes.push('Đang đợt cấp/ICU: cân nhắc tạm ngừng SGLT2i nếu sốc/sepsis/nhịn ăn để phòng euglycemic DKA.');
      } else {
        ['sglt2i'].forEach(k => items.push({ key: k, inn: drugsMap[k].inn, eval: evalDrugDose(k, drugsMap[k], pt, metrics) }));
        notes.push('HFmrEF / HFpEF (ESC Update): SGLT2i là nền tảng loại I giúp giảm nhập viện do suy tim & tử vong tim mạch; tối ưu lợi tiểu quai khi ứ dịch và kiểm soát bệnh đồng mắc.');
      }
    } else if (cfg.mode === 'af') {
      const cha = (cfg.afC ? 1 : 0) + (cfg.afH ? 1 : 0) + (pt.age >= 75 ? 2 : (pt.age >= 65 ? 1 : 0)) + (cfg.afD ? 1 : 0) + (cfg.afS ? 2 : 0) + (cfg.afV ? 1 : 0);
      const hasbled = (cfg.hbH ? 1 : 0) + (cfg.hbA ? 1 : 0) + (cfg.hbS ? 1 : 0) + (cfg.hbB ? 1 : 0) + (cfg.hbL ? 1 : 0) + (pt.age > 65 ? 1 : 0) + (cfg.hbD ? 1 : 0);
      title = 'Rung nhĩ (AFib) — Dự phòng đột quỵ & Kháng đông (ESC 2024 / BYT)';
      scoreSummary = `CHA₂DS₂-VA = ${cha} điểm | HAS-BLED = ${hasbled} điểm`;
      if (cha >= 2) {
        if (metrics.renalMode === 'crrt') {
          items.push({ key: 'ufh', inn: drugsMap.ufh.inn, eval: evalDrugDose('ufh', drugsMap.ufh, pt, metrics) });
          notes.push('Bệnh nhân đang CRRT: chuyển tạm sang Heparin không phân đoạn (UFH) theo aPTT thay vì DOAC.');
        } else {
          ['apix', 'riva', 'warf'].forEach(k => items.push({ key: k, inn: drugsMap[k].inn, eval: evalDrugDose(k, drugsMap[k], pt, metrics) }));
          notes.push('CHA₂DS₂-VA ≥ 2: Chỉ định kháng đông đường uống (khuyến cáo loại I). Ưu tiên DOAC hơn VKA trừ van cơ học hoặc hẹp hai lá vừa–nặng.');
        }
      } else if (cha === 1) {
        items.push({ key: 'apix', inn: drugsMap.apix.inn, eval: evalDrugDose('apix', drugsMap.apix, pt, metrics) });
        notes.push('CHA₂DS₂-VA = 1: Cân nhắc kháng đông đường uống cá thể hóa (loại IIa).');
      } else {
        notes.push('CHA₂DS₂-VA = 0: Nguy cơ đột quỵ thấp — thường không cần kháng đông dài hạn.');
      }
      if (hasbled >= 3) notes.push(`HAS-BLED = ${hasbled} (≥3): KHÔNG phải chống chỉ định kháng đông, nhưng cần xử trí yếu tố nguy cơ chảy máu có thể sửa đổi (HA, NSAID, rượu, bổ sung PPI).`);
    } else if (cfg.mode === 'acs') {
      // ACS & Antithrombotic Combinations (ESC 2023)
      const acsTypeLabel = cfg.acsType === 'acs_af' ? 'ACS kèm Rung nhĩ cần Kháng đông (Triple -> Dual Therapy)' : (cfg.acsType === 'acs_hbr' ? 'ACS Nguy cơ Xuất huyết cao (HBR)' : 'Hội chứng vành cấp (NSTE-ACS / STEMI can thiệp PCI)');
      title = `${acsTypeLabel} (ESC 2023 / BYT)`;
      const picks = [];

      if (cfg.acsType === 'acs_af') {
        scoreSummary = 'Phác đồ 3 thuốc ngắn hạn (1 tuần – tối đa 1 tháng) -> Dual Therapy (DOAC + Clopidogrel tới 12 tháng)';
        picks.push('asa', 'clop');
        if (metrics.renalMode === 'crrt' || metrics.renalMode === 'hd' || (metrics.crcl != null && metrics.crcl < 15)) {
          picks.push('ufh');
          notes.push('Suy thận nặng / lọc máu: dùng UFH trong giai đoạn cấp thay cho DOAC/Enoxaparin.');
        } else {
          picks.push('apix');
        }
        picks.push('ppi_pan', 'statin');
        notes.push('TUYỆT ĐỐI tránh Ticagrelor/Prasugrel trong phác đồ ba thuốc — bắt buộc chọn Clopidogrel 75 mg/ngày để giảm xuất huyết.');
        notes.push('Bắt buộc kê kèm Pantoprazole/Rabeprazole bảo vệ dạ dày (KHÔNG dùng Omeprazole/Esomeprazole với Clopidogrel).');
      } else if (cfg.acsType === 'acs_hbr') {
        scoreSummary = 'Chiến lược DAPT rút ngắn (1–3 tháng) -> Đơn trị Clopidogrel/Aspirin';
        picks.push('asa', 'clop');
        picks.push((metrics.crcl != null && metrics.crcl < 30) || metrics.renalMode !== 'none' ? 'ufh' : 'enox');
        picks.push('ppi_pan', 'statin');
        notes.push('Nguy cơ xuất huyết cao (HBR): ưu tiên Clopidogrel thay vì Ticagrelor hoặc xuống thang DAPT sớm sau 1–3 tháng.');
        notes.push('Kiểm tra chức năng thận trước khi chọn Enoxaparin (giảm 50% khi CrCl 15–29; đổi UFH khi CrCl < 15/lọc máu).');
      } else {
        scoreSummary = 'DAPT chuẩn 12 tháng (Aspirin ≤ 100 mg + P2Y12i mạnh) + Kháng đông cấp + Statin cường độ cao';
        picks.push('asa', pt.child === 'C' ? 'clop' : 'tica');
        picks.push((metrics.crcl != null && metrics.crcl < 30) || metrics.renalMode !== 'none' ? 'ufh' : 'enox');
        picks.push('ppi_pan', 'statin');
        if (pt.child === 'C') notes.push('Bệnh nhân xơ gan Child-Pugh C: Ticagrelor CHỐNG CHỈ ĐỊNH — đã tự động đổi sang Clopidogrel.');
        else notes.push('Ticagrelor ưu tiên trong ACS không có chống chỉ định chảy máu/gan nặng; ĐẢM BẢO liều duy trì Aspirin ≤ 100 mg/ngày.');
        notes.push('Bắt buộc Statin cường độ cao (Atorvastatin 40–80 mg hoặc Rosuvastatin 20–40 mg, đích LDL-C < 1,4 mmol/L & giảm ≥ 50% nền).');
      }

      picks.forEach(k => items.push({ key: k, inn: drugsMap[k].inn, eval: evalDrugDose(k, drugsMap[k], pt, metrics) }));
    }

    return { title, scoreSummary, items, notes };
  }

  // ==================== PROTOCOL BRANCH C: DIABETES / ENDOCRINOLOGY ====================
  function buildEndoProtocol(cfg, pt, metrics, kb) {
    const drugsMap = (kb.drugs && kb.drugs.drugs) || {};
    const picks = [];
    const notes = [];
    let title = '';
    let scoreSummary = `HbA1c: ${metrics.hba1c != null ? metrics.hba1c + '%' : '—'} | Đường huyết: ${metrics.glucose != null ? metrics.glucose + ' mmol/L' : '—'} (${metrics.glucoseStatus})`;

    if (cfg.setting === 'inpatient') {
      title = 'Quản lý Đái tháo đường Nội viện / Cấp cứu – ICU (ADA / BYT)';
      const w = pt.wt || 60;
      const isReduced = (metrics.egfr != null && metrics.egfr < 45) || metrics.renalMode !== 'none' || pt.age >= 75 || pt.child === 'C';
      const tddFactor = isReduced ? 0.25 : 0.4;
      const tdd = Math.max(10, Math.round(w * tddFactor));
      const basal = Math.round(tdd * 0.5);
      const bolusEach = Math.max(2, Math.round((tdd * 0.5) / 3));

      if (metrics.renalMode === 'crrt' || cfg.icuMode) {
        picks.push('ins_r');
        notes.push('ICU / CRRT / Huyết động không ổn định: Ưu tiên bơm tiêm điện Regular Insulin tĩnh mạch (1 UI/mL), giữ đường huyết đích 7,8–10,0 mmol/L; kiểm tra ĐH mỗi 1–2 giờ và theo dõi Kali máu sát.');
      } else {
        picks.push('ins_b', 'ins_r');
        notes.push(`Ước tính phác đồ Basal-Bolus (${tddFactor} UI/kg/ngày × ${w} kg ≈ ${tdd} UI/ngày): Insulin nền ~${basal} UI/ngày + Insulin nhanh ~${bolusEach} UI trước mỗi bữa ăn chính (3 bữa).`);
        if (isReduced) notes.push('Đã giảm liều khởi đầu (~0,2–0,3 UI/kg/ngày) do bệnh nhân có suy thận / cao tuổi / suy gan (nguy cơ hạ đường huyết cao).');
        notes.push('TRÁNH dùng đơn trị Sliding Scale Insulin kéo dài vì gây dao động đường huyết mạnh.');
      }
      notes.push('SICK DAY RULES (Nội viện cấp): TẠM NGỪNG Metformin (nguy cơ toan lactic), SGLT2i (nguy cơ euglycemic DKA) và Sulfonylurea (nguy cơ hạ ĐH nặng).');
    } else {
      title = 'Đái tháo đường típ 2 Ngoại trú — Cá thể hóa theo Bệnh đồng mắc (ADA / BYT)';
      const hasCardioRenal = cfg.dmAscvd || cfg.dmHf || cfg.dmCkd;

      // Metformin check
      if ((metrics.egfr == null || metrics.egfr >= 30) && metrics.renalMode === 'none' && pt.child !== 'C') {
        picks.push('metf');
        if (metrics.egfr != null && metrics.egfr < 45) {
          notes.push('eGFR 30–44: Không khởi trị mới Metformin; nếu đang dùng sẵn thì giảm tối đa còn 1000 mg/ngày và kiểm tra eGFR mỗi 3 tháng.');
        }
      } else {
        notes.push('CHỐNG CHỈ ĐỊNH Metformin (eGFR < 30 / lọc máu / xơ gan Child-Pugh C) — đã loại khỏi phác đồ.');
      }

      if (cfg.dmHf || cfg.dmCkd) {
        if ((metrics.egfr == null || metrics.egfr >= 20) && metrics.renalMode === 'none') {
          picks.push('sglt2i');
          notes.push('Có Suy tim hoặc Bệnh thận mạn (CKD): SGLT2i là lựa chọn ưu tiên hàng đầu ĐỘC LẬP với HbA1c nền để bảo vệ tim–thận.');
        }
      }
      if (cfg.dmAscvd || cfg.dmObese || (cfg.dmCkd && !picks.includes('sglt2i'))) {
        picks.push('glp1');
        notes.push('Có ASCVD / nguy cơ tim mạch cao / béo phì: Ưu tiên GLP-1 RA đã chứng minh lợi ích tim mạch (KHÔNG phối hợp kèm DPP-4i).');
      }
      if (!hasCardioRenal && !cfg.dmObese) {
        if (cfg.dmHypoRisk || (metrics.egfr != null && metrics.egfr < 45)) {
          picks.push('dpp4');
          notes.push('Nguy cơ hạ đường huyết cao / cao tuổi / CKD: Ưu tiên DPP-4i (Linagliptin không cần chỉnh liều thận; Sitagliptin chỉnh theo eGFR); TRÁNH Sulfonylurea.');
        } else {
          picks.push('sglt2i', 'dpp4');
          notes.push('Tối ưu kiểm soát đường huyết ít hạ ĐH và không tăng cân.');
        }
      }
      if (metrics.hba1c != null && metrics.hba1c >= 9.0) {
        picks.push('ins_b');
        notes.push(`HbA1c = ${metrics.hba1c}% (≥9–10%) hoặc có triệu chứng dị hóa (sụt cân, đa niệu): cân nhắc phối hợp sớm Insulin nền hoặc GLP-1 RA.`);
      }
    }

    const items = [...new Set(picks)].map(k => ({
      key: k,
      inn: drugsMap[k] ? drugsMap[k].inn : k,
      eval: evalDrugDose(k, drugsMap[k], pt, metrics)
    }));

    return { title, scoreSummary, items, notes };
  }

  return {
    calcPatientMetrics,
    evalDrugDose,
    getPrepInstructions,
    auditPrescription,
    buildAbxProtocol,
    buildCardioProtocol,
    buildEndoProtocol
  };
})();
