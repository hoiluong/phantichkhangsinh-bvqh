/**
 * js/store.js - Local Privacy + Online-First Knowledge Base Layer (v3.0.0)
 * Dữ liệu bệnh nhân & Nhật ký PCNE chỉ lưu trên thiết bị người dùng (localStorage).
 * Dữ liệu tri thức (data/*.json) & cấu hình (data/config.json) luôn ưu tiên tải mới trực tuyến.
 */
const Store = (function () {
  const KEY_PATIENT = 'dls_v2_patient';
  const KEY_RX = 'dls_v2_rx';
  const KEY_LOGS = 'dls_v2_logs';
  const KEY_ABG = 'dls_v2_antibiogram';
  const KEY_SBAR = 'dls_v3_sbar_draft';

  const DEFAULT_PATIENT = {
    age: 68,
    sex: 'M',
    wt: 62,
    ht: 165,
    cr: 145,
    crUnit: 'umol',
    k: 4.8,
    hba1c: 8.4,
    glucose: 12.6,
    child: 'none',
    renalMode: 'none',
    crrtEffluent: 25,
    arcManual: false,
    acuteSick: true,
    preg: false,
    allergy: 'none'
  };

  const DEFAULT_SBAR = {
    formNo: '',
    consultDate: '',
    ward: 'Khoa Lâm sàng',
    bed: '',
    caseCode: '',
    diagnosis: '',
    urgency: 'Thường quy (trong 24 giờ)',
    pharmacist: 'DS. Lương Văn Hội',
    doctor: '',
    drugsText: '',
    pCode: 'P2.1',
    cCode: 'C1.3',
    iCode: 'I1.3',
    aCode: 'A3.1',
    situation: '',
    background: '',
    assessment: '',
    recommendation: '',
    monitoring: 'Theo dõi đáp ứng lâm sàng, chức năng thận/điện giải, dấu hiệu xuất huyết hoặc tác dụng không mong muốn sau 24–48 giờ.',
    includeRxTable: true,
    includeAlertsBox: true
  };

  function safeParse(str, fallback) {
    try { return str ? JSON.parse(str) : fallback; } catch (e) { return fallback; }
  }

  function loadPatient() {
    return Object.assign({}, DEFAULT_PATIENT, safeParse(localStorage.getItem(KEY_PATIENT), {}));
  }
  function savePatient(pt) {
    localStorage.setItem(KEY_PATIENT, JSON.stringify(pt));
  }

  function loadRx() {
    return safeParse(localStorage.getItem(KEY_RX), []);
  }
  function saveRx(arr) {
    localStorage.setItem(KEY_RX, JSON.stringify(arr));
  }

  function loadLogs() {
    return safeParse(localStorage.getItem(KEY_LOGS), []);
  }
  function saveLogs(logs) {
    localStorage.setItem(KEY_LOGS, JSON.stringify(logs));
  }

  function addLog(entry) {
    const logs = loadLogs();
    entry.id = 'LOG_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    entry.createdAt = new Date().toISOString();
    logs.unshift(entry);
    saveLogs(logs);
    return entry;
  }

  function updateLog(id, patch) {
    const logs = loadLogs().map(item => item.id === id ? Object.assign({}, item, patch) : item);
    saveLogs(logs);
    return logs;
  }

  function deleteLog(id) {
    const logs = loadLogs().filter(item => item.id !== id);
    saveLogs(logs);
    return logs;
  }

  function loadAntibiogram(defaultAbg) {
    return Object.assign({}, defaultAbg || {}, safeParse(localStorage.getItem(KEY_ABG), {}));
  }
  function saveAntibiogram(abg) {
    localStorage.setItem(KEY_ABG, JSON.stringify(abg));
  }

  function loadSbar(defaultConfig) {
    const base = Object.assign({}, DEFAULT_SBAR);
    if (defaultConfig && defaultConfig.default_pharmacist) {
      base.pharmacist = defaultConfig.default_pharmacist;
    }
    return Object.assign(base, safeParse(localStorage.getItem(KEY_SBAR), {}));
  }
  function saveSbar(sbar) {
    localStorage.setItem(KEY_SBAR, JSON.stringify(sbar));
  }

  function exportAllJSON() {
    return JSON.stringify({
      app: 'DuocLamSang-CDSS-BVQH',
      schema_version: '3.0',
      exportedAt: new Date().toISOString(),
      patient: loadPatient(),
      rx: loadRx(),
      logs: loadLogs(),
      antibiogram: loadAntibiogram({}),
      sbar: loadSbar({})
    }, null, 2);
  }

  function importAllJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (parsed.patient) savePatient(Object.assign({}, DEFAULT_PATIENT, parsed.patient));
    if (Array.isArray(parsed.rx)) saveRx(parsed.rx);
    if (Array.isArray(parsed.logs)) saveLogs(parsed.logs);
    if (parsed.antibiogram) saveAntibiogram(parsed.antibiogram);
    if (parsed.sbar) saveSbar(Object.assign({}, DEFAULT_SBAR, parsed.sbar));
    return true;
  }

  function exportLogsCSV() {
    const logs = loadLogs();
    const headers = [
      'Thoi_gian', 'Khoa_phong', 'Ma_BN_an_danh', 'Thuoc_lien_quan',
      'Van_de_PCNE', 'Nguyen_nhan_PCNE', 'Can_thiep_PCNE',
      'Chap_nhan_PCNE', 'Ket_cuc_PCNE', 'Noi_dung_trao_doi_SBAR'
    ];
    const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [headers.join(',')];
    logs.forEach(l => {
      rows.push([
        l.createdAt ? new Date(l.createdAt).toLocaleString('vi-VN') : '',
        l.ward || '', l.caseCode || '', l.drugs || '',
        l.pCode || '', l.cCode || '', l.iCode || '',
        l.aCode || '', l.oCode || '', l.note || ''
      ].map(esc).join(','));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  async function loadKnowledgeBase() {
    const files = {
      config: 'data/config.json',
      pcne: 'data/pcne_v91.json',
      drugs: 'data/drugs.json',
      interactions: 'data/interactions.json',
      antibiogram: 'data/antibiogram.json',
      ast: 'data/ast_bvqh_clsi2026.json'
    };
    const kb = { _sourceMode: 'online' };
    let onlineSuccess = 0;
    const bust = Date.now();
    for (const [key, path] of Object.entries(files)) {
      try {
        const res = await fetch(`${path}?v=${bust}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        kb[key] = await res.json();
        onlineSuccess++;
      } catch (err) {
        kb[key] = (window.FALLBACK_KB && window.FALLBACK_KB[key]) ? window.FALLBACK_KB[key] : {};
      }
    }
    if (onlineSuccess === 0) kb._sourceMode = 'local-fallback';
    else if (onlineSuccess < Object.keys(files).length) kb._sourceMode = 'mixed';
    return kb;
  }

  async function checkOnlineVersion() {
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  return {
    DEFAULT_PATIENT,
    DEFAULT_SBAR,
    loadPatient, savePatient,
    loadRx, saveRx,
    loadLogs, saveLogs, addLog, updateLog, deleteLog,
    loadAntibiogram, saveAntibiogram,
    loadSbar, saveSbar,
    exportAllJSON, importAllJSON, exportLogsCSV,
    loadKnowledgeBase, checkOnlineVersion
  };
})();
