/* ============================================================================
   LABORATORIO GAUSSIANO — js/data/export.js
   Exportación reproducible: CSV (compatible con Excel en español o formato
   internacional), JSON, libro Excel .xlsx (generado íntegramente en el navegador,
   sin bibliotecas externas: ZIP sin compresión + hojas XML), SVG vectorial y PNG.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});

  /* ---------------- CSV ---------------- */
  const csvOpts = { sep: ';', decimal: ',', bom: true };   // por defecto: Excel en español
  function csvFormat(opts) { Object.assign(csvOpts, opts); }
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') { if (!isFinite(v)) return v > 0 ? '∞' : '-∞'; return csvOpts.decimal === ',' ? String(v).replace('.', ',') : String(v); }
    if (typeof v === 'boolean') return v ? 'VERDADERO' : 'FALSO';
    const s = String(v);
    return /[";\n,\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /** rows: array de objetos; cols: [{key, label}] o lista de claves. */
  function toCSV(rows, cols) {
    cols = cols.map(c => typeof c === 'string' ? { key: c, label: c } : c);
    const lines = [cols.map(c => csvCell(c.label)).join(csvOpts.sep)];
    for (const r of rows) lines.push(cols.map(c => csvCell(r[c.key])).join(csvOpts.sep));
    return (csvOpts.bom ? '﻿' : '') + lines.join('\r\n');
  }

  /* ---------------- descarga ---------------- */
  function download(name, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    if (LG.ui && LG.ui.toast) LG.ui.toast('Exportado: ' + name, 'ok');
  }
  function downloadCSV(name, rows, cols) { download(name, toCSV(rows, cols), 'text/csv;charset=utf-8'); }
  function downloadJSON(name, obj) { download(name, JSON.stringify(obj, null, 1), 'application/json'); }
  function downloadSVG(name, svgText) { download(name, svgText, 'image/svg+xml'); }

  /** Rasteriza un SVG (texto) a PNG con factor de escala y lo descarga. */
  function downloadPNG(name, svgText, scale) {
    return new Promise((resolve, reject) => {
      const m = svgText.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
      const w = m ? +m[1] : 1000, h = m ? +m[2] : 800;
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        const ctx = c.getContext('2d'); ctx.scale(scale, scale); ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(b => { if (!b) return reject(new Error('No se pudo generar el PNG')); download(name, b, 'image/png'); resolve(); }, 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('El navegador no pudo rasterizar el SVG')); };
      img.src = url;
    });
  }

  /* ---------------- XLSX (ZIP sin compresión) ---------------- */
  const CRC_TABLE = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; } return t; })();
  function crc32(bytes) { let c = -1; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  function zipStore(files) {        // files: [{name, data: Uint8Array}]
    const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
    const dosTime = 0x0000, dosDate = ((new Date().getFullYear() - 1980) << 9) | ((new Date().getMonth() + 1) << 5) | new Date().getDate();
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    let cdSize = 0; for (const c of central) cdSize += c.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetXML(rows, cols) {
    cols = cols.map(c => typeof c === 'string' ? { key: c, label: c } : c);
    const out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'];
    for (let c = 0; c < cols.length; c++) out.push(`<col min="${c + 1}" max="${c + 1}" width="${Math.min(40, Math.max(10, String(cols[c].label).length + 4))}" customWidth="1"/>`);
    out.push('</cols><sheetData>');
    out.push('<row r="1">' + cols.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="1"><is><t>${xmlEsc(c.label)}</t></is></c>`).join('') + '</row>');
    rows.forEach((r, ri) => {
      const cells = [];
      cols.forEach((c, ci) => {
        const v = r[c.key], ref = colName(ci) + (ri + 2);
        if (v === null || v === undefined || v === '') return;
        if (typeof v === 'number' && isFinite(v)) cells.push(`<c r="${ref}"><v>${v}</v></c>`);
        else if (typeof v === 'boolean') cells.push(`<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`);
        else cells.push(`<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(typeof v === 'number' ? (v > 0 ? '∞' : '−∞') : v)}</t></is></c>`);
      });
      out.push(`<row r="${ri + 2}">${cells.join('')}</row>`);
    });
    out.push('</sheetData></worksheet>');
    return out.join('');
  }
  /** sheets: [{name, rows, cols}] → Blob .xlsx */
  function buildXLSX(sheets) {
    const enc = new TextEncoder(), files = [];
    const names = sheets.map((s, i) => xmlEsc((s.name || 'Hoja' + (i + 1)).replace(/[\\/*?:\[\]]/g, '_').slice(0, 31)));
    files.push({ name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>') });
    files.push({ name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
    files.push({ name: 'xl/workbook.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${names[i]}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>') });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) });
    files.push({ name: 'xl/styles.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCEBE9"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') });
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXML(s.rows, s.cols)) }));
    return zipStore(files);
  }
  function downloadXLSX(name, sheets) { download(name, buildXLSX(sheets)); }

  LG.exportar = { csvFormat, csvOpts, toCSV, download, downloadCSV, downloadJSON, downloadSVG, downloadPNG, buildXLSX, downloadXLSX };
})(typeof globalThis !== 'undefined' ? globalThis : this);
