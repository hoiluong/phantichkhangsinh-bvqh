/**
 * js/ui.js - UI Controller for Clinical Pharmacy CDSS v3
 * Bệnh viện Phong - Da liễu Trung ương Quy Hòa · Phòng Quản lý chất lượng · DS. Lương Văn Hội
 */
const AppUI = (function () {
  let KB = {};
  let state = {
    pt: Store.loadPatient(),
    rx: Store.loadRx(),
    logs: Store.loadLogs(),
    abg: {},
    sbar: {},
    activeTab: 'tab-patient',
    protoBranch: 'abx',
    rxDomainFilter: 'all',
    rxSearch: '',
    currentVersion: '3.1.0',
    prepSubTab: 'ast',
    astMethod: 'manual',
    astOrganism: 'paeruginosa',
    astSpecimen: 'wound',
    astDtest: false,
    astEsbl: false,
    astValues: {}
  };

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function toast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._tid);
    toast._tid = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function nowViDateTime() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function init() {
    KB = await Store.loadKnowledgeBase();
    const cfg = KB.config || {};
    state.currentVersion = cfg.app_version || '3.0.0';
    state.abg = Store.loadAntibiogram(KB.antibiogram);
    KB.antibiogram = state.abg;
    state.sbar = Store.loadSbar(cfg);
    if (!state.sbar.consultDate) state.sbar.consultDate = nowViDateTime();

    applyBranding(cfg);
    registerNetworkFirstSW();
    populatePcneSelects();
    bindNavigation();
    bindPatientForm();
    bindProtocolForms();
    bindRxCatalog();
    bindPcneForm();
    bindAntibiogramForm();
    bindAstModule();
    bindSbarForm();
    bindGlobalActions();

    syncPatientFormFromState();
    syncAntibiogramFromState();
    syncSbarFormFromState();
    renderAll();

    // Kiểm tra bản cập nhật online ngay khi mở trang và mỗi 15 phút
    checkForUpdates(false);
    setInterval(() => checkForUpdates(false), 15 * 60 * 1000);
    window.addEventListener('online', updateConnectionBadge);
    window.addEventListener('offline', updateConnectionBadge);
  }

  function applyBranding(cfg) {
    if (cfg.app_name && $('hdr-app-title')) $('hdr-app-title').textContent = cfg.app_name;
    if ($('hdr-org-sub')) {
      const hosp = cfg.hospital_name || 'Bệnh viện Phong - Da liễu Trung ương Quy Hòa';
      const dept = cfg.department_name || 'Phòng Quản lý chất lượng';
      const author = cfg.designer_name || 'DS. Lương Văn Hội';
      $('hdr-org-sub').textContent = `${hosp} · ${dept} · Thiết kế: ${author}`;
    }
    const cleanDomain = (cfg.custom_domain || 'https://phantichkhangsinhbvqh.netlify.app').replace(/^https?:\/\//, '');
    if ($('domain-pill')) $('domain-pill').textContent = cleanDomain;
    if ($('ftr-domain')) $('ftr-domain').textContent = cleanDomain;
    if ($('ftr-version')) $('ftr-version').textContent = 'v' + (cfg.app_version || '3.0.0');
    if ($('ftr-updated')) $('ftr-updated').textContent = cfg.kb_updated || '2026-12-14';
    updateConnectionBadge();
  }

  function updateConnectionBadge() {
    const pill = $('online-status-pill');
    if (!pill) return;
    const isOnline = navigator.onLine && KB._sourceMode !== 'local-fallback';
    pill.textContent = isOnline
      ? `● Online · v${state.currentVersion}`
      : `● Ngoại tuyến dự phòng · v${state.currentVersion}`;
    pill.className = 'status-pill ' + (isOnline ? 'status-online' : 'status-offline');
  }

  function registerNetworkFirstSW() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  async function checkForUpdates(manual) {
    const remote = await Store.checkOnlineVersion();
    if (!remote) {
      if (manual) toast('Đang chạy ở chế độ cục bộ hoặc chưa kết nối được tới máy chủ.');
      return;
    }
    if (remote.version && remote.version !== state.currentVersion) {
      const banner = $('update-banner');
      const txt = $('update-banner-text');
      if (txt) {
        txt.textContent = `Đã có bản cập nhật mới v${remote.version} (${remote.kb_updated || ''}): ${remote.changelog || 'Cập nhật dữ liệu tri thức mới nhất.'}`;
      }
      if (banner) banner.classList.remove('hidden');
      if (manual) toast(`Phát hiện bản mới v${remote.version}! Bấm "Tải bản mới ngay".`);
    } else if (manual) {
      // Nạp nóng lại JSON tri thức từ server để nhận mọi chỉnh sửa nhỏ không đổi số version
      KB = await Store.loadKnowledgeBase();
      state.abg = Store.loadAntibiogram(KB.antibiogram);
      KB.antibiogram = state.abg;
      applyBranding(KB.config || {});
      renderAll();
      toast(`Đã đồng bộ trực tuyến mới nhất (v${state.currentVersion} · ${remote.kb_updated || ''}).`);
    }
  }

  function bindNavigation() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.target));
    });
    document.querySelectorAll('.branch-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.protoBranch = btn.dataset.branch;
        document.querySelectorAll('.branch-btn').forEach(b => b.classList.toggle('active', b === btn));
        $('proto-abx').classList.toggle('hidden', state.protoBranch !== 'abx');
        $('proto-cardio').classList.toggle('hidden', state.protoBranch !== 'cardio');
        $('proto-endo').classList.toggle('hidden', state.protoBranch !== 'endo');
        renderProtocols();
      });
    });
  }

  function switchTab(targetId) {
    state.activeTab = targetId;
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.target === targetId));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === targetId));
    renderAll();
  }

  function bindPatientForm() {
    const fields = ['pt-age', 'pt-sex', 'pt-wt', 'pt-ht', 'pt-cr', 'pt-cr-unit', 'pt-k', 'pt-hba1c', 'pt-glucose', 'pt-child', 'pt-allergy', 'pt-renal-mode', 'pt-crrt-eff', 'pt-arc-manual', 'pt-acute-sick', 'pt-preg'];
    fields.forEach(id => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', readPatientFromForm);
      el.addEventListener('change', readPatientFromForm);
    });
  }

  function syncPatientFormFromState() {
    const p = state.pt;
    $('pt-age').value = p.age;
    $('pt-sex').value = p.sex;
    $('pt-wt').value = p.wt;
    $('pt-ht').value = p.ht;
    $('pt-cr').value = p.cr;
    $('pt-cr-unit').value = p.crUnit || 'umol';
    $('pt-k').value = p.k ?? '';
    $('pt-hba1c').value = p.hba1c ?? '';
    $('pt-glucose').value = p.glucose ?? '';
    $('pt-child').value = p.child || 'none';
    $('pt-allergy').value = p.allergy || 'none';
    $('pt-renal-mode').value = p.renalMode || 'none';
    $('pt-crrt-eff').value = p.crrtEffluent || 25;
    $('pt-arc-manual').checked = Boolean(p.arcManual);
    $('pt-acute-sick').checked = Boolean(p.acuteSick);
    $('pt-preg').checked = Boolean(p.preg);
    toggleCrrtField();
  }

  function toggleCrrtField() {
    const isCrrt = $('pt-renal-mode').value === 'crrt';
    $('crrt-eff-wrap').classList.toggle('hidden', !isCrrt);
  }

  function readPatientFromForm() {
    toggleCrrtField();
    state.pt = {
      age: Number($('pt-age').value) || 0,
      sex: $('pt-sex').value,
      wt: Number($('pt-wt').value) || 0,
      ht: Number($('pt-ht').value) || 0,
      cr: Number($('pt-cr').value) || 0,
      crUnit: $('pt-cr-unit').value,
      k: $('pt-k').value === '' ? null : Number($('pt-k').value),
      hba1c: $('pt-hba1c').value === '' ? null : Number($('pt-hba1c').value),
      glucose: $('pt-glucose').value === '' ? null : Number($('pt-glucose').value),
      child: $('pt-child').value,
      allergy: $('pt-allergy').value,
      renalMode: $('pt-renal-mode').value,
      crrtEffluent: Number($('pt-crrt-eff').value) || 25,
      arcManual: $('pt-arc-manual').checked,
      acuteSick: $('pt-acute-sick').checked,
      preg: $('pt-preg').checked
    };
    Store.savePatient(state.pt);
    renderAll();
  }

  function bindProtocolForms() {
    document.querySelectorAll('#proto-abx input, #proto-abx select, #proto-cardio input, #proto-cardio select, #proto-endo input, #proto-endo select').forEach(el => {
      el.addEventListener('change', () => {
        if (el.id === 'abx-syndrome') {
          $('cap-options').classList.toggle('hidden', el.value !== 'cap');
        }
        if (el.id === 'cardio-mode') {
          $('cardio-hf-opts').classList.toggle('hidden', el.value !== 'hf');
          $('cardio-af-opts').classList.toggle('hidden', el.value !== 'af');
          $('cardio-acs-opts').classList.toggle('hidden', el.value !== 'acs');
        }
        if (el.id === 'endo-setting') {
          $('endo-out-opts').classList.toggle('hidden', el.value !== 'outpatient');
          $('endo-in-opts').classList.toggle('hidden', el.value !== 'inpatient');
        }
        renderProtocols();
      });
    });
  }

  function bindRxCatalog() {
    $('rx-search').addEventListener('input', e => {
      state.rxSearch = e.target.value.trim().toLowerCase();
      renderRxCatalog();
    });
    document.querySelectorAll('.domain-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.rxDomainFilter = btn.dataset.domain;
        document.querySelectorAll('.domain-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderRxCatalog();
      });
    });
    $('btn-clear-rx').addEventListener('click', () => {
      state.rx = [];
      Store.saveRx(state.rx);
      renderAll();
      toast('Đã xóa sạch đơn thuốc hiện tại.');
    });
    $('btn-audit-to-sbar').addEventListener('click', () => {
      autofillSbarFromCurrentCase();
      switchTab('tab-sbar');
      toast('Đã tổng hợp toàn bộ đơn & cảnh báo sang Phiếu SBAR A4.');
    });
  }

  function populatePcneSelects() {
    const pcne = KB.pcne || {};
    const fill = (id, list) => {
      const el = $(id);
      if (!el || !list) return;
      el.innerHTML = list.map(x => `<option value="${esc(x.code)}">${esc(x.label)}</option>`).join('');
    };
    fill('log-p', pcne.problems);
    fill('log-c', pcne.causes);
    fill('log-i', pcne.interventions);
    fill('log-a', pcne.acceptance);
    fill('log-o', pcne.outcomes);

    fill('sbar-p', pcne.problems);
    fill('sbar-c', pcne.causes);
    fill('sbar-i', pcne.interventions);
    fill('sbar-a', pcne.acceptance);
  }

  function bindPcneForm() {
    $('pcne-form').addEventListener('submit', e => {
      e.preventDefault();
      const entry = {
        ward: $('log-ward').value.trim(),
        caseCode: $('log-case').value.trim(),
        drugs: $('log-drugs').value.trim(),
        pCode: $('log-p').value,
        cCode: $('log-c').value,
        iCode: $('log-i').value,
        aCode: $('log-a').value,
        oCode: $('log-o').value,
        note: $('log-note').value.trim()
      };
      if (!entry.note) { toast('Vui lòng nhập nội dung can thiệp / trao đổi SBAR.'); return; }
      Store.addLog(entry);
      state.logs = Store.loadLogs();
      $('log-note').value = '';
      renderLogs();
      toast('Đã lưu ca can thiệp PCNE v9.1 vào bộ nhớ máy.');
    });

    $('btn-pcne-form-to-sbar').addEventListener('click', () => {
      const note = $('log-note').value.trim();
      const parsed = parseSbarText(note);
      state.sbar = Object.assign({}, state.sbar, {
        consultDate: nowViDateTime(),
        ward: $('log-ward').value.trim() || state.sbar.ward,
        caseCode: $('log-case').value.trim() || state.sbar.caseCode,
        drugsText: $('log-drugs').value.trim() || state.sbar.drugsText,
        pCode: $('log-p').value,
        cCode: $('log-c').value,
        iCode: $('log-i').value,
        aCode: $('log-a').value,
        situation: parsed.s || state.sbar.situation,
        background: parsed.b || state.sbar.background,
        assessment: parsed.a || state.sbar.assessment,
        recommendation: parsed.r || state.sbar.recommendation
      });
      Store.saveSbar(state.sbar);
      syncSbarFormFromState();
      switchTab('tab-sbar');
      toast('Đã chuyển biểu mẫu PCNE sang Phiếu Hội chẩn SBAR A4.');
    });

    $('btn-export-csv').addEventListener('click', () => {
      downloadFile(Store.exportLogsCSV(), `nhat-ky-can-thiep-PCNE-BVQH-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
      toast('Đã xuất file CSV (UTF-8 cho Excel).');
    });
  }

  function bindAntibiogramForm() {
    $('abg-form').addEventListener('submit', e => {
      e.preventDefault();
      state.abg = {
        hospital_name: $('abg-hosp').value.trim() || 'Bệnh viện Phong - Da liễu Trung ương Quy Hòa',
        updated_quarter: $('abg-quarter').value.trim() || 'Q4/2026',
        verified: true,
        thresholds: {
          enterobacterales_ceftriaxone_s_pct: $('abg-cro-s').value === '' ? null : Number($('abg-cro-s').value),
          mrsa_pct: $('abg-mrsa').value === '' ? null : Number($('abg-mrsa').value),
          pseudomonas_tzp_s_pct: $('abg-tzp-s').value === '' ? null : Number($('abg-tzp-s').value)
        }
      };
      Store.saveAntibiogram(state.abg);
      KB.antibiogram = state.abg;
      renderProtocols();
      toast('Đã cập nhật Kháng sinh đồ cơ sở.');
    });
  }

  function syncAntibiogramFromState() {
    const a = state.abg || {};
    const th = a.thresholds || {};
    $('abg-hosp').value = a.hospital_name || '';
    $('abg-quarter').value = a.updated_quarter || '';
    $('abg-cro-s').value = th.enterobacterales_ceftriaxone_s_pct ?? '';
    $('abg-mrsa').value = th.mrsa_pct ?? '';
    $('abg-tzp-s').value = th.pseudomonas_tzp_s_pct ?? '';
  }

  // ==================== SBAR FORM & A4 PRINT ENGINE ====================
  function bindSbarForm() {
    const ids = [
      'sbar-form-no', 'sbar-date', 'sbar-ward', 'sbar-bed', 'sbar-case', 'sbar-urgency',
      'sbar-pharmacist', 'sbar-doctor', 'sbar-dx', 'sbar-drugs',
      'sbar-p', 'sbar-c', 'sbar-i', 'sbar-a',
      'sbar-s', 'sbar-b', 'sbar-a-text', 'sbar-r', 'sbar-mon',
      'sbar-inc-rx', 'sbar-inc-alerts'
    ];
    ids.forEach(id => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', readSbarFromForm);
      el.addEventListener('change', readSbarFromForm);
    });

    $('btn-sbar-autofill').addEventListener('click', () => {
      autofillSbarFromCurrentCase();
      toast('Đã tự động tổng hợp dữ liệu từ Tab 1 & Tab 3 vào Phiếu SBAR.');
    });

    $('btn-sbar-save-pcne').addEventListener('click', () => {
      readSbarFromForm();
      const s = state.sbar;
      const combinedNote = `[SBAR] S: ${s.situation || '—'} | B: ${s.background || '—'} | A: ${s.assessment || '—'} | R: ${s.recommendation || '—'}`;
      Store.addLog({
        ward: s.ward || 'Khoa Lâm sàng',
        caseCode: s.caseCode || 'Ẩn danh',
        drugs: s.drugsText || state.rx.map(k => (KB.drugs.drugs[k] || {}).inn || k).join(' + '),
        pCode: s.pCode || 'P2.1',
        cCode: s.cCode || 'C1.3',
        iCode: s.iCode || 'I1.3',
        aCode: s.aCode || 'A3.1',
        oCode: 'O0.0',
        note: combinedNote
      });
      state.logs = Store.loadLogs();
      renderLogs();
      updateBadges(ClinicalEngine.calcPatientMetrics(state.pt));
      toast('Đã lưu nội dung Phiếu SBAR vào Nhật ký PCNE (Tab 4).');
    });

    $('btn-print-sbar').addEventListener('click', printSbarA4);
  }

  function syncSbarFormFromState() {
    const s = state.sbar;
    $('sbar-form-no').value = s.formNo || '';
    $('sbar-date').value = s.consultDate || nowViDateTime();
    $('sbar-ward').value = s.ward || '';
    $('sbar-bed').value = s.bed || '';
    $('sbar-case').value = s.caseCode || '';
    $('sbar-urgency').value = s.urgency || 'Thường quy (trong 24 giờ)';
    $('sbar-pharmacist').value = s.pharmacist || (KB.config && KB.config.default_pharmacist) || 'DS. Lương Văn Hội';
    $('sbar-doctor').value = s.doctor || '';
    $('sbar-dx').value = s.diagnosis || '';
    $('sbar-drugs').value = s.drugsText || '';
    if (s.pCode) $('sbar-p').value = s.pCode;
    if (s.cCode) $('sbar-c').value = s.cCode;
    if (s.iCode) $('sbar-i').value = s.iCode;
    if (s.aCode) $('sbar-a').value = s.aCode;
    $('sbar-s').value = s.situation || '';
    $('sbar-b').value = s.background || '';
    $('sbar-a-text').value = s.assessment || '';
    $('sbar-r').value = s.recommendation || '';
    $('sbar-mon').value = s.monitoring || '';
    $('sbar-inc-rx').checked = s.includeRxTable !== false;
    $('sbar-inc-alerts').checked = s.includeAlertsBox !== false;
  }

  function readSbarFromForm() {
    state.sbar = {
      formNo: $('sbar-form-no').value.trim(),
      consultDate: $('sbar-date').value.trim(),
      ward: $('sbar-ward').value.trim(),
      bed: $('sbar-bed').value.trim(),
      caseCode: $('sbar-case').value.trim(),
      urgency: $('sbar-urgency').value,
      pharmacist: $('sbar-pharmacist').value.trim(),
      doctor: $('sbar-doctor').value.trim(),
      diagnosis: $('sbar-dx').value.trim(),
      drugsText: $('sbar-drugs').value.trim(),
      pCode: $('sbar-p').value,
      cCode: $('sbar-c').value,
      iCode: $('sbar-i').value,
      aCode: $('sbar-a').value,
      situation: $('sbar-s').value,
      background: $('sbar-b').value,
      assessment: $('sbar-a-text').value,
      recommendation: $('sbar-r').value,
      monitoring: $('sbar-mon').value,
      includeRxTable: $('sbar-inc-rx').checked,
      includeAlertsBox: $('sbar-inc-alerts').checked
    };
    Store.saveSbar(state.sbar);
    renderSbarPreview();
  }

  function buildRenalLabel(m) {
    if (m.renalMode === 'crrt') return `CRRT (lưu lượng dịch lọc ~${state.pt.crrtEffluent || 25} mL/kg/h)`;
    if (m.renalMode === 'hd') return 'Lọc máu chu kỳ (IHD)';
    if (m.crcl != null) return `CrCl ${m.crcl.toFixed(1)} mL/phút${m.isARC ? ' [ARC — Tăng thanh thải thận]' : ''}`;
    return 'Chưa rõ chức năng thận';
  }

  function autofillSbarFromCurrentCase() {
    const m = ClinicalEngine.calcPatientMetrics(state.pt);
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};
    const alerts = ClinicalEngine.auditPrescription(state.rx, state.pt, m, KB);
    const drugNames = state.rx.map(k => (drugsMap[k] || {}).inn || k);
    const renalStr = buildRenalLabel(m);
    const topAlert = alerts[0];

    const sLines = alerts.length
      ? `Qua rà soát đơn thuốc (${drugNames.join(', ') || 'chưa chọn thuốc'}), phát hiện ${alerts.length} vấn đề liên quan đến thuốc (DRP), trọng tâm: ${alerts.slice(0, 3).map(a => a.title).join('; ')}.`
      : `Hội chẩn tối ưu hóa liều dùng và theo dõi an toàn sử dụng thuốc cho đơn hiện tại (${drugNames.join(', ') || 'chưa chọn thuốc'}).`;

    const flagsText = [
      state.pt.acuteSick ? 'bệnh cấp tính/Sepsis/Sick-Day' : '',
      state.pt.child !== 'none' ? `xơ gan Child-Pugh ${state.pt.child}` : '',
      state.pt.allergy !== 'none' ? `dị ứng Beta-lactam (${state.pt.allergy === 'severe' ? 'Nặng' : 'Nhẹ'})` : '',
      state.pt.preg ? 'phụ nữ có thai' : ''
    ].filter(Boolean).join(', ');

    const bText = `BN ${state.pt.age} tuổi, giới ${state.pt.sex === 'M' ? 'Nam' : 'Nữ'}, cân nặng ${state.pt.wt} kg (BMI ${m.bmi ? m.bmi.toFixed(1) : '—'}), ${renalStr}, eGFR ${m.egfr ? m.egfr.toFixed(1) : '—'}, K+ ${state.pt.k ?? '—'} mmol/L, ĐH ${state.pt.glucose ?? '—'} mmol/L, HbA1c ${state.pt.hba1c ?? '—'}%${flagsText ? '; lưu ý: ' + flagsText : ''}.`;

    const aText = alerts.length
      ? alerts.slice(0, 4).map((a, i) => `${i + 1}) ${a.title}: ${a.detail}`).join('\n')
      : 'Cần đối chiếu liều hiệu chỉnh theo chức năng thận/gan, tương tác thuốc và phác đồ kháng sinh theo kháng sinh đồ cơ sở.';

    const rText = alerts.length
      ? alerts.slice(0, 4).map((a, i) => `${i + 1}) ${a.action}`).join('\n')
      : 'Duy trì phác đồ hiệu chỉnh theo bảng liều đính kèm và đánh giá xuống thang sau 48–72 giờ khi có kết quả vi sinh.';

    state.sbar = Object.assign({}, state.sbar, {
      consultDate: nowViDateTime(),
      drugsText: drugNames.join(' + '),
      pCode: (topAlert && topAlert.pcne && topAlert.pcne.p) || state.sbar.pCode || 'P2.1',
      cCode: (topAlert && topAlert.pcne && topAlert.pcne.c) || state.sbar.cCode || 'C1.3',
      iCode: (topAlert && topAlert.pcne && topAlert.pcne.i) || state.sbar.iCode || 'I1.3',
      urgency: alerts.some(a => a.severity === 'critical') ? 'Khẩn (Cần trao đổi ngay)' : 'Ưu tiên (trong 4 giờ)',
      situation: sLines,
      background: bText,
      assessment: aText,
      recommendation: rText
    });
    Store.saveSbar(state.sbar);
    syncSbarFormFromState();
    renderSbarPreview(m);
  }

  function sendAlertToSbar(idx) {
    const a = (AppUI._lastAlerts || [])[idx];
    if (!a) return;
    const m = ClinicalEngine.calcPatientMetrics(state.pt);
    const renalStr = buildRenalLabel(m);
    state.sbar = Object.assign({}, state.sbar, {
      consultDate: nowViDateTime(),
      drugsText: a.drugsInvolved.join(' + '),
      pCode: (a.pcne && a.pcne.p) || 'P2.1',
      cCode: (a.pcne && a.pcne.c) || 'C1.3',
      iCode: (a.pcne && a.pcne.i) || 'I1.3',
      urgency: a.severity === 'critical' ? 'Khẩn (Cần trao đổi ngay)' : 'Ưu tiên (trong 4 giờ)',
      situation: `Phát hiện cảnh báo [${a.category}] — ${a.title} liên quan tới: ${a.drugsInvolved.join(' + ')}.`,
      background: `BN ${state.pt.age} tuổi (${state.pt.sex === 'M' ? 'Nam' : 'Nữ'}), ${state.pt.wt} kg, ${renalStr}, K+ ${state.pt.k ?? '—'} mmol/L, ĐH ${state.pt.glucose ?? '—'} mmol/L, HbA1c ${state.pt.hba1c ?? '—'}%.`,
      assessment: `${a.detail}${a.source ? ` (Nguồn: ${a.source})` : ''}`,
      recommendation: a.action
    });
    Store.saveSbar(state.sbar);
    syncSbarFormFromState();
    switchTab('tab-sbar');
    toast('Đã nạp cảnh báo sang Phiếu Hội chẩn SBAR A4.');
  }

  function parseSbarText(text) {
    const out = { s: '', b: '', a: '', r: '' };
    if (!text) return out;
    const clean = text.replace(/^\[SBAR\]\s*/i, '');
    const mS = clean.match(/S:\s*([\s\S]*?)(?=\s*(?:\|\s*)?B:|$)/i);
    const mB = clean.match(/B:\s*([\s\S]*?)(?=\s*(?:\|\s*)?A:|$)/i);
    const mA = clean.match(/A:\s*([\s\S]*?)(?=\s*(?:\|\s*)?R:|$)/i);
    const mR = clean.match(/R:\s*([\s\S]*)$/i);
    if (mS) out.s = mS[1].trim();
    if (mB) out.b = mB[1].trim();
    if (mA) out.a = mA[1].trim();
    if (mR) out.r = mR[1].trim();
    if (!out.s && !out.b && !out.a && !out.r) out.s = clean.trim();
    return out;
  }

  function openLogInSbar(id, autoPrint) {
    const l = state.logs.find(x => x.id === id);
    if (!l) return;
    const parsed = parseSbarText(l.note || '');
    state.sbar = Object.assign({}, state.sbar, {
      consultDate: l.createdAt ? new Date(l.createdAt).toLocaleString('vi-VN') : nowViDateTime(),
      ward: l.ward || state.sbar.ward,
      caseCode: l.caseCode || state.sbar.caseCode,
      drugsText: l.drugs || '',
      pCode: l.pCode || state.sbar.pCode,
      cCode: l.cCode || state.sbar.cCode,
      iCode: l.iCode || state.sbar.iCode,
      aCode: l.aCode || state.sbar.aCode,
      situation: parsed.s,
      background: parsed.b,
      assessment: parsed.a,
      recommendation: parsed.r
    });
    Store.saveSbar(state.sbar);
    syncSbarFormFromState();
    switchTab('tab-sbar');
    if (autoPrint) {
      setTimeout(printSbarA4, 150);
    } else {
      toast('Đã mở ca Nhật ký PCNE trên Phiếu Hội chẩn SBAR A4.');
    }
  }

  function findPcneLabel(list, code) {
    if (!list || !code) return code || '—';
    const f = list.find(x => x.code === code);
    return f ? f.label : code;
  }

  function buildSbarA4Html(metrics) {
    const m = metrics || ClinicalEngine.calcPatientMetrics(state.pt);
    const cfg = KB.config || {};
    const s = state.sbar || {};
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};
    const alerts = ClinicalEngine.auditPrescription(state.rx, state.pt, m, KB);
    const pcne = KB.pcne || {};

    const gov = cfg.governing_body || 'BỘ Y TẾ';
    const hosp = cfg.hospital_name || 'BỆNH VIỆN PHONG - DA LIỄU TRUNG ƯƠNG QUY HÒA';
    const dept = cfg.department_name || 'PHÒNG QUẢN LÝ CHẤT LƯỢNG';
    const unitSub = cfg.unit_subtitle || 'ĐƠN VỊ DƯỢC LÂM SÀNG — QUẢN LÝ SỬ DỤNG KHÁNG SINH';
    const formCode = cfg.form_code || 'MS: 01/QLCL-DLS';
    const cleanDomain = (cfg.custom_domain || 'https://phantichkhangsinhbvqh.netlify.app').replace(/^https?:\/\//, '');

    const renalShort = m.renalMode === 'crrt'
      ? `CRRT (${state.pt.crrtEffluent || 25} mL/kg/h)`
      : (m.renalMode === 'hd' ? 'Lọc máu chu kỳ (IHD)' : (m.crcl != null ? `${m.crcl.toFixed(1)} mL/phút${m.isARC ? ' (ARC)' : ''}` : '—'));

    const crDisplay = state.pt.cr ? `${state.pt.cr} ${state.pt.crUnit === 'mg' ? 'mg/dL' : 'µmol/L'}` : '—';
    const childDisplay = state.pt.child === 'none' ? 'Bình thường' : `Child-Pugh ${state.pt.child}`;
    const allergyDisplay = state.pt.allergy === 'severe' ? 'Nặng (Phản vệ/SJS)' : (state.pt.allergy === 'mild' ? 'Nhẹ (Phát ban)' : 'Không');
    const flagsSummary = [
      state.pt.acuteSick ? 'Bệnh cấp/Sick-Day' : '',
      m.isARC ? 'ARC' : '',
      state.pt.preg ? 'Thai kỳ' : ''
    ].filter(Boolean).join(', ') || 'Không';

    let rxSectionHtml = '';
    if (s.includeRxTable !== false) {
      if (state.rx.length) {
        const rows = state.rx.map((k, idx) => {
          const d = drugsMap[k];
          if (!d) return '';
          const ev = ClinicalEngine.evalDrugDose(k, d, state.pt, m);
          return `
            <tr>
              <td style="text-align:center;width:6%;">${idx + 1}</td>
              <td style="width:24%;"><strong>${esc(d.inn)}</strong></td>
              <td style="width:16%;text-align:center;">${esc(ev.adjusted ? ('Chỉnh ' + (ev.modeBadge || 'liều')) : 'Liều chuẩn')}</td>
              <td>${esc(ev.doseText)}${ev.notes.length ? `<br><em>Lưu ý: ${esc(ev.notes.join(' | '))}</em>` : ''}</td>
            </tr>
          `;
        }).join('');
        rxSectionHtml = `
          <div class="a4-sec-title">II. Danh mục thuốc đang rà soát & Hiệu chỉnh liều tham khảo</div>
          <table class="a4-rx-table">
            <thead><tr><th>STT</th><th>Hoạt chất (INN)</th><th>Chế độ</th><th>Liều khuyến nghị & Lưu ý PK/PD</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `;
      } else {
        rxSectionHtml = `
          <div class="a4-sec-title">II. Thuốc liên quan hội chẩn</div>
          <div class="a4-pcne-row"><strong>Thuốc trọng tâm:</strong> ${esc(s.drugsText || '..................................................................................')}</div>
        `;
      }
    }

    let alertsHtml = '';
    if (s.includeAlertsBox !== false && alerts.length) {
      alertsHtml = `
        <div class="a4-alerts-box">
          <strong>Cảnh báo rà soát tự động (${alerts.length} vấn đề):</strong>
          <ul>
            ${alerts.slice(0, 6).map(a => `<li><strong>[${esc(a.category)}] ${esc(a.title)}:</strong> ${esc(a.action)}</li>`).join('')}
          </ul>
        </div>
      `;
    }

    const pLbl = findPcneLabel(pcne.problems, s.pCode);
    const cLbl = findPcneLabel(pcne.causes, s.cCode);
    const iLbl = findPcneLabel(pcne.interventions, s.iCode);

    return `
      <div class="a4-sheet">
        <div class="a4-header">
          <div class="a4-org">
            <div class="a4-org-gov">${esc(gov)}</div>
            <div class="a4-org-hosp">${esc(hosp)}</div>
            <div class="a4-org-dept">${esc(dept)}</div>
            <div class="a4-org-unit">${esc(unitSub)}</div>
          </div>
          <div class="a4-motto">
            <div class="a4-motto-top">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="a4-motto-sub">Độc lập - Tự do - Hạnh phúc</div>
            <div class="a4-meta-code">Mẫu: <strong>${esc(formCode)}</strong> · Số phiếu: ${esc(s.formNo || '....../2026/DLS')}</div>
            <div class="a4-meta-code">Thời gian lập: ${esc(s.consultDate || nowViDateTime())}</div>
          </div>
        </div>

        <div class="a4-title-block">
          <h2 class="a4-title">PHIẾU HỘI CHẨN / TƯ VẤN DƯỢC LÂM SÀNG (CHUẨN SBAR)</h2>
          <div class="a4-subtitle">Mức độ ưu tiên: <strong>${esc(s.urgency || 'Thường quy (trong 24 giờ)')}</strong> · Mã ca / HSBA (ẩn danh): <strong>${esc(s.caseCode || '........................')}</strong></div>
        </div>

        <div class="a4-sec-title">I. Thông tin lâm sàng & Thông số sinh lý bệnh nhân</div>
        <table class="a4-info-grid">
          <tr>
            <td class="lbl">Khoa lâm sàng</td><td>${esc(s.ward || '........................')}</td>
            <td class="lbl">Buồng / Giường</td><td>${esc(s.bed || '........................')}</td>
          </tr>
          <tr>
            <td class="lbl">Chẩn đoán chính</td><td colspan="3">${esc(s.diagnosis || '..........................................................................................................')}</td>
          </tr>
          <tr>
            <td class="lbl">Tuổi / Giới / CN</td><td>${esc(state.pt.age)} tuổi · ${state.pt.sex === 'M' ? 'Nam' : 'Nữ'} · ${esc(state.pt.wt)} kg (${esc(state.pt.ht)} cm; BMI ${m.bmi ? m.bmi.toFixed(1) : '—'})</td>
            <td class="lbl">Creatinin / CrCl</td><td>${esc(crDisplay)} · <strong>${esc(renalShort)}</strong></td>
          </tr>
          <tr>
            <td class="lbl">eGFR / Gan</td><td>eGFR ${m.egfr ? m.egfr.toFixed(1) : '—'} · Gan: ${esc(childDisplay)}</td>
            <td class="lbl">K+ / ĐH / HbA1c</td><td>K+ ${state.pt.k ?? '—'} · ĐH ${state.pt.glucose ?? '—'} mmol/L · HbA1c ${state.pt.hba1c ?? '—'}%</td>
          </tr>
          <tr>
            <td class="lbl">Dị ứng Beta-lactam</td><td>${esc(allergyDisplay)}</td>
            <td class="lbl">Cờ lâm sàng</td><td>${esc(flagsSummary)}</td>
          </tr>
        </table>

        ${rxSectionHtml}
        ${alertsHtml}

        <div class="a4-sec-title">III. Nội dung Hội chẩn Dược lâm sàng theo cấu trúc S-B-A-R</div>
        <table class="a4-sbar-table">
          <tr>
            <td class="a4-sbar-key">S — Situation<br><em>(Tình huống)</em></td>
            <td class="a4-sbar-val">${esc(s.situation || ' ')}</td>
          </tr>
          <tr>
            <td class="a4-sbar-key">B — Background<br><em>(Bối cảnh lâm sàng)</em></td>
            <td class="a4-sbar-val">${esc(s.background || ' ')}</td>
          </tr>
          <tr>
            <td class="a4-sbar-key">A — Assessment<br><em>(Đánh giá DLS & PK/PD)</em></td>
            <td class="a4-sbar-val">${esc(s.assessment || ' ')}</td>
          </tr>
          <tr>
            <td class="a4-sbar-key">R — Recommendation<br><em>(Đề xuất can thiệp)</em></td>
            <td class="a4-sbar-val">${esc(s.recommendation || ' ')}</td>
          </tr>
          <tr>
            <td class="a4-sbar-key">Kế hoạch theo dõi<br><em>(TDM / Xét nghiệm)</em></td>
            <td class="a4-sbar-val">${esc(s.monitoring || ' ')}</td>
          </tr>
        </table>

        <div class="a4-sec-title">IV. Phân loại PCNE v9.1 & Phản hồi của Bác sĩ điều trị</div>
        <div class="a4-pcne-row">
          <div><strong>Vấn đề (P):</strong> ${esc(pLbl)} &nbsp;|&nbsp; <strong>Nguyên nhân (C):</strong> ${esc(cLbl)} &nbsp;|&nbsp; <strong>Can thiệp (I):</strong> ${esc(iLbl)}</div>
          <div class="a4-decision-line">
            <span><strong>Quyết định của BS điều trị:</strong></span>
            <span><span class="a4-checkbox"></span>Đồng thuận, thực hiện đầy đủ (A1.1)</span>
            <span><span class="a4-checkbox"></span>Thực hiện một phần (A1.2)</span>
            <span><span class="a4-checkbox"></span>Không đồng thuận (A2.x)</span>
          </div>
          <div style="margin-top:4px;">Ý kiến / Lý do lâm sàng của Bác sĩ: .......................................................................................................................................</div>
        </div>

        <div class="a4-sign-grid">
          <div class="a4-sign-col">
            <div class="a4-sign-role">Dược sĩ lâm sàng hội chẩn</div>
            <div class="a4-sign-hint">(Ký, ghi rõ họ tên và thời gian)</div>
            <div class="a4-sign-space"></div>
            <div class="a4-sign-name">${esc(s.pharmacist || cfg.default_pharmacist || 'DS. Lương Văn Hội')}</div>
          </div>
          <div class="a4-sign-col">
            <div class="a4-sign-role">Bác sĩ điều trị / Trưởng khoa lâm sàng</div>
            <div class="a4-sign-hint">(Ký, ghi rõ họ tên và thời gian)</div>
            <div class="a4-sign-space"></div>
            <div class="a4-sign-name">${esc(s.doctor || '..................................................')}</div>
          </div>
        </div>

        <div class="a4-footer-note">
          <span>Hệ thống Dược Lâm Sàng CDSS v${esc(state.currentVersion)} · Thiết kế: ${esc(cfg.designer_name || 'DS. Lương Văn Hội')} (${esc(dept)})</span>
          <span>Nguồn trực tuyến: ${esc(cleanDomain)}</span>
        </div>
      </div>
    `;
  }

  function renderSbarPreview(metrics) {
    const html = buildSbarA4Html(metrics);
    const host = $('sbar-a4-preview-host');
    if (host) host.innerHTML = html;
    const printRoot = $('print-a4-root');
    if (printRoot) printRoot.innerHTML = html;
  }

  function printSbarA4() {
    readSbarFromForm();
    renderSbarPreview();
    window.print();
  }


  // ==================== V3.1 BVQH AST + CLSI M100 ED.36 (2026) ENGINE ====================
  function bindAstModule() {
    document.querySelectorAll('.prep-sub-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.prepSubTab = btn.dataset.sub;
        document.querySelectorAll('.prep-sub-btn').forEach(b => b.classList.toggle('active', b === btn));
        $('sub-ast').classList.toggle('hidden', state.prepSubTab !== 'ast');
        $('sub-clsi2026').classList.toggle('hidden', state.prepSubTab !== 'clsi2026');
        $('sub-iv').classList.toggle('hidden', state.prepSubTab !== 'iv');
      });
    });

    const mSel = $('ast-method');
    const oSel = $('ast-organism');
    const sSel = $('ast-specimen');
    if (mSel) {
      mSel.addEventListener('change', () => {
        state.astMethod = mSel.value;
        state.astValues = {};
        populateAstOrganisms();
        renderAstPanel();
      });
    }
    if (oSel) {
      oSel.addEventListener('change', () => {
        state.astOrganism = oSel.value;
        state.astValues = {};
        renderAstPanel();
      });
    }
    if (sSel) {
      sSel.addEventListener('change', () => {
        state.astSpecimen = sSel.value;
        renderAstPanel();
      });
    }
    if ($('ast-dtest')) {
      $('ast-dtest').addEventListener('change', () => {
        state.astDtest = $('ast-dtest').checked;
        renderAstPanel();
      });
    }
    if ($('ast-esbl')) {
      $('ast-esbl').addEventListener('change', () => {
        state.astEsbl = $('ast-esbl').checked;
        renderAstPanel();
      });
    }
    if ($('btn-ast-clear')) {
      $('btn-ast-clear').addEventListener('click', () => {
        state.astValues = {};
        renderAstPanel();
        toast('Đã xóa các giá trị Kháng sinh đồ đang nhập.');
      });
    }
    if ($('btn-ast-demo')) {
      $('btn-ast-demo').addEventListener('click', () => {
        state.astMethod = 'nmic_504';
        $('ast-method').value = 'nmic_504';
        populateAstOrganisms();
        state.astOrganism = 'paeruginosa';
        $('ast-organism').value = 'paeruginosa';
        state.astSpecimen = 'resp';
        $('ast-specimen').value = 'resp';
        state.astValues = {
          'TZP': '64', 'CAZ': '32', 'FEP': '8', 'IPM': '8', 'MEM': '8',
          'AN': '8', 'GM': '2', 'CIP': '1', 'CL': '1'
        };
        renderAstPanel();
        toast('Đã nạp ca mẫu P. aeruginosa (BD Phoenix NMIC/ID-504 · Đờm) theo CLSI M100 Ed.36 (2026).');
      });
    }
    if ($('btn-ast-to-rx')) {
      $('btn-ast-to-rx').addEventListener('click', pushSensitiveAstToRx);
    }
    if ($('btn-ast-to-sbar')) {
      $('btn-ast-to-sbar').addEventListener('click', pushAstToSbar);
    }

    populateAstOrganisms();
  }

  function populateAstOrganisms() {
    const ast = KB.ast || {};
    const oSel = $('ast-organism');
    if (!oSel) return;
    let opts = [];
    if (state.astMethod === 'manual') {
      const mp = ast.manual_panels || {};
      opts = Object.values(mp).map(p => ({ id: p.id, name: p.name }));
    } else {
      const panel = (ast.phoenix_panels || {})[state.astMethod];
      opts = (panel && panel.organisms) ? panel.organisms : [];
    }
    oSel.innerHTML = opts.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');
    if (!opts.some(o => o.id === state.astOrganism) && opts.length) {
      state.astOrganism = opts[0].id;
    }
    oSel.value = state.astOrganism;
  }

  function parseNumericAst(raw) {
    if (raw == null) return null;
    const s = String(raw).trim().replace(',', '.');
    if (!s) return null;
    const cleaned = s.replace(/^[<>=\s≤≥]+/, '');
    const v = parseFloat(cleaned);
    return isNaN(v) ? null : v;
  }

  function evaluateAstRow(drug, rawVal) {
    const val = parseNumericAst(rawVal);
    const isUrine = state.astSpecimen === 'urine';
    const isCsf = state.astSpecimen === 'csf';

    // Manual panel rule vs BD Phoenix panel rule
    if (state.astMethod === 'manual') {
      if (drug.dTestAffected && state.astDtest) {
        return { cat: 'R', badge: 'ast-R', label: 'R (D-test +)', note: 'Đề kháng cảm ứng MLSb (D-test dương tính) → Báo cáo KHÁNG Clindamycin!' };
      }
      if (drug.urineOnly && !isUrine) {
        return { cat: 'NR', badge: 'ast-NR', label: 'Không báo cáo', note: 'CLSI 2026 / Quy trình BVQH: Chỉ báo cáo cho mẫu bệnh phẩm Nước tiểu.' };
      }
      if (val === null) return { cat: '', badge: '', label: '—', note: drug.note || '' };

      if (drug.isMic) {
        const sMax = (isCsf && drug.csfSMax != null) ? drug.csfSMax : drug.sMax;
        const iMax = (isCsf && drug.csfIMax != null) ? drug.csfIMax : drug.iMax;
        if (val <= sMax) return { cat: 'S', badge: 'ast-S', label: 'S (Nhạy)', note: isCsf ? 'Áp dụng ngưỡng Trong màng não.' : (drug.note || '') };
        if (iMax != null && val <= iMax) return { cat: 'I', badge: 'ast-I', label: 'I (Trung gian)', note: isCsf ? 'Áp dụng ngưỡng Trong màng não.' : (drug.note || '') };
        return { cat: 'R', badge: 'ast-R', label: 'R (Kháng)', note: isCsf ? 'Áp dụng ngưỡng Trong màng não.' : (drug.note || '') };
      }

      if (drug.sOnly) {
        if (val >= drug.sMin) return { cat: 'S', badge: 'ast-S', label: 'S (Nhạy)', note: drug.note || '' };
        return { cat: 'R', badge: 'ast-R', label: 'Không nhạy (<S)', note: 'Dưới ngưỡng Nhạy — cần kiểm tra lại định danh và gửi xét nghiệm MIC khẳng định!' };
      }

      if (val >= drug.sMin) return { cat: 'S', badge: 'ast-S', label: 'S (Nhạy)', note: drug.note || '' };
      if (val <= drug.rMax) return { cat: 'R', badge: 'ast-R', label: 'R (Kháng)', note: drug.mrsaMarker ? 'Xác định MRSA/MRCoNS — kháng toàn bộ Beta-lactam (trừ Ceftaroline)!' : (drug.note || '') };
      const iLbl = drug.iLabel === 'SDD' ? 'SDD' : 'I';
      return { cat: iLbl, badge: iLbl === 'SDD' ? 'ast-SDD' : 'ast-I', label: iLbl === 'SDD' ? 'SDD (Liều cao)' : 'I (Trung gian)', note: drug.note || '' };
    }

    // BD Phoenix MIC rules
    const bp = (drug.bp || {})[state.astOrganism] || {};
    if (bp.noReport) return { cat: 'NR', badge: 'ast-NR', label: 'Ẩn báo cáo', note: bp.note || '' };
    if (bp.removed2026) return { cat: 'NR', badge: 'ast-NR', label: 'Bỏ điểm gãy (2026)', note: bp.note || '' };
    if (bp.intrinsicR) return { cat: 'R', badge: 'ast-R', label: 'R (Tự nhiên)', note: bp.note || 'Kháng tự nhiên.' };
    if (bp.noBp) return { cat: 'NR', badge: 'ast-NR', label: 'Chưa có điểm gãy', note: bp.note || '' };
    if (bp.dTestAffected && state.astDtest) {
      return { cat: 'R', badge: 'ast-R', label: 'R (iMLSb +)', note: 'Phát hiện iMLSb (+) → Khóa Clindamycin sang KHÁNG (R)!' };
    }
    if (bp.urineOnly && !isUrine) {
      return { cat: 'NR', badge: 'ast-NR', label: 'Chỉ báo nước tiểu', note: bp.note || 'CLSI 2026: Chỉ báo cáo khi bệnh phẩm là Nước tiểu.' };
    }
    if (val === null) return { cat: '', badge: '', label: '—', note: bp.note || '' };

    if (bp.noS) {
      if (val <= bp.iMax) return { cat: 'I', badge: 'ast-I', label: 'I (Không có S)', note: bp.note || '' };
      return { cat: 'R', badge: 'ast-R', label: 'R (Kháng)', note: bp.note || '' };
    }
    const effSMax = (isUrine && bp.urineSMax != null) ? bp.urineSMax : bp.sMax;
    if (effSMax != null && val <= effSMax) return { cat: 'S', badge: 'ast-S', label: 'S (Nhạy)', note: bp.note || '' };
    if (bp.sddMax != null && val <= bp.sddMax) return { cat: 'SDD', badge: 'ast-SDD', label: 'SDD (Liều cao)', note: bp.note || '' };
    if (bp.iMax != null && val <= bp.iMax) return { cat: 'I', badge: 'ast-I', label: 'I (Trung gian)', note: bp.note || '' };
    return { cat: 'R', badge: 'ast-R', label: 'R (Kháng)', note: bp.mrsaMarker ? 'Xác định MRSA/MRCoNS — kháng toàn bộ Beta-lactam (trừ Ceftaroline)!' : (bp.note || '') };
  }

  function formatBpRange(drug) {
    const isCsf = state.astSpecimen === 'csf';
    if (state.astMethod === 'manual') {
      if (drug.isMic) {
        const s = isCsf && drug.csfSMax != null ? drug.csfSMax : drug.sMax;
        const r = isCsf && drug.csfRMin != null ? drug.csfRMin : drug.rMin;
        return `MIC: S ≤${s} | R ≥${r}`;
      }
      if (drug.sOnly) return `Đĩa: S ≥${drug.sMin} mm`;
      return `S ≥${drug.sMin} | R ≤${drug.rMax} mm`;
    }
    const bp = (drug.bp || {})[state.astOrganism] || {};
    if (bp.removed2026) return 'CLSI 2026: Đã bỏ';
    if (bp.intrinsicR) return 'Kháng tự nhiên';
    if (bp.noReport || bp.noBp) return 'Không áp dụng';
    if (bp.noS) return `I ≤${bp.iMax} | R ≥${bp.rMin} µg/mL`;
    const parts = [];
    if (bp.sMax != null) parts.push(`S ≤${bp.sMax}`);
    if (bp.sddMax != null) parts.push(`SDD ≤${bp.sddMax}`);
    else if (bp.iMax != null) parts.push(`I ≤${bp.iMax}`);
    if (bp.rMin != null) parts.push(`R ≥${bp.rMin}`);
    return parts.join(' | ') + ' µg/mL';
  }

  function computeAstSnapshot() {
    const ast = KB.ast || {};
    let panelName = '', mediaNote = '', drugs = [];
    if (state.astMethod === 'manual') {
      const p = (ast.manual_panels || {})[state.astOrganism];
      if (p) { panelName = p.name; mediaNote = `<strong>Môi trường &amp; Ủ:</strong> ${p.media}<br><strong>Quy tắc BVQH &amp; CLSI:</strong> ${p.special_tests}`; drugs = p.drugs || []; }
    } else {
      const p = (ast.phoenix_panels || {})[state.astMethod];
      if (p) {
        const orgObj = (p.organisms || []).find(o => o.id === state.astOrganism);
        panelName = `${p.name} — ${orgObj ? orgObj.name : ''}`;
        mediaNote = `<strong>Hệ thống:</strong> ${ast.meta ? ast.meta.auto_system : 'BD Phoenix'} · Nhập giá trị MIC (µg/mL) đọc từ báo cáo máy để đối chiếu điểm gãy CLSI M100 Ed.36 (2026).`;
        drugs = p.drugs || [];
      }
    }

    const rows = drugs.map(d => {
      const raw = state.astValues[d.code] ?? '';
      const ev = evaluateAstRow(d, raw);
      return { drug: d, raw, ev };
    });

    const evaluated = rows.filter(r => ['S', 'I', 'SDD', 'R'].includes(r.ev.cat) && (r.raw !== '' || r.ev.label.includes('D-test') || r.ev.label.includes('iMLSb')));
    const sList = evaluated.filter(r => r.ev.cat === 'S');
    const iList = evaluated.filter(r => r.ev.cat === 'I' || r.ev.cat === 'SDD');
    const rList = evaluated.filter(r => r.ev.cat === 'R');

    const alerts = [];
    // Special stewardship alerts
    if (state.astOrganism === 'paeruginosa') {
      // Magiorakos MDR / XDR classifier for P. aeruginosa
      const testedCats = new Set();
      const nonSuscCats = new Set();
      evaluated.forEach(r => {
        const cat = r.drug.magCat;
        if (!cat) return;
        testedCats.add(cat);
        if (r.ev.cat === 'I' || r.ev.cat === 'R' || r.ev.cat === 'SDD') nonSuscCats.add(cat);
      });
      let mdrClass = 'Chưa đủ nhóm KS đánh giá MDR/XDR';
      if (testedCats.size >= 3) {
        if (testedCats.size >= 5 && (testedCats.size - nonSuscCats.size) <= 2) {
          mdrClass = `XDR (Kháng mở rộng — không nhạy ${nonSuscCats.size}/${testedCats.size} nhóm)`;
          alerts.push({ level: 'danger', text: `⚠️ Phân loại Magiorakos (CLSI 2026): Chủng P. aeruginosa đạt tiêu chuẩn ${mdrClass}. Cần hội chẩn Dược lâm sàng & cân nhắc Ceftazidime-Avibactam / phối hợp tối ưu PK/PD.` });
        } else if (nonSuscCats.size >= 3) {
          mdrClass = `MDR (Đa kháng — không nhạy ${nonSuscCats.size}/${testedCats.size} nhóm)`;
          alerts.push({ level: 'warn', text: `⚠️ Phân loại Magiorakos (CLSI 2026): Chủng đạt tiêu chuẩn ${mdrClass}.` });
        } else {
          mdrClass = `Non-MDR (không nhạy ${nonSuscCats.size}/${testedCats.size} nhóm)`;
        }
      }
      if (state.astSpecimen !== 'urine' && (state.astValues['AN'] || state.astValues['Ak 30'])) {
        alerts.push({ level: 'warn', text: '📌 CLSI M100 Ed.36 (2026): Đã nhập Amikacin trên bệnh phẩm KHÔNG PHẢI NƯỚC TIỂU → Không báo cáo / không khuyến cáo dùng Amikacin cho ổ nhiễm này.' });
      }
      if (state.astValues['GM']) {
        alerts.push({ level: 'warn', text: '📌 CLSI M100 Ed.36 (2026): Đã XÓA hoàn toàn điểm gãy Gentamicin đối với P. aeruginosa.' });
      }
      if (state.astValues['CL']) {
        alerts.push({ level: 'danger', text: '📌 Colistin (CLSI 2026): Không còn phân loại Nhạy (S) — MIC ≤2 là Trung gian (I). Kết quả Colistin trên máy tự động KHÔNG đáng tin cậy; cần xác nhận bằng vi pha loãng canh thang chuẩn.' });
      }
      return { panelName, mediaNote, rows, sList, iList, rList, alerts, mdrClass };
    }

    const mrsaHit = evaluated.find(r => (r.drug.mrsaMarker || ((r.drug.bp || {})[state.astOrganism] || {}).mrsaMarker) && r.ev.cat === 'R');
    if (mrsaHit) {
      alerts.push({ level: 'danger', text: '⚠️ Phát hiện MRSA / MRCoNS (Cefoxitin/Oxacillin kháng): Kháng toàn bộ nhóm Beta-lactam (Penicillin, Cephalosporin thế hệ 1–4, Carbapenem). Ưu tiên Vancomycin / Teicoplanin / Linezolid / Daptomycin (không dùng Daptomycin cho viêm phổi).' });
    }
    if (state.astDtest) {
      alerts.push({ level: 'danger', text: '⚠️ D-test / iMLSb DƯƠNG TÍNH: Khóa Clindamycin sang KHÁNG (R) do nguy cơ thất bại điều trị bởi đề kháng cảm ứng.' });
    }
    if (state.astEsbl) {
      alerts.push({ level: 'warn', text: '📌 ESBL DƯƠNG TÍNH: Ghi nhận phục vụ Kiểm soát nhiễm khuẩn & dịch tễ; cân nhắc Carbapenem (Meropenem/Ertapenem) cho nhiễm khuẩn nặng.' });
    }
    return { panelName, mediaNote, rows, sList, iList, rList, alerts, mdrClass: '' };
  }

  function renderAstPanel() {
    const host = $('ast-table-body');
    if (!host || !KB.ast) return;
    const snap = computeAstSnapshot();

    if ($('ast-panel-meta')) $('ast-panel-meta').innerHTML = snap.mediaNote;
    if ($('ast-summary-bar')) {
      $('ast-summary-bar').innerHTML = `
        <div class="ast-kpi-strip">
          <div class="kpi-pill">Nhạy (S): <strong style="color:#166534;">${snap.sList.length}</strong></div>
          <div class="kpi-pill">Trung gian / SDD: <strong style="color:#92400e;">${snap.iList.length}</strong></div>
          <div class="kpi-pill">Kháng (R): <strong style="color:#991b1b;">${snap.rList.length}</strong></div>
          ${snap.mdrClass ? `<div class="kpi-pill">Phân loại: <strong>${esc(snap.mdrClass)}</strong></div>` : ''}
        </div>
        ${snap.alerts.map(a => `<div class="ast-alert-line ${a.level === 'warn' ? 'ast-alert-warn' : ''}">${esc(a.text)}</div>`).join('')}
      `;
    }

    host.innerHTML = snap.rows.map(({ drug, raw, ev }) => {
      const unitHint = (state.astMethod === 'manual' && !drug.isMic) ? 'mm' : 'µg/mL';
      const rangeInfo = drug.range ? ` <span class="muted">(${esc(drug.range)})</span>` : '';
      return `
        <tr>
          <td><strong>${esc(drug.code)}</strong></td>
          <td><strong>${esc(drug.name)}</strong>${rangeInfo}</td>
          <td>${esc(formatBpRange(drug))}</td>
          <td>
            <input type="text" class="ast-input" data-code="${esc(drug.code)}" value="${esc(raw)}" placeholder="${unitHint}"
              oninput="AppUI.setAstValue('${esc(drug.code)}', this.value)" />
          </td>
          <td>${ev.badge ? `<span class="ast-badge ${ev.badge}">${esc(ev.label)}</span>` : '<span class="muted">—</span>'}</td>
          <td class="muted">${esc(ev.note)}</td>
        </tr>
      `;
    }).join('');
  }

  function setAstValue(code, val) {
    state.astValues[code] = val;
    // Update only summary and row badge without losing input focus
    const snap = computeAstSnapshot();
    if ($('ast-summary-bar')) {
      $('ast-summary-bar').innerHTML = `
        <div class="ast-kpi-strip">
          <div class="kpi-pill">Nhạy (S): <strong style="color:#166534;">${snap.sList.length}</strong></div>
          <div class="kpi-pill">Trung gian / SDD: <strong style="color:#92400e;">${snap.iList.length}</strong></div>
          <div class="kpi-pill">Kháng (R): <strong style="color:#991b1b;">${snap.rList.length}</strong></div>
          ${snap.mdrClass ? `<div class="kpi-pill">Phân loại: <strong>${esc(snap.mdrClass)}</strong></div>` : ''}
        </div>
        ${snap.alerts.map(a => `<div class="ast-alert-line ${a.level === 'warn' ? 'ast-alert-warn' : ''}">${esc(a.text)}</div>`).join('')}
      `;
    }
    const rowObj = snap.rows.find(r => r.drug.code === code);
    const inp = document.querySelector(`.ast-input[data-code="${CSS.escape(code)}"]`);
    if (rowObj && inp) {
      const tr = inp.closest('tr');
      if (tr && tr.children[4] && tr.children[5]) {
        tr.children[4].innerHTML = rowObj.ev.badge ? `<span class="ast-badge ${rowObj.ev.badge}">${esc(rowObj.ev.label)}</span>` : '<span class="muted">—</span>';
        tr.children[5].textContent = rowObj.ev.note || '';
      }
    }
  }

  function pushSensitiveAstToRx() {
    const snap = computeAstSnapshot();
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};
    let added = 0;
    snap.sList.forEach(r => {
      const k = r.drug.rxKey;
      if (k && drugsMap[k] && !state.rx.includes(k)) {
        state.rx.push(k);
        added++;
      }
    });
    if (!added) {
      toast('Chưa có kháng sinh Nhạy (S) mới nào khớp danh mục Tab 3 để nạp.');
      return;
    }
    Store.saveRx(state.rx);
    renderAll();
    switchTab('tab-audit');
    toast(`Đã nạp ${added} kháng sinh Nhạy (S) từ KSĐ sang Tab 3 để chỉnh liều & kiểm tra tương tác.`);
  }

  function pushAstToSbar() {
    const snap = computeAstSnapshot();
    const specLabels = { wound: 'Vết thương/Mủ/Da mô mềm', resp: 'Đờm/Hô hấp', blood: 'Máu', urine: 'Nước tiểu', csf: 'Dịch não tủy' };
    const fmt = list => list.map(r => `${r.drug.name} (${r.raw || r.ev.label})`).join(', ') || 'Không có';
    const astBlock = `Kết quả KSĐ [${snap.panelName} | Bệnh phẩm: ${specLabels[state.astSpecimen] || state.astSpecimen}]:\n• Nhạy (S): ${fmt(snap.sList)}\n• Trung gian / SDD: ${fmt(snap.iList)}\n• Kháng (R): ${fmt(snap.rList)}${snap.mdrClass ? `\n• Phân loại kháng thuốc (CLSI M100 Ed.36): ${snap.mdrClass}` : ''}`;
    const alertBlock = snap.alerts.length ? '\nLưu ý vi sinh / CLSI 2026:\n' + snap.alerts.map(a => a.text).join('\n') : '';

    state.sbar = Object.assign({}, state.sbar, {
      consultDate: nowViDateTime(),
      situation: `Hội chẩn lựa chọn / xuống thang kháng sinh dựa trên kết quả Kháng sinh đồ (${snap.panelName}).`,
      background: (state.sbar.background ? state.sbar.background + '\n' : '') + astBlock,
      assessment: (state.sbar.assessment ? state.sbar.assessment + '\n' : '') + (alertBlock.trim() || 'Đã đối chiếu điểm gãy CLSI M100 Phiên bản 36 (2026) và danh mục KSĐ tại BV Phong - Da liễu TW Quy Hòa.'),
      recommendation: snap.sList.length
        ? `Ưu tiên lựa chọn kháng sinh phổ hẹp phù hợp ổ nhiễm trong nhóm còn Nhạy (S): ${snap.sList.map(r => r.drug.name).join(', ')}; hiệu chỉnh liều theo CrCl/CRRT/ARC tại Tab 3.`
        : 'Chủng đa kháng/không còn KS nhạy thường quy — cần hội chẩn đa chuyên khoa & cân nhắc phác đồ phối hợp/kháng sinh dự trữ.'
    });
    Store.saveSbar(state.sbar);
    syncSbarFormFromState();
    switchTab('tab-sbar');
    toast('Đã chuyển kết quả Kháng sinh đồ sang Phiếu Hội chẩn SBAR A4!');
  }

  function renderClsi2026Table() {
    const body = $('clsi2026-ref-body');
    const list = (KB.ast && KB.ast.clsi_2026_paeruginosa_changes) || [];
    if (!body) return;
    body.innerHTML = list.map(item => `
      <tr>
        <td><strong>${esc(item.agent)}</strong></td>
        <td>${esc(item.prior)}</td>
        <td><strong style="color:#0369a1;">${esc(item.clsi2026)}</strong></td>
        <td>${esc(item.impact)}</td>
      </tr>
    `).join('');
  }

  // ==================== DEMO CASES & GLOBAL ACTIONS ====================
  function loadDemoCase(caseNum) {
    if (caseNum === 1) {
      state.pt = {
        age: 70, sex: 'M', wt: 64, ht: 166, cr: 320, crUnit: 'umol', k: 5.3, hba1c: 8.8, glucose: 14.2,
        child: 'none', renalMode: 'crrt', crrtEffluent: 25, arcManual: false, acuteSick: true, preg: false, allergy: 'none'
      };
      state.rx = ['tzp', 'van', 'mtz', 'metf', 'sglt2i', 'enox'];
      toast('Đã nạp Ca mẫu 1: ICU CRRT + ĐTĐ + Sepsis (6 lỗi trọng yếu).');
    } else if (caseNum === 2) {
      state.pt = {
        age: 74, sex: 'F', wt: 56, ht: 155, cr: 138, crUnit: 'umol', k: 4.4, hba1c: 7.2, glucose: 8.6,
        child: 'none', renalMode: 'none', crrtEffluent: 25, arcManual: false, acuteSick: false, preg: false, allergy: 'none'
      };
      state.rx = ['apix', 'asa', 'clop', 'tica', 'ppi_ome', 'statin'];
      toast('Đã nạp Ca mẫu 2: ACS + Rung nhĩ (lỗi Triple Therapy, Trùng P2Y12, Clopidogrel+Omeprazole).');
    } else if (caseNum === 3) {
      state.pt = {
        age: 28, sex: 'M', wt: 75, ht: 175, cr: 55, crUnit: 'umol', k: 4.1, hba1c: 5.5, glucose: 7.8,
        child: 'none', renalMode: 'none', crrtEffluent: 25, arcManual: false, acuteSick: true, preg: false, allergy: 'none'
      };
      state.rx = ['fep', 'van', 'amk', 'enox'];
      toast('Đã nạp Ca mẫu 3: ICU Trẻ có ARC (CrCl > 150) — cảnh báo thiếu liều kháng sinh!');
    }
    Store.savePatient(state.pt);
    Store.saveRx(state.rx);
    syncPatientFormFromState();
    switchTab('tab-audit');
  }

  function bindGlobalActions() {
    $('btn-demo-1').addEventListener('click', () => loadDemoCase(1));
    $('btn-demo-2').addEventListener('click', () => loadDemoCase(2));
    $('btn-demo-3').addEventListener('click', () => loadDemoCase(3));

    $('btn-quick-sbar').addEventListener('click', () => {
      if (!state.sbar.situation && state.rx.length) autofillSbarFromCurrentCase();
      switchTab('tab-sbar');
    });

    $('btn-check-update').addEventListener('click', () => checkForUpdates(true));
    $('btn-reload-now').addEventListener('click', () => location.reload());

    $('btn-backup-json').addEventListener('click', () => {
      downloadFile(Store.exportAllJSON(), `backup-duoc-lam-sang-BVQH-v3-${todayStr()}.json`, 'application/json');
      toast('Đã tải file sao lưu JSON v3.');
    });

    $('btn-restore-json').addEventListener('click', () => $('file-restore').click());
    $('file-restore').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Store.importAllJSON(reader.result);
          state.pt = Store.loadPatient();
          state.rx = Store.loadRx();
          state.logs = Store.loadLogs();
          state.abg = Store.loadAntibiogram(KB.antibiogram);
          state.sbar = Store.loadSbar(KB.config);
          KB.antibiogram = state.abg;
          syncPatientFormFromState();
          syncAntibiogramFromState();
          syncSbarFormFromState();
          renderAll();
          toast('Đã khôi phục dữ liệu từ file JSON.');
        } catch (err) {
          toast('File JSON không hợp lệ.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  // ==================== CORE RENDERERS ====================
  function renderAll() {
    const metrics = ClinicalEngine.calcPatientMetrics(state.pt);
    renderPatientMetrics(metrics);
    renderProtocols(metrics);
    renderRxCatalog();
    renderAudit(metrics);
    renderLogs();
    renderPrepList(metrics);
    renderAstPanel();
    renderClsi2026Table();
    renderSbarPreview(metrics);
    updateBadges(metrics);
  }

  function updateBadges(metrics) {
    const alerts = ClinicalEngine.auditPrescription(state.rx, state.pt, metrics, KB);
    const critOrMaj = alerts.filter(a => a.severity === 'critical' || a.severity === 'major').length;
    const badge = $('badge-audit');
    if (badge) {
      badge.textContent = alerts.length;
      badge.className = 'pill-badge ' + (critOrMaj > 0 ? 'badge-danger' : (alerts.length > 0 ? 'badge-warn' : 'badge-ok'));
    }
    const logBadge = $('badge-logs');
    if (logBadge) logBadge.textContent = state.logs.length;
  }

  function renderPatientMetrics(m) {
    const crclText = m.renalMode === 'crrt' ? 'CRRT' : (m.renalMode === 'hd' ? 'IHD' : (m.crcl != null ? `${m.crcl.toFixed(1)} mL/p` : '—'));
    const egfrText = m.renalMode !== 'none' ? m.renalMode.toUpperCase() : (m.egfr != null ? `${m.egfr.toFixed(1)}` : '—');
    const crclClass = m.renalMode === 'crrt' ? 'metric-purple' : (m.isARC ? 'metric-arc' : ((m.renalMode === 'hd' || (m.crcl != null && m.crcl < 30)) ? 'metric-danger' : (m.crcl != null && m.crcl < 60 ? 'metric-warn' : 'metric-ok')));
    const gluClass = (m.glucose != null && m.glucose < 3.9) ? 'metric-danger' : ((m.glucose != null && m.glucose > 10.0) ? 'metric-warn' : 'metric-ok');

    $('patient-summary-bar').innerHTML = `
      <div class="metric-box ${crclClass}">
        <span class="m-lbl">CrCl (Cockcroft-Gault)</span>
        <strong class="m-val">${crclText}</strong>
        <span class="m-sub">${esc(m.renalStage)}</span>
      </div>
      <div class="metric-box">
        <span class="m-lbl">eGFR (CKD-EPI 2021)</span>
        <strong class="m-val">${egfrText}</strong>
        <span class="m-sub">mL/phút/1,73m²</span>
      </div>
      <div class="metric-box">
        <span class="m-lbl">BMI / IBW / DW</span>
        <strong class="m-val">${m.bmi ? m.bmi.toFixed(1) : '—'}</strong>
        <span class="m-sub">IBW ${m.ibw ? m.ibw.toFixed(1) : '—'} · DW ${m.dosingWt ? m.dosingWt.toFixed(1) : '—'} kg</span>
      </div>
      <div class="metric-box ${gluClass}">
        <span class="m-lbl">ĐH / HbA1c / K+</span>
        <strong class="m-val">${m.glucose != null ? m.glucose : '—'} mmol/L</strong>
        <span class="m-sub">HbA1c ${m.hba1c != null ? m.hba1c + '%' : '—'} · K+ ${m.kVal != null ? m.kVal : '—'}</span>
      </div>
    `;

    const flags = [];
    if (m.renalMode === 'crrt') flags.push(`<span class="chip chip-purple">CRRT · effluent ~${state.pt.crrtEffluent || 25} mL/kg/h</span>`);
    if (m.renalMode === 'hd') flags.push('<span class="chip chip-danger">Lọc máu chu kỳ (IHD)</span>');
    if (m.isARC) flags.push('<span class="chip chip-arc">ARC — Tăng thanh thải thận (nguy cơ thiếu liều!)</span>');
    if (state.pt.acuteSick) flags.push('<span class="chip chip-warn">Nội viện cấp / Sepsis / Nhịn ăn (Sick-Day Rules)</span>');
    if (state.pt.child !== 'none') flags.push(`<span class="chip chip-warn">Child-Pugh ${state.pt.child}</span>`);
    if (state.pt.allergy === 'severe') flags.push('<span class="chip chip-danger">Dị ứng nặng Beta-lactam</span>');
    if (state.pt.preg) flags.push('<span class="chip chip-danger">Phụ nữ có thai</span>');
    if (m.kVal != null && m.kVal > 5.0) flags.push(`<span class="chip chip-danger">Tăng Kali máu (${m.kVal})</span>`);
    if (m.glucose != null && m.glucose < 3.9) flags.push(`<span class="chip chip-danger">Hạ đường huyết (${m.glucose} mmol/L)</span>`);

    $('patient-flags').innerHTML = flags.length ? flags.join('') : '<span class="chip chip-ok">Chưa ghi nhận cờ đặc biệt</span>';
  }

  function renderProtocols(metrics) {
    const m = metrics || ClinicalEngine.calcPatientMetrics(state.pt);
    let result = null;
    if (state.protoBranch === 'abx') {
      const cfg = {
        syndrome: $('abx-syndrome').value,
        capSeverity: $('cap-sev').value,
        capComorb: $('cap-comorb').checked,
        mrsa: $('rf-mrsa').checked,
        pseudo: $('rf-pseudo').checked,
        esbl: $('rf-esbl').checked,
        shock: $('rf-shock').checked
      };
      result = ClinicalEngine.buildAbxProtocol(cfg, state.pt, m, KB);
    } else if (state.protoBranch === 'cardio') {
      const cfg = {
        mode: $('cardio-mode').value,
        efType: $('hf-ef').value,
        acsType: $('acs-type').value,
        afC: $('af-c').checked, afH: $('af-h').checked, afD: $('af-d').checked, afS: $('af-s').checked, afV: $('af-v').checked,
        hbH: $('hb-h').checked, hbA: $('hb-a').checked, hbS: $('hb-s').checked, hbB: $('hb-b').checked, hbL: $('hb-l').checked, hbD: $('hb-d').checked
      };
      result = ClinicalEngine.buildCardioProtocol(cfg, state.pt, m, KB);
    } else {
      const cfg = {
        setting: $('endo-setting').value,
        icuMode: $('endo-icu').checked,
        dmAscvd: $('dm-ascvd').checked,
        dmHf: $('dm-hf').checked,
        dmCkd: $('dm-ckd').checked,
        dmObese: $('dm-obese').checked,
        dmHypoRisk: $('dm-hypo').checked
      };
      result = ClinicalEngine.buildEndoProtocol(cfg, state.pt, m, KB);
    }

    const keysCsv = result.items.map(i => i.key).join(',');
    const badgeClass = b => b === 'CRRT' ? 'chip-purple' : (b === 'ARC' ? 'chip-arc' : 'chip-warn');
    const itemsHtml = result.items.map(item => `
      <div class="proto-drug-row">
        <div>
          <strong>${esc(item.inn)}</strong>
          ${item.eval.adjusted ? `<span class="chip ${badgeClass(item.eval.modeBadge)}">Chỉnh ${esc(item.eval.modeBadge || 'liều')}</span>` : ''}
          <div class="dose-line">${esc(item.eval.doseText)}</div>
          ${item.eval.notes.map(n => `<div class="note-mini">• ${esc(n)}</div>`).join('')}
        </div>
        <button class="btn-sm btn-outline" onclick="AppUI.addDrugToRx('${esc(item.key)}')">+ Thêm vào đơn</button>
      </div>
    `).join('');

    $('proto-output').innerHTML = `
      <div class="card proto-result-card">
        <div class="card-head">
          <div>
            <h3>${esc(result.title)}</h3>
            ${result.scoreSummary ? `<div class="score-pill">${esc(result.scoreSummary)}</div>` : ''}
          </div>
          ${result.items.length ? `<button class="btn-primary btn-sm" onclick="AppUI.addManyToRx('${esc(keysCsv)}')">Nạp toàn bộ sang Tab 3 rà soát →</button>` : ''}
        </div>
        <div class="proto-list">${itemsHtml || '<p class="muted">Không có thuốc gợi ý tự động cho cấu hình này.</p>'}</div>
        ${result.notes.length ? `<div class="proto-notes"><strong>Điểm lâm sàng & lưu ý theo dõi:</strong><ul>${result.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
        <div class="unverified-bar">⚠️ ${esc((KB.config && KB.config.verified_status) || 'Khung phác đồ tham khảo — đối chiếu phác đồ BV/BYT/ESC/ADA/Sanford trước khi ra y lệnh.')}</div>
      </div>
    `;
  }

  function renderRxCatalog() {
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};
    const q = state.rxSearch;
    const dom = state.rxDomainFilter;
    const entries = Object.entries(drugsMap).filter(([k, d]) => {
      if (dom !== 'all' && d.domain !== dom) return false;
      if (q && !(d.inn.toLowerCase().includes(q) || k.includes(q) || (d.group || '').toLowerCase().includes(q))) return false;
      return true;
    });

    const domainLabel = { abx: 'KS', cardio: 'TM/ACS', endo: 'ĐTĐ', other: 'Khác' };
    $('rx-catalog').innerHTML = entries.map(([k, d]) => {
      const selected = state.rx.includes(k);
      return `
        <button type="button" class="drug-pill ${selected ? 'selected' : ''}" onclick="AppUI.toggleDrug('${esc(k)}')">
          <span class="dom-tag dom-${esc(d.domain)}">${domainLabel[d.domain] || 'Khác'}</span>
          <span>${esc(d.inn)}</span>
          <span class="pill-act">${selected ? '✓' : '+'}</span>
        </button>
      `;
    }).join('') || '<p class="muted">Không tìm thấy thuốc phù hợp.</p>';
  }

  function renderAudit(metrics) {
    const m = metrics || ClinicalEngine.calcPatientMetrics(state.pt);
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};

    if (!state.rx.length) {
      $('rx-active-list').innerHTML = '<div class="empty-box">Chưa có thuốc nào trong đơn rà soát. Chọn thuốc ở danh mục bên trái, nạp từ Tab 2, hoặc bấm 1 trong 3 <strong>Ca mẫu lâm sàng</strong> phía trên.</div>';
      $('audit-alerts').innerHTML = '';
      return;
    }

    const badgeClass = b => b === 'CRRT' ? 'chip-purple' : (b === 'ARC' ? 'chip-arc' : 'chip-warn');
    $('rx-active-list').innerHTML = state.rx.map(k => {
      const d = drugsMap[k];
      if (!d) return '';
      const ev = ClinicalEngine.evalDrugDose(k, d, state.pt, m);
      return `
        <div class="rx-item">
          <div class="rx-item-main">
            <strong>${esc(d.inn)}</strong>
            ${ev.adjusted ? `<span class="chip ${badgeClass(ev.modeBadge)}">Chỉnh ${esc(ev.modeBadge)}</span>` : ''}
            <div class="dose-line">${esc(ev.doseText)}</div>
            ${ev.notes.map(n => `<div class="note-mini">• ${esc(n)}</div>`).join('')}
          </div>
          <button class="btn-icon" title="Xóa khỏi đơn" onclick="AppUI.toggleDrug('${esc(k)}')">✕</button>
        </div>
      `;
    }).join('');

    const alerts = ClinicalEngine.auditPrescription(state.rx, state.pt, m, KB);
    if (!alerts.length) {
      $('audit-alerts').innerHTML = '<div class="alert-card sev-ok"><strong>Không phát hiện cảnh báo tương tác / trùng lặp / chống chỉ định trong bộ quy tắc hiện có.</strong><p>Vẫn cần kiểm tra thêm liều cụ thể, tiền sử dị ứng chi tiết và tương tác thuốc khác trên Lexicomp/Micromedex.</p></div>';
      AppUI._lastAlerts = [];
      return;
    }

    const sevLabel = { critical: 'CHỐNG CHỈ ĐỊNH / NGUY CẤP', major: 'NGHIÊM TRỌNG', moderate: 'TRUNG BÌNH / LƯU Ý', info: 'RÀNG BUỘC LIỀU' };
    $('audit-alerts').innerHTML = alerts.map((a, idx) => `
      <div class="alert-card sev-${esc(a.severity)}">
        <div class="alert-head">
          <span class="sev-tag">${sevLabel[a.severity] || a.severity} · ${esc(a.category)}</span>
          <div class="btn-group">
            <button class="btn-sm btn-outline" onclick="AppUI.sendAlertToSbar(${idx})">🖨 Lập Phiếu SBAR A4</button>
            <button class="btn-sm btn-outline" onclick="AppUI.sendAlertToPcne(${idx})">Nhật ký PCNE →</button>
          </div>
        </div>
        <h4>${esc(a.title)}</h4>
        <div class="alert-drugs">Thuốc liên quan: <strong>${esc(a.drugsInvolved.join(' + '))}</strong></div>
        <p><strong>Cơ chế / Bối cảnh:</strong> ${esc(a.detail)}</p>
        <p><strong>Khuyến nghị Dược lâm sàng:</strong> ${esc(a.action)}</p>
        <div class="alert-src">Nguồn tham chiếu: ${esc(a.source || 'Khung tri thức nội bộ')}</div>
      </div>
    `).join('');

    AppUI._lastAlerts = alerts;
  }

  function sendAlertToPcne(idx) {
    const a = (AppUI._lastAlerts || [])[idx];
    if (!a) return;
    $('log-drugs').value = a.drugsInvolved.join(' + ');
    if (a.pcne) {
      if (a.pcne.p) $('log-p').value = a.pcne.p;
      if (a.pcne.c) $('log-c').value = a.pcne.c;
      if (a.pcne.i) $('log-i').value = a.pcne.i;
    }
    const m = ClinicalEngine.calcPatientMetrics(state.pt);
    const renalStr = buildRenalLabel(m);
    $('log-note').value = `[SBAR] S: Phát hiện ${a.title} trên đơn (${a.drugsInvolved.join(' + ')}). | B: BN ${state.pt.age}t, ${state.pt.wt}kg, ${renalStr}, K+ ${state.pt.k ?? '—'}, ĐH ${state.pt.glucose ?? '—'}. | A: ${a.detail} | R: ${a.action}`;
    switchTab('tab-pcne');
    toast('Đã điền sẵn mẫu SBAR & mã PCNE v9.1 từ cảnh báo.');
  }

  function renderLogs() {
    const total = state.logs.length;
    const accepted = state.logs.filter(l => l.aCode === 'A1.1' || l.aCode === 'A1.2').length;
    const rate = total ? Math.round((accepted / total) * 100) : 0;

    $('pcne-kpi').innerHTML = `
      <div class="kpi-pill">Tổng ca ghi nhận: <strong>${total}</strong></div>
      <div class="kpi-pill">BS chấp nhận (A1.1/A1.2): <strong>${accepted} (${rate}%)</strong></div>
      <div class="kpi-pill">Chờ phản hồi (A3.1): <strong>${state.logs.filter(l => l.aCode === 'A3.1').length}</strong></div>
    `;

    if (!total) {
      $('pcne-table-body').innerHTML = '<tr><td colspan="6" class="muted center">Chưa có ca can thiệp nào được lưu.</td></tr>';
      return;
    }

    $('pcne-table-body').innerHTML = state.logs.map(l => `
      <tr>
        <td><div class="small-time">${l.createdAt ? new Date(l.createdAt).toLocaleString('vi-VN') : ''}</div><div>${esc(l.ward || '—')} · <strong>${esc(l.caseCode || 'Ẩn danh')}</strong></div></td>
        <td><strong>${esc(l.drugs || '—')}</strong></td>
        <td><span class="code-tag">${esc(l.pCode)}</span> <span class="code-tag">${esc(l.cCode)}</span> <span class="code-tag">${esc(l.iCode)}</span></td>
        <td>
          <select class="inline-sel" onchange="AppUI.updateLogField('${esc(l.id)}','aCode',this.value)">
            ${(KB.pcne.acceptance || []).map(x => `<option value="${esc(x.code)}" ${x.code === l.aCode ? 'selected' : ''}>${esc(x.code)}</option>`).join('')}
          </select>
        </td>
        <td class="note-cell">${esc(l.note)}</td>
        <td style="white-space:nowrap;">
          <button class="btn-sm btn-outline" title="Mở & In Phiếu SBAR A4" onclick="AppUI.openLogInSbar('${esc(l.id)}', false)">🖨 SBAR</button>
          <button class="btn-icon" title="Xóa dòng" onclick="AppUI.removeLog('${esc(l.id)}')">🗑</button>
        </td>
      </tr>
    `).join('');
  }

  function renderPrepList(metrics) {
    const m = metrics || ClinicalEngine.calcPatientMetrics(state.pt);
    const drugsMap = (KB.drugs && KB.drugs.drugs) || {};
    const targetKeys = state.rx.filter(k => drugsMap[k] && drugsMap[k].prep);
    const listKeys = targetKeys.length ? targetKeys : Object.keys(drugsMap).filter(k => drugsMap[k].prep);

    $('prep-subtitle').textContent = targetKeys.length
      ? `Đang hiển thị ${targetKeys.length} thuốc pha truyền IV / Bơm tiêm điện có trong đơn rà soát hiện tại:`
      : 'Đang hiển thị toàn bộ danh mục hướng dẫn pha truyền IV & Bơm tiêm điện ICU (tính tự động theo cân nặng BN):';

    $('prep-cards').innerHTML = listKeys.map(k => {
      const d = drugsMap[k];
      const prep = ClinicalEngine.getPrepInstructions(k, d, state.pt, m);
      if (!prep) return '';
      const stepsHtml = (prep.steps || []).map(s => {
        const mlh = s.vol && s.min ? Math.round((s.vol / s.min) * 60) : null;
        const gtt = s.vol && s.min ? Math.round((s.vol * 20) / s.min) : null;
        return `
          <div class="prep-step">
            <div class="prep-step-title">${esc(s.lab)}</div>
            <div>${esc(s.how)}</div>
            ${mlh && s.min <= 300 ? `<div class="rate-line">Tốc độ gợi ý: <strong>${mlh} mL/giờ</strong> (~${gtt} giọt/phút, dây 20 giọt/mL)</div>` : ''}
          </div>
        `;
      }).join('');
      return `
        <div class="card prep-card">
          <h4>${esc(d.inn)}</h4>
          ${stepsHtml}
          ${prep.note ? `<div class="prep-warn">⚠️ ${esc(prep.note)}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  function toggleDrug(key) {
    if (state.rx.includes(key)) state.rx = state.rx.filter(k => k !== key);
    else state.rx.push(key);
    Store.saveRx(state.rx);
    renderAll();
  }

  function addDrugToRx(key) {
    if (!state.rx.includes(key)) {
      state.rx.push(key);
      Store.saveRx(state.rx);
      renderAll();
      toast('Đã thêm thuốc vào đơn rà soát (Tab 3).');
    } else {
      toast('Thuốc đã có sẵn trong đơn.');
    }
  }

  function addManyToRx(keysCsv) {
    const keys = keysCsv.split(',').filter(Boolean);
    let added = 0;
    keys.forEach(k => { if (!state.rx.includes(k)) { state.rx.push(k); added++; } });
    Store.saveRx(state.rx);
    renderAll();
    switchTab('tab-audit');
    toast(`Đã nạp ${added} thuốc mới vào Tab 3 để rà soát.`);
  }

  function updateLogField(id, field, val) {
    state.logs = Store.updateLog(id, { [field]: val });
    renderLogs();
    toast('Đã cập nhật trạng thái chấp nhận.');
  }

  function removeLog(id) {
    state.logs = Store.deleteLog(id);
    renderLogs();
    toast('Đã xóa ca can thiệp.');
  }

  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    init, toggleDrug, addDrugToRx, addManyToRx,
    sendAlertToPcne, sendAlertToSbar, openLogInSbar,
    updateLogField, removeLog, printSbarA4, setAstValue
  };
})();

document.addEventListener('DOMContentLoaded', () => AppUI.init());
