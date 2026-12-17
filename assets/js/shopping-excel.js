// An XLSX is a ZIP of XML parts. Store the small shopping list without compression.

export function packShoppingWorkbook(parts) {
  const encoder = new TextEncoder();
  const records = [];
  const directory = [];
  let position = 0;
  let directorySize = 0;

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  for (const [name, xml] of Object.entries(parts)) {
    const path = encoder.encode(name);
    const data = encoder.encode(xml);
    const checksum = crc32(data);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true); // ZIP date for 1980-01-01.
    header.setUint32(14, checksum, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, path.length, true);
    records.push(header.buffer, path, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, 33, true);
    entry.setUint32(16, checksum, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, path.length, true);
    entry.setUint32(42, position, true);
    directory.push(entry.buffer, path);
    directorySize += entry.byteLength + path.length;
    position += header.byteLength + path.length + data.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  const count = Object.keys(parts).length;
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, position, true);
  return new Blob([...records, ...directory, end.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

export function buildVittaShoppingWorkbook(sections, dateLabel, people = 1) {
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const documentRels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const escapeXml = value => String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function cell(ref, value, style = 0) {
    // inlineStr preserves user-entered product names, including leading equals signs.
    const text = escapeXml(value).replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_');
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
  }

  const columns = ['Categoría', 'Producto', 'Cantidad a comprar', 'Cantidad a usar', 'Estado', 'Enlace de compra'];
  const headerCells = columns.map((label, i) => cell(String.fromCharCode(65 + i) + '3', label, 2));
  const rows = [
    `<row r="1" ht="30" customHeight="1">${cell('A1', 'VITTA · Lista de compras semanal', 1)}</row>`,
    `<row r="2" ht="22" customHeight="1">${cell('A2', `7 días · ${people} ${people === 1 ? 'persona' : 'personas'} · ${dateLabel}`)}</row>`,
    `<row r="3" ht="24" customHeight="1">${headerCells.join('')}</row>`
  ];
  const links = [];
  const relationships = [];
  for (const section of sections) {
    for (const item of section.items) {
      const row = rows.length + 1;
      const cells = [
        cell('A' + row, section.title),
        cell('B' + row, item.name),
        cell('C' + row, item.quantity || '—'),
        cell('D' + row, item.planned),
        cell('E' + row, item.checked ? 'Comprado' : 'Pendiente')
      ];
      if (/^https?:\/\//i.test(item.url)) {
        const ref = 'F' + row;
        const id = 'rId' + (links.length + 1);
        cells.push(cell(ref, item.linkLabel || 'Ver en Lider.cl', 3));
        links.push(`<hyperlink ref="${ref}" r:id="${id}"/>`);
        relationships.push(`<Relationship Id="${id}" Type="${documentRels}/hyperlink" Target="${escapeXml(item.url)}" TargetMode="External"/>`);
      }
      rows.push(`<row r="${row}">${cells.join('')}</row>`);
    }
  }

  const parts = {
    '[Content_Types].xml': xmlHeader + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${types}worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${types}styles+xml"/>
    </Types>`,
    '_rels/.rels': xmlHeader + `<Relationships xmlns="${packageRels}">
      <Relationship Id="rId1" Type="${documentRels}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`,
    'xl/workbook.xml': xmlHeader + `<workbook xmlns="${spreadsheet}" xmlns:r="${documentRels}">
      <sheets><sheet name="Compras semanales" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`,
    'xl/_rels/workbook.xml.rels': xmlHeader + `<Relationships xmlns="${packageRels}">
      <Relationship Id="rId1" Type="${documentRels}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${documentRels}/styles" Target="styles.xml"/>
    </Relationships>`,
    'xl/styles.xml': xmlHeader + `<styleSheet xmlns="${spreadsheet}">
      <fonts count="4">
        <font><sz val="11"/><name val="Aptos"/></font>
        <font><b/><sz val="17"/><color rgb="FF065F46"/><name val="Aptos"/></font>
        <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font>
        <font><u/><sz val="11"/><color rgb="FF047857"/><name val="Aptos"/></font>
      </fonts>
      <fills count="3">
        <fill><patternFill patternType="none"/></fill>
        <fill><patternFill patternType="gray125"/></fill>
        <fill><patternFill patternType="solid"><fgColor rgb="FF065F46"/><bgColor indexed="64"/></patternFill></fill>
      </fills>
      <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="4">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
        <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
        <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
        <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
      </cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    </styleSheet>`,
    'xl/worksheets/sheet1.xml': xmlHeader + `<worksheet xmlns="${spreadsheet}" xmlns:r="${documentRels}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>
        <col min="1" max="1" width="32" customWidth="1"/><col min="2" max="2" width="56" customWidth="1"/>
        <col min="3" max="4" width="22" customWidth="1"/><col min="5" max="5" width="16" customWidth="1"/>
        <col min="6" max="6" width="27" customWidth="1"/>
      </cols>
      <sheetData>${rows.join('')}</sheetData>
      <autoFilter ref="A3:F${rows.length}"/>
      <mergeCells count="2"><mergeCell ref="A1:F1"/><mergeCell ref="A2:F2"/></mergeCells>
      ${links.length ? '<hyperlinks>' + links.join('') + '</hyperlinks>' : ''}
    </worksheet>`
  };
  if (links.length) {
    parts['xl/worksheets/_rels/sheet1.xml.rels'] = xmlHeader + `<Relationships xmlns="${packageRels}">${relationships.join('')}</Relationships>`;
  }
  return packShoppingWorkbook(parts);
}
