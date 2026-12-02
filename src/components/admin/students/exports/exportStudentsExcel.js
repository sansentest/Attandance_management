/**
 * ─────────────────────────────────────────────────────────────
 * Export Student List to Excel (.xlsx) · ទម្រង់របាយការណ៍រដ្ឋបាល
 * ─────────────────────────────────────────────────────────────
 */

import { getCachedSchoolName } from '../../../../utils/api.js';
import { getKhmerLunarDateString } from '../../../../utils/khmerDate.js';

const DEFAULT_DEPARTMENT = 'មន្ទីរអប់រំ យុវជន និងកីឡា ខេត្តតាកែវ';
const DEFAULT_ACADEMIC_YEAR = '២០២៥ - ២០២៦';
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const FONT_BODY = 'Khmer OS Siemreap';
const FONT_TITLE = 'Khmer OS Muol Light';

const KH_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];
const kh = (v) => String(v ?? '').replace(/\d/g, (d) => KH_DIGITS[Number(d)]);
const KH_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];

const str = (v, fallback = '') => (v === undefined || v === null || v === '' ? fallback : String(v));

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Lazy loader for ExcelJS
let excelJsPromise = null;
function loadExcelJS() {
  if (typeof window !== 'undefined' && window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!excelJsPromise) {
    excelJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = EXCELJS_URL;
      s.async = true;
      s.onload = () => (window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('ExcelJS not found')));
      s.onerror = () => reject(new Error('Cannot load ExcelJS from CDN'));
      document.head.appendChild(s);
    }).catch((err) => {
      excelJsPromise = null;
      throw err;
    });
  }
  return excelJsPromise;
}

// CSV Fallback
const csvCell = (v) => {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s) && s !== '-') s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const csvId = (v) => (/^\d+$/.test(v) ? `="${v}"` : csvCell(v));
const buildCsv = (headers, rows) => '\uFEFF' + [headers.map(csvCell), ...rows].map((r) => r.join(',')).join('\r\n');

// Excel styling helpers
const BORDER = { style: 'thin', color: { argb: 'FF000000' } };
const BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
const FILL_HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
const FILL_POB = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
const FILL_PARENT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } };
const A_CENTER = { horizontal: 'center', vertical: 'middle', wrapText: true };
const A_LEFT = { horizontal: 'left', vertical: 'middle', wrapText: true };
const A_FIT = { horizontal: 'center', vertical: 'middle', shrinkToFit: true };
const F = (size = 10, extra = {}) => ({ name: FONT_BODY, size, ...extra });
const FM = (size = 11) => ({ name: FONT_TITLE, size });

function put(ws, r, c1, c2, value, st = {}) {
  const cell = ws.getCell(r, c1);
  cell.value = value;
  cell.font = st.font || F();
  cell.alignment = st.alignment || st.align || A_CENTER;
  if (st.border) cell.border = BORDERS;
  if (st.fill) cell.fill = st.fill;
  if (st.numFmt) cell.numFmt = st.numFmt;
  if (c2 > c1) ws.mergeCells(r, c1, r, c2);
  return cell;
}

function putRange(ws, r1, c1, r2, c2, value, st = {}) {
  for (let rr = r1; rr <= r2; rr++) {
    for (let cc = c1; cc <= c2; cc++) {
      const cell = ws.getCell(rr, cc);
      if (rr === r1 && cc === c1) cell.value = value;
      cell.font = st.font || F();
      cell.alignment = st.align || A_CENTER;
      if (st.border) cell.border = BORDERS;
      if (st.fill) cell.fill = st.fill;
      if (st.numFmt) cell.numFmt = st.numFmt;
    }
  }
  if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
}

const rowH = (ws, r, h) => {
  ws.getRow(r).height = h;
};

/**
 * Sanitize and deduplicate an Excel worksheet name (max 31 chars, no \ / ? * [ ] :).
 */
function makeUniqueSheetName(rawName, usedNames) {
  let base = String(rawName || '')
    .replace(/[\\/?*[\]:]/g, '-')
    .trim() || 'មិនមានថ្នាក់';
  if (base.length > 31) base = base.slice(0, 31).trim();

  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${counter++}`;
    candidate = base.slice(0, Math.max(1, 31 - suffix.length)).trim() + suffix;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Group items by class name in natural numeric order (e.g. 7A, 8A, 10A, 10B, 11A).
 */
function groupByClass(items, getClass) {
  const groups = new Map();
  items.forEach((item) => {
    const cls = String(getClass(item) || '').trim() || 'មិនមានថ្នាក់';
    if (!groups.has(cls)) groups.set(cls, []);
    groups.get(cls).push(item);
  });
  return Array.from(groups.entries()).sort(([a], [b]) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
}

function populateStudentReportSheet(ws, className, classRecords, {
  academicYear,
  finalSchoolName,
  schoolPrefix,
  department,
  lunarDateStr,
  currentDay,
  currentMonth,
  currentYear
}) {
  const widths = [6, 11, 22, 7, 8, 14, 14, 14, 14, 13, 14, 20, 14, 14, 20, 14, 14, 14, 14, 14, 13, 13];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const COLS = 22;
  const total = classRecords.length;
  const femaleCount = classRecords.filter((rec) => rec.gender === 'ស្រី').length;
  const titleText = className && className !== 'មិនមានថ្នាក់'
    ? `បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ${kh(className)}`
    : 'បញ្ជីរាយនាមសិស្ស';
  const subtitleText = `ឆ្នាំសិក្សា ${academicYear}   |   សរុបចំនួន៖ ${kh(total)} នាក់ (ស្រី ${kh(femaleCount)} នាក់)`;

  // Header Kingdom (Centered at top)
  put(ws, 1, 1, COLS, 'ព្រះរាជាណាចក្រកម្ពុជា', { font: FM(12) });
  put(ws, 2, 1, COLS, 'ជាតិ សាសនា ព្រះមហាក្សត្រ', { font: FM(12) });
  rowH(ws, 1, 26);
  rowH(ws, 2, 26);

  // Left org info (Moved down below Kingdom)
  put(ws, 3, 1, 6, 'ក្រសួងអប់រំ យុវជន និងកីឡា', { font: FM(10.5), align: A_LEFT });
  put(ws, 4, 1, 6, department, { font: FM(10.5), align: A_LEFT });
  put(ws, 5, 1, 6, finalSchoolName, { font: FM(10.5), align: A_LEFT });
  rowH(ws, 3, 22);
  rowH(ws, 4, 22);
  rowH(ws, 5, 22);
  rowH(ws, 6, 8);

  // Title Block
  put(ws, 7, 1, COLS, titleText, { font: FM(14) });
  rowH(ws, 7, 30);
  put(ws, 8, 1, COLS, subtitleText, { font: F(10.5) });
  rowH(ws, 8, 22);
  rowH(ws, 9, 8);

  // Table Header (2-row grouped header matching Place of Birth, Father/Mother, Current Address)
  const hdrTop = 10;
  const hdrBot = 11;
  const hStyle = { font: F(10, { bold: true }), fill: FILL_HEAD, border: true };
  const pobStyle = { font: F(10, { bold: true }), fill: FILL_POB, border: true };
  const pStyle = { font: F(10, { bold: true }), fill: FILL_PARENT, border: true };

  putRange(ws, hdrTop, 1, hdrBot, 1, 'ល.រ', hStyle);
  putRange(ws, hdrTop, 2, hdrBot, 2, 'អត្តលេខ', hStyle);
  putRange(ws, hdrTop, 3, hdrBot, 3, 'គោត្តនាម - នាម', hStyle);
  putRange(ws, hdrTop, 4, hdrBot, 4, 'ភេទ', hStyle);
  putRange(ws, hdrTop, 5, hdrBot, 5, 'ថ្នាក់', hStyle);
  putRange(ws, hdrTop, 6, hdrBot, 6, 'ថ្ងៃខែឆ្នាំកំណើត', hStyle);

  // ទីកន្លែងកំណើត (cols 7-10)
  putRange(ws, hdrTop, 7, hdrTop, 10, 'ទីកន្លែងកំណើត', pobStyle);
  putRange(ws, hdrBot, 7, hdrBot, 7, 'ភូមិ', pobStyle);
  putRange(ws, hdrBot, 8, hdrBot, 8, 'ឃុំ/ សង្កាត់', pobStyle);
  putRange(ws, hdrBot, 9, hdrBot, 9, 'ស្រុក', pobStyle);
  putRange(ws, hdrBot, 10, hdrBot, 10, 'ខេត្ត', pobStyle);

  putRange(ws, hdrTop, 11, hdrBot, 11, 'លេខទូរស័ព្ទ', hStyle);

  // ឪពុក (cols 12-13) + លេខទូរស័ព្ទ (col 14)
  putRange(ws, hdrTop, 12, hdrTop, 13, 'ឪពុក', pStyle);
  putRange(ws, hdrBot, 12, hdrBot, 12, 'គោត្តនាម និងនាម', pStyle);
  putRange(ws, hdrBot, 13, hdrBot, 13, 'មុខរបរ', pStyle);
  putRange(ws, hdrTop, 14, hdrBot, 14, 'លេខទូរស័ព្ទ', pStyle);

  // ម្តាយ (cols 15-16) + លេខទូរស័ព្ទ (col 17)
  putRange(ws, hdrTop, 15, hdrTop, 16, 'ម្តាយ', pStyle);
  putRange(ws, hdrBot, 15, hdrBot, 15, 'គោត្តនាម និងនាម', pStyle);
  putRange(ws, hdrBot, 16, hdrBot, 16, 'មុខរបរ', pStyle);
  putRange(ws, hdrTop, 17, hdrBot, 17, 'លេខទូរស័ព្ទ', pStyle);

  // ទីលំនៅបច្ចុប្បន្ន (cols 18-21) + ស្ថានភាព (col 22)
  putRange(ws, hdrTop, 18, hdrTop, 21, 'ទីលំនៅបច្ចុប្បន្ន', hStyle);
  putRange(ws, hdrBot, 18, hdrBot, 18, 'ភូមិ', hStyle);
  putRange(ws, hdrBot, 19, hdrBot, 19, 'ឃុំ/ សង្កាត់', hStyle);
  putRange(ws, hdrBot, 20, hdrBot, 20, 'ស្រុក', hStyle);
  putRange(ws, hdrBot, 21, hdrBot, 21, 'ខេត្ត', hStyle);
  putRange(ws, hdrTop, 22, hdrBot, 22, 'ស្ថានភាព', hStyle);
  rowH(ws, hdrTop, 24);
  rowH(ws, hdrBot, 24);

  // Rows (numbered 1..N per class sheet)
  let r = 12;
  classRecords.forEach((rec, idx) => {
    put(ws, r, 1, 1, idx + 1, { border: true, numFmt: '0' });
    put(ws, r, 2, 2, rec.studentId, { border: true, numFmt: '@' });
    put(ws, r, 3, 3, rec.name, { border: true, align: A_LEFT, font: F(10, { bold: true }) });
    put(ws, r, 4, 4, rec.gender, { border: true });
    put(ws, r, 5, 5, rec.cls, { border: true, font: F(10, { bold: true }) });
    put(ws, r, 6, 6, rec.dob, { border: true, numFmt: '@' });
    put(ws, r, 7, 7, rec.pobVillage, { border: true, align: A_LEFT });
    put(ws, r, 8, 8, rec.pobCommune, { border: true, align: A_LEFT });
    put(ws, r, 9, 9, rec.pobDistrict, { border: true, align: A_LEFT });
    put(ws, r, 10, 10, rec.pobProvince, { border: true, align: A_LEFT });
    put(ws, r, 11, 11, rec.phone, { border: true, numFmt: '@' });
    put(ws, r, 12, 12, rec.fatherName, { border: true, align: A_LEFT });
    put(ws, r, 13, 13, rec.fatherJob, { border: true, align: A_LEFT });
    put(ws, r, 14, 14, rec.fatherPhone, { border: true, numFmt: '@' });
    put(ws, r, 15, 15, rec.motherName, { border: true, align: A_LEFT });
    put(ws, r, 16, 16, rec.motherJob, { border: true, align: A_LEFT });
    put(ws, r, 17, 17, rec.motherPhone, { border: true, numFmt: '@' });
    put(ws, r, 18, 18, rec.village, { border: true, align: A_LEFT });
    put(ws, r, 19, 19, rec.commune, { border: true, align: A_LEFT });
    put(ws, r, 20, 20, rec.district, { border: true, align: A_LEFT });
    put(ws, r, 21, 21, rec.province, { border: true, align: A_LEFT });
    put(ws, r, 22, 22, rec.status, { border: true });
    rowH(ws, r, 22);
    r++;
  });

  // Signatures
  const sigStart = r + 2;
  put(ws, sigStart, 1, 6, 'បានឃើញ និងឯកភាព', { font: FM(10.5) });
  put(ws, sigStart + 1, 1, 6, `នាយក${finalSchoolName}`, { font: FM(10.5) });

  put(ws, sigStart, 17, 22, lunarDateStr, { font: F(9.5) });
  put(ws, sigStart + 1, 17, 22, `${schoolPrefix} ថ្ងៃទី ${currentDay} ខែ ${currentMonth} ឆ្នាំ ${currentYear}`, { font: F(9.5) });
  put(ws, sigStart + 2, 17, 22, 'អ្នករៀបចំបញ្ជី', { font: FM(10.5) });

  for (let s = sigStart; s <= sigStart + 5; s++) rowH(ws, s, 22);

  // Page Setup (Landscape A4, fit to width)
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    printArea: `A1:V${sigStart + 5}`,
    printTitlesRow: `${hdrTop}:${hdrBot}`
  };
  ws.headerFooter.oddFooter = '&Cទំព័រ &P / &N';
}

function populateUpdateTemplateSheet(ws, rowsData) {
  const widths = [12, 22, 8, 8, 14, 15, 15, 15, 14, 16, 22, 16, 16, 22, 16, 16, 15, 15, 15, 14, 13];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const idFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  const studentFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
  const addrFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
  const pobStyle = { font: F(10, { bold: true }), fill: FILL_POB, border: true };
  const pStyle = { font: F(10, { bold: true }), fill: FILL_PARENT, border: true };
  const addrStyle = { font: F(10, { bold: true }), fill: addrFill, border: true };

  putRange(ws, 1, 1, 2, 1, 'អត្តលេខ', { font: F(10, { bold: true }), fill: idFill, border: true });
  putRange(ws, 1, 2, 2, 2, 'ឈ្មោះសិស្ស', { font: F(10, { bold: true }), fill: studentFill, border: true });
  putRange(ws, 1, 3, 2, 3, 'ភេទ', { font: F(10, { bold: true }), fill: studentFill, border: true });
  putRange(ws, 1, 4, 2, 4, 'ថ្នាក់', { font: F(10, { bold: true }), fill: studentFill, border: true });
  putRange(ws, 1, 5, 2, 5, 'ថ្ងៃខែឆ្នាំកំណើត', { font: F(10, { bold: true }), fill: studentFill, border: true });

  // Place of Birth (ទីកន្លែងកំណើត): cols 6-9
  putRange(ws, 1, 6, 1, 9, 'ទីកន្លែងកំណើត', pobStyle);
  putRange(ws, 2, 6, 2, 6, 'ភូមិ', pobStyle);
  putRange(ws, 2, 7, 2, 7, 'ឃុំ/ សង្កាត់', pobStyle);
  putRange(ws, 2, 8, 2, 8, 'ស្រុក', pobStyle);
  putRange(ws, 2, 9, 2, 9, 'ខេត្ត', pobStyle);

  putRange(ws, 1, 10, 2, 10, 'លេខទូរស័ព្ទសិស្ស', { font: F(10, { bold: true }), fill: studentFill, border: true });

  // Father & Mother: cols 11-16
  putRange(ws, 1, 11, 1, 12, 'ឪពុក', pStyle);
  putRange(ws, 2, 11, 2, 11, 'គោត្តនាម និងនាម', pStyle);
  putRange(ws, 2, 12, 2, 12, 'មុខរបរ', pStyle);
  putRange(ws, 1, 13, 2, 13, 'លេខទូរស័ព្ទ', pStyle);

  putRange(ws, 1, 14, 1, 15, 'ម្តាយ', pStyle);
  putRange(ws, 2, 14, 2, 14, 'គោត្តនាម និងនាម', pStyle);
  putRange(ws, 2, 15, 2, 15, 'មុខរបរ', pStyle);
  putRange(ws, 1, 16, 2, 16, 'លេខទូរស័ព្ទ', pStyle);

  // Current Address (ទីលំនៅបច្ចុប្បន្ន): cols 17-20
  putRange(ws, 1, 17, 1, 20, 'ទីលំនៅបច្ចុប្បន្ន', addrStyle);
  putRange(ws, 2, 17, 2, 17, 'ភូមិ', addrStyle);
  putRange(ws, 2, 18, 2, 18, 'ឃុំ/ សង្កាត់', addrStyle);
  putRange(ws, 2, 19, 2, 19, 'ស្រុក', addrStyle);
  putRange(ws, 2, 20, 2, 20, 'ខេត្ត', addrStyle);

  putRange(ws, 1, 21, 2, 21, 'ស្ថានភាព', { font: F(10, { bold: true }), fill: studentFill, border: true });
  rowH(ws, 1, 24);
  rowH(ws, 2, 24);

  rowsData.forEach((rowVals, rowIdx) => {
    const r = rowIdx + 3;
    rowVals.forEach((val, colIdx) => {
      const align = [1, 5, 6, 7, 8, 10, 11, 13, 14, 16, 17, 18, 19].includes(colIdx) ? A_LEFT : A_CENTER;
      put(ws, r, colIdx + 1, colIdx + 1, val, {
        border: true,
        align,
        numFmt: '@',
        font: colIdx === 0 ? F(10, { bold: true }) : F(10)
      });
    });
    rowH(ws, r, 22);
  });
}

export async function exportStudentsExcel({
  students = [],
  filterClass = 'ALL',
  academicYear = DEFAULT_ACADEMIC_YEAR,
  schoolName = '',
  department = DEFAULT_DEPARTMENT
}) {
  if (!students || students.length === 0) {
    alert('មិនមានទិន្នន័យសិស្សសម្រាប់ទាញយកទេ!');
    return;
  }

  const finalSchoolName = schoolName || getCachedSchoolName() || 'វិទ្យាល័យអង្គរកា';
  const schoolPrefix = finalSchoolName.startsWith('វិទ្យាល័យ')
    ? 'វិ.' + finalSchoolName.replace(/^វិទ្យាល័យ\s*/, '')
    : finalSchoolName.startsWith('អនុវិទ្យាល័យ')
      ? 'អ.' + finalSchoolName.replace(/^អនុវិទ្យាល័យ\s*/, '')
      : finalSchoolName;

  const today = new Date();
  const currentDay = kh(today.getDate().toString().padStart(2, '0'));
  const currentMonth = KH_MONTHS[today.getMonth()];
  const currentYear = kh(today.getFullYear());
  const lunarDateStr = getKhmerLunarDateString(today);

  const titleText = filterClass && filterClass !== 'ALL'
    ? `បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ${kh(filterClass)}`
    : 'បញ្ជីរាយនាមសិស្ស';

  // Normalized records
  const records = students.map((s, idx) => {
    const isFemale = s.gender === 'F' || s.gender === 'ស្រី';
    const statusStr = s.status === 'active' || !s.status ? 'កំពុងសិក្សា' : s.status === 'suspended' ? 'ផ្អាកការសិក្សា' : (s.status === 'dropped' || s.status === 'dropout') ? 'ឈប់រៀន' : 'ប្តូរសាលា';
    return {
      no: idx + 1,
      studentId: str(s.id || s.studentId),
      name: str(s.name),
      gender: isFemale ? 'ស្រី' : 'ប្រុស',
      cls: str(s.class || s.className),
      dob: str(s.dob, '-'),
      pobVillage: str(s.pobVillage, '-'),
      pobCommune: str(s.pobCommune, '-'),
      pobDistrict: str(s.pobDistrict, '-'),
      pobProvince: str(s.pobProvince, '-'),
      phone: str(s.phone, '-'),
      fatherName: str(s.fatherName, '-'),
      fatherJob: str(s.fatherJob, '-'),
      fatherPhone: str(s.fatherPhone, '-'),
      motherName: str(s.motherName, '-'),
      motherJob: str(s.motherJob, '-'),
      motherPhone: str(s.motherPhone, '-'),
      village: str(s.village, '-'),
      commune: str(s.commune, '-'),
      district: str(s.district, '-'),
      province: str(s.province, '-'),
      status: statusStr
    };
  });

  const csvHeaders = [
    'ល.រ', 'អត្តលេខ', 'គោត្តនាម - នាម', 'ភេទ', 'ថ្នាក់', 'ថ្ងៃខែឆ្នាំកំណើត',
    'ភូមិកំណើត', 'ឃុំ/សង្កាត់កំណើត', 'ស្រុកកំណើត', 'ខេត្តកំណើត',
    'លេខទូរស័ព្ទសិស្ស',
    'ឈ្មោះឪពុក', 'មុខរបរឪពុក', 'លេខទូរស័ព្ទឪពុក',
    'ឈ្មោះម្តាយ', 'មុខរបរម្តាយ', 'លេខទូរស័ព្ទម្តាយ',
    'ភូមិបច្ចុប្បន្ន', 'ឃុំ/សង្កាត់បច្ចុប្បន្ន', 'ស្រុកបច្ចុប្បន្ន', 'ខេត្តបច្ចុប្បន្ន', 'ស្ថានភាព'
  ];

  try {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    wb.creator = finalSchoolName;
    wb.created = new Date();

    const classGroups = groupByClass(records, (rec) => rec.cls);
    const usedSheetNames = new Set();

    classGroups.forEach(([className, classRecords]) => {
      const sheetName = makeUniqueSheetName(className, usedSheetNames);
      const ws = wb.addWorksheet(sheetName);
      populateStudentReportSheet(ws, className, classRecords, {
        academicYear,
        finalSchoolName,
        schoolPrefix,
        department,
        lunarDateStr,
        currentDay,
        currentMonth,
        currentYear
      });
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(blob, `${titleText}_${finalSchoolName}_${new Date().toISOString().split('T')[0]}.xlsx`);
  } catch (err) {
    console.warn('ExcelJS export failed, falling back to CSV:', err);
    const csvRows = records.map((rec) => [
      csvCell(rec.no),
      csvId(rec.studentId),
      csvCell(rec.name),
      csvCell(rec.gender),
      csvCell(rec.cls),
      csvCell(rec.dob),
      csvCell(rec.pobVillage),
      csvCell(rec.pobCommune),
      csvCell(rec.pobDistrict),
      csvCell(rec.pobProvince),
      csvCell(rec.phone),
      csvCell(rec.fatherName),
      csvCell(rec.fatherJob),
      csvCell(rec.fatherPhone),
      csvCell(rec.motherName),
      csvCell(rec.motherJob),
      csvCell(rec.motherPhone),
      csvCell(rec.village),
      csvCell(rec.commune),
      csvCell(rec.district),
      csvCell(rec.province),
      csvCell(rec.status)
    ]);
    const csvContent = buildCsv(csvHeaders, csvRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `${titleText}_${finalSchoolName}_${new Date().toISOString().split('T')[0]}.csv`);
  }
}

/**
 * Export clean round-trip Excel (.xlsx) template for filling & updating student info
 * using the exact 2-row grouped headers:
 *   - ទីកន្លែងកំណើត (ភូមិ | ឃុំ/ សង្កាត់ | ស្រុក | ខេត្ត)
 *   - ឪពុក (គោត្តនាម និងនាម | មុខរបរ) | លេខទូរស័ព្ទ
 *   - ម្តាយ (គោត្តនាម និងនាម | មុខរបរ) | លេខទូរស័ព្ទ
 *   - ទីលំនៅបច្ចុប្បន្ន (ភូមិ | ឃុំ/ សង្កាត់ | ស្រុក | ខេត្ត)
 */
export async function exportStudentsUpdateTemplateExcel({
  students = [],
  filterClass = 'ALL',
  blankTemplate = false
} = {}) {
  const csvFallbackHeaders = [
    'អត្តលេខ',
    'ឈ្មោះសិស្ស',
    'ភេទ',
    'ថ្នាក់',
    'ថ្ងៃខែឆ្នាំកំណើត',
    'ភូមិកំណើត',
    'ឃុំកំណើត',
    'ស្រុកកំណើត',
    'ខេត្តកំណើត',
    'លេខទូរស័ព្ទសិស្ស',
    'ឈ្មោះឪពុក',
    'មុខរបរឪពុក',
    'លេខទូរស័ព្ទឪពុក',
    'ឈ្មោះម្តាយ',
    'មុខរបរម្តាយ',
    'លេខទូរស័ព្ទម្តាយ',
    'ភូមិបច្ចុប្បន្ន',
    'ឃុំបច្ចុប្បន្ន',
    'ស្រុកបច្ចុប្បន្ន',
    'ខេត្តបច្ចុប្បន្ន',
    'ស្ថានភាព'
  ];

  const rowsData = blankTemplate
    ? [
        ['', 'សិស្សគំរូ ក', 'ប្រុស', '12A', '2007-03-15', 'ភូមិកំណើត', 'ឃុំកំណើត', 'ស្រុកកំណើត', 'តាកែវ', '012 000 001', 'ឈ្មោះឪពុក ក', 'កសិករ', '012 000 002', 'ឈ្មោះម្តាយ ក', 'មេផ្ទះ', '012 000 003', 'ភូមិគំរូ', 'ឃុំគំរូ', 'ស្រុកគំរូ', 'តាកែវ', 'active'],
        ['', 'សិស្សគំរូ ខ', 'ស្រី', '12B', '2007-07-20', 'ភូមិកំណើត', 'ឃុំកំណើត', 'ស្រុកកំណើត', 'តាកែវ', '098 000 001', 'ឈ្មោះឪពុក ខ', 'លក់ដូរ', '098 000 002', 'ឈ្មោះម្តាយ ខ', 'លក់ដូរ', '098 000 003', 'ភូមិគំរូ', 'ឃុំគំរូ', 'ស្រុកគំរូ', 'តាកែវ', 'active']
      ]
    : students.map((s) => {
        const isFemale = s.gender === 'F' || s.gender === 'ស្រី';
        return [
          str(s.id || s.studentId),
          str(s.name),
          isFemale ? 'ស្រី' : 'ប្រុស',
          str(s.class || s.className),
          str(s.dob),
          str(s.pobVillage),
          str(s.pobCommune),
          str(s.pobDistrict),
          str(s.pobProvince),
          str(s.phone),
          str(s.fatherName),
          str(s.fatherJob),
          str(s.fatherPhone),
          str(s.motherName),
          str(s.motherJob),
          str(s.motherPhone),
          str(s.village),
          str(s.commune),
          str(s.district),
          str(s.province),
          str(s.status, 'active')
        ];
      });

  const classSuffix = filterClass && filterClass !== 'ALL' ? `_${filterClass}` : '';
  const filenameBase = blankTemplate
    ? `គំរូ_បញ្ចូលសិស្សថ្មី`
    : `បញ្ជីសិស្សសម្រាប់_Update${classSuffix}_${new Date().toISOString().split('T')[0]}`;

  try {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();

    if (blankTemplate || rowsData.length === 0) {
      const ws = wb.addWorksheet('Students_Data', {
        views: [{ state: 'frozen', ySplit: 2 }]
      });
      populateUpdateTemplateSheet(ws, rowsData);
    } else {
      const classGroups = groupByClass(rowsData, (rowVals) => rowVals[3]);
      const usedSheetNames = new Set();
      classGroups.forEach(([className, classRows]) => {
        const sheetName = makeUniqueSheetName(className, usedSheetNames);
        const ws = wb.addWorksheet(sheetName, {
          views: [{ state: 'frozen', ySplit: 2 }]
        });
        populateUpdateTemplateSheet(ws, classRows);
      });
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(blob, `${filenameBase}.xlsx`);
  } catch (err) {
    console.warn('ExcelJS template export failed, falling back to CSV:', err);
    const csvRows = rowsData.map((rowVals) => rowVals.map((val, idx) => (idx === 0 ? csvId(val) : csvCell(val))));
    const csvContent = buildCsv(csvFallbackHeaders, csvRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `${filenameBase}.csv`);
  }
}

