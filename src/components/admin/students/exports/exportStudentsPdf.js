/**
 * ─────────────────────────────────────────────────────────────
 * Export Student List to PDF (A4 Landscape)
 * Official Khmer Administrative Document Layout (គំរូសាលា)
 * ─────────────────────────────────────────────────────────────
 */

import { getCachedSchoolName } from '../../../../utils/api.js';
import { getKhmerLunarDateString } from '../../../../utils/khmerDate.js';
import { TACTEING_FONT_CSS } from '../../../../utils/tacteingFont.js';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const KH_NUMBERS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];
const toKhmerNum = (num) => String(num ?? '').split('').map((d) => KH_NUMBERS[parseInt(d, 10)] ?? d).join('');

const KH_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];

const FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Moul&family=Noto+Sans+Khmer:wght@400;600;700&family=Battambang:wght@400;700&display=swap">`;

const BASE_CSS = `
  @page {
    size: A4 landscape;
    margin: 10mm 10mm 10mm 10mm;
  }
  :root {
    --font-body: 'Khmer OS Siemreap', 'Khmer OS Battambang', 'Noto Sans Khmer', 'Battambang', Arial, sans-serif;
    --font-muol: 'Khmer OS Muol Light', 'Khmer OS Muol', 'Moul', serif;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #000000 !important;
    font-family: var(--font-body);
    font-size: 10pt;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .muol {
    font-family: var(--font-muol) !important;
    font-weight: normal;
  }
  .kingdom {
    text-align: center;
    font-size: 11.5pt;
    line-height: 1.4;
    margin-bottom: 2px;
  }
  .ornament-tacteing {
    font-family: 'Tacteing', var(--font-muol), serif !important;
    font-size: 15pt;
    line-height: 1;
    margin-top: 1px;
    margin-bottom: 2px;
  }
  .org-header {
    width: 9.5cm;
    text-align: center;
    font-size: 10pt;
    line-height: 1.5;
    margin-top: 4px;
    margin-bottom: 4px;
  }
  .org-rule {
    width: 2.4cm;
    border-top: 0.75pt solid #000000;
    margin: 4px auto 0;
  }

  .doc-title {
    font-size: 14pt;
    text-align: center;
    margin-top: 6px;
    margin-bottom: 2px;
  }
  .doc-subtitle {
    font-size: 10pt;
    text-align: center;
    color: #333333;
    margin-bottom: 10px;
  }

  table.data-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 7.5pt;
  }
  table.data-table th, table.data-table td {
    border: 0.75pt solid #000000;
    padding: 3px 2.5px;
    vertical-align: middle;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  table.data-table th {
    background-color: #ededed;
    font-weight: bold;
    text-align: center;
  }
  table.data-table tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }

  .text-center { text-align: center; }
  .text-left { text-align: left; }
  .text-right { text-align: right; }
  .nowrap { white-space: nowrap; }

  .footer-sign-table {
    width: 100%;
    border-collapse: collapse;
    border: none;
    margin-top: 18px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .footer-sign-table td {
    border: none;
    vertical-align: top;
    text-align: center;
    padding: 0;
    font-size: 10pt;
    line-height: 1.6;
  }
  .sig-space {
    height: 2.2cm;
  }

  @media print {
    body { padding: 0 !important; }
  }
`;

function printDocument({ title, body }) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('សូមអនុញ្ញាត Popup ក្នុង Browser ដើម្បីបោះពុម្ព!');
    return;
  }

  w.document.open();
  w.document.write(`<!DOCTYPE html>
<html lang="km">
<head>
  <meta charset="utf-8">
  <title>${esc(title)}</title>
  ${FONT_LINKS}
  <style>
    ${TACTEING_FONT_CSS}
    ${BASE_CSS}
  </style>
</head>
<body>
  ${body}
</body>
</html>`);
  w.document.close();

  let printed = false;
  const doPrint = () => {
    if (printed || w.closed) return;
    printed = true;
    setTimeout(() => {
      w.focus();
      w.print();
    }, 300);
  };
  const waitForFonts = () => {
    const ready = w.document.fonts && w.document.fonts.ready;
    const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
    Promise.race([ready || Promise.resolve(), timeout]).then(doPrint);
  };

  if (w.document.readyState === 'complete') waitForFonts();
  else w.addEventListener('load', waitForFonts);
  setTimeout(doPrint, 6000);
}

const withPrefix = (val, prefix, altPrefixes = []) => {
  const s = String(val || '').trim();
  if (!s) return '';
  if ([prefix, ...altPrefixes].some((p) => s.startsWith(p))) return s;
  return `${prefix}${s}`;
};

export const formatStudentAddress = (v, c, d, p, communeLabel = 'ឃុំ') => {
  const parts = [
    withPrefix(v, 'ភូមិ'),
    withPrefix(c, communeLabel, ['ឃុំ', 'សង្កាត់']),
    withPrefix(d, 'ស្រុក', ['ខណ្ឌ', 'ក្រុង']),
    withPrefix(p, 'ខេត្ត', ['រាជធានី']),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : '-';
};

/**
 * Main export function: exports student list to PDF (A4 Landscape)
 */
export function exportStudentsPdf({
  students = [],
  filterClass = 'ALL',
  academicYear = '២០២៥ - ២០២៦',
  schoolName = '',
  department = 'មន្ទីរអប់រំ យុវជន និងកីឡា ខេត្តតាកែវ'
}) {
  if (!students || students.length === 0) {
    alert('មិនមានទិន្នន័យសិស្សសម្រាប់បោះពុម្ពទេ!');
    return;
  }

  const finalSchoolName = schoolName || getCachedSchoolName() || 'វិទ្យាល័យអង្គរកា';
  const schoolPrefix = finalSchoolName.startsWith('វិទ្យាល័យ')
    ? 'វិ.' + finalSchoolName.replace(/^វិទ្យាល័យ\s*/, '')
    : finalSchoolName.startsWith('អនុវិទ្យាល័យ')
      ? 'អ.' + finalSchoolName.replace(/^អនុវិទ្យាល័យ\s*/, '')
      : finalSchoolName;

  const today = new Date();
  const currentDay = toKhmerNum(today.getDate().toString().padStart(2, '0'));
  const currentMonth = KH_MONTHS[today.getMonth()];
  const currentYear = toKhmerNum(today.getFullYear());
  const lunarDateStr = getKhmerLunarDateString(today);

  const total = students.length;
  const femaleCount = students.filter((s) => s.gender === 'F' || s.gender === 'ស្រី').length;

  const titleText = filterClass && filterClass !== 'ALL'
    ? `បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ${toKhmerNum(filterClass)}`
    : 'បញ្ជីរាយនាមសិស្ស';

  const subtitleText = `ឆ្នាំសិក្សា ${academicYear} | សរុបចំនួន៖ ${toKhmerNum(total)} នាក់ (ស្រី ${toKhmerNum(femaleCount)} នាក់)`;

  const rowsHtml = students
    .map((s, idx) => {
      const isFemale = s.gender === 'F' || s.gender === 'ស្រី';
      const genderStr = isFemale ? 'ស្រី' : 'ប្រុស';
      const statusStr = s.status === 'active' || !s.status ? 'កំពុងសិក្សា' : s.status === 'suspended' ? 'ផ្អាកការសិក្សា' : (s.status === 'dropped' || s.status === 'dropout') ? 'ឈប់រៀន' : 'ប្តូរសាលា';
      const pobStr = formatStudentAddress(s.pobVillage, s.pobCommune, s.pobDistrict, s.pobProvince, 'ឃុំ/សង្កាត់');
      const currentAddrStr = formatStudentAddress(s.village, s.commune, s.district, s.province, 'ឃុំ');

      return `
      <tr>
        <td class="text-center">${toKhmerNum(idx + 1)}</td>
        <td class="text-center" style="font-weight: bold;">${esc(s.id || s.studentId || '')}</td>
        <td class="text-left" style="font-weight: bold; padding-left: 3px;">${esc(s.name || '')}</td>
        <td class="text-center">${genderStr}</td>
        <td class="text-center" style="font-weight: bold;">${toKhmerNum(s.class || s.className || '')}</td>
        <td class="text-center">${toKhmerNum(s.dob || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(pobStr)}</td>
        <td class="text-center">${toKhmerNum(s.phone || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(s.fatherName || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(s.fatherJob || '-')}</td>
        <td class="text-center">${toKhmerNum(s.fatherPhone || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(s.motherName || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(s.motherJob || '-')}</td>
        <td class="text-center">${toKhmerNum(s.motherPhone || '-')}</td>
        <td class="text-left" style="padding-left: 3px;">${esc(currentAddrStr)}</td>
        <td class="text-center">${statusStr}</td>
      </tr>
    `;
    })
    .join('');

  const bodyHtml = `
    <!-- Top Kingdom Block (Centered) -->
    <div class="kingdom">
      <div class="muol" style="font-size: 11.5pt;">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="muol" style="font-size: 10.5pt;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="ornament-tacteing">3</div>
    </div>

    <!-- Organization Header (Moved down below Kingdom) -->
    <div class="org-header">
      <div class="muol" style="font-size: 10pt;">ក្រសួងអប់រំ យុវជន និងកីឡា</div>
      <div class="muol" style="font-size: 10pt;">${esc(department)}</div>
      <div class="muol" style="font-size: 10pt;">${esc(finalSchoolName)}</div>
      <div class="org-rule"></div>
    </div>

    <!-- Title & Subtitle -->
    <div class="doc-title muol">${esc(titleText)}</div>
    <div class="doc-subtitle">${esc(subtitleText)}</div>

    <!-- Data Table -->
    <table class="data-table">
      <thead>
        <tr>
          <th rowspan="2" style="width: 2.5%;">ល.រ</th>
          <th rowspan="2" style="width: 5%;">អត្តលេខ</th>
          <th rowspan="2" style="width: 9%;">គោត្តនាម - នាម</th>
          <th rowspan="2" style="width: 3%;">ភេទ</th>
          <th rowspan="2" style="width: 3%;">ថ្នាក់</th>
          <th rowspan="2" style="width: 6%;">ថ្ងៃកំណើត</th>
          <th rowspan="2" style="width: 11%; background-color: #d9d9d9;">ទីកន្លែងកំណើត</th>
          <th rowspan="2" style="width: 6.5%;">លេខទូរស័ព្ទ</th>
          <th colspan="2" style="background-color: #f8cbad;">ឪពុក</th>
          <th rowspan="2" style="width: 6.5%; background-color: #f8cbad;">លេខទូរស័ព្ទ</th>
          <th colspan="2" style="background-color: #f8cbad;">ម្តាយ</th>
          <th rowspan="2" style="width: 6.5%; background-color: #f8cbad;">លេខទូរស័ព្ទ</th>
          <th rowspan="2" style="width: 11%;">ទីលំនៅបច្ចុប្បន្ន</th>
          <th rowspan="2" style="width: 4%;">ស្ថានភាព</th>
        </tr>
        <tr>
          <th style="width: 7.5%; background-color: #f8cbad;">គោត្តនាម និងនាម</th>
          <th style="width: 5.5%; background-color: #f8cbad;">មុខរបរ</th>
          <th style="width: 7.5%; background-color: #f8cbad;">គោត្តនាម និងនាម</th>
          <th style="width: 5.5%; background-color: #f8cbad;">មុខរបរ</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <!-- Footer Signatures -->
    <table class="footer-sign-table">
      <tr>
        <td style="width: 45%;">
          <br />
          <div class="muol">បានឃើញ និងឯកភាព</div>
          <div class="muol">នាយក${esc(finalSchoolName)}</div>
          <div class="sig-space"></div>
        </td>
        <td style="width: 10%;"></td>
        <td style="width: 45%;">
          <div>${esc(lunarDateStr)}</div>
          <div>${esc(schoolPrefix)} ថ្ងៃទី ${currentDay} ខែ ${currentMonth} ឆ្នាំ ${currentYear}</div>
          <div class="muol" style="margin-top: 2px;">អ្នករៀបចំបញ្ជី</div>
          <div class="sig-space"></div>
        </td>
      </tr>
    </table>
  `;

  const filename = `${titleText}_${finalSchoolName}_${new Date().toISOString().split('T')[0]}`;
  printDocument({ title: filename, body: bodyHtml });
}

