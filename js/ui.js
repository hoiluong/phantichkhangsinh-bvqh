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
    currentVersion: '3.0.0'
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
    updateLogField, removeLog, printSbarA4
  };
})();

document.addEventListener('DOMContentLoaded', () => AppUI.init());
