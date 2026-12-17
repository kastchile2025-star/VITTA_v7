export function buildVittaShoppingDocument(sections, dateLabel, people = 1) {
  const {
    AlignmentType, BorderStyle, CheckBox, Document, ExternalHyperlink, LineRuleType, Packer, Paragraph,
    ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun,
    VerticalAlignTable, WidthType
  } = window.docx; // Loaded on demand by app.js (loadDocxLibrary).

  const page = { width: 11906, height: 16838 };
  const margin = { top: 790, right: 1050, bottom: 800, left: 1050 };
  const columnWidths = [500, 7506, 1800];
  const green = '065F46';
  const teal = '0D9488';
  const text = '0F172A';
  const muted = '475569';
  const mint = 'ECFDF5';
  const separator = 'E2E8F0';
  const noBorder = { style: BorderStyle.NONE };
  const rowSpacing = { before: 0, after: 0, line: 250, lineRule: LineRuleType.EXACT };

  function paragraph(value, run = {}, options = {}) {
    return new Paragraph({
      ...options,
      children: [new TextRun({ text: value, ...run })]
    });
  }

  function cell(content, column, fill) {
    return new TableCell({
      width: { size: columnWidths[column], type: WidthType.DXA },
      verticalAlign: VerticalAlignTable.CENTER,
      ...(fill && { shading: { fill, type: ShadingType.CLEAR } }),
      children: Array.isArray(content) ? content : [content]
    });
  }

  function sectionTable({ title, items }) {
    const header = { size: 21, bold: true, color: green };
    const headerStyle = { spacing: rowSpacing, keepNext: true };
    const headerRow = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        cell(paragraph('', header, headerStyle), 0, mint),
        cell(paragraph(title, header, headerStyle), 1, mint),
        cell(paragraph('Cantidad', header, { ...headerStyle, alignment: AlignmentType.RIGHT }), 2, mint)
      ]
    });
    const itemRows = items.map(({ name, quantity, planned, checked, url }) => {
      const symbolFont = 'Segoe UI Symbol';
      const checkbox = new CheckBox({
        alias: name,
        checked,
        checkedState: { value: '2611', font: symbolFont },
        uncheckedState: { value: '2610', font: symbolFont }
      });
      const product = url
        ? new ExternalHyperlink({
            link: url,
            children: [new TextRun({ text: name, color: green, underline: {} })]
          })
        : new TextRun(name);
      const quantityStyle = { spacing: rowSpacing, alignment: AlignmentType.RIGHT };
      const amounts = [paragraph(quantity || '—', { bold: !!quantity, color: muted }, quantityStyle)];
      if (planned) amounts.push(paragraph(`Usar ${planned}`, { size: 18, color: muted }, quantityStyle));
      return new TableRow({
        cantSplit: true,
        children: [
          cell(new Paragraph({ spacing: rowSpacing, alignment: AlignmentType.CENTER, children: [checkbox] }), 0),
          cell(new Paragraph({ spacing: rowSpacing, children: [product] }), 1),
          cell(amounts, 2)
        ]
      });
    });
    return new Table({
      layout: TableLayoutType.FIXED,
      width: { size: page.width - margin.left - margin.right, type: WidthType.DXA },
      columnWidths,
      margins: { top: 22, bottom: 22, left: 110, right: 110 },
      borders: {
        top: noBorder, bottom: noBorder, left: noBorder, right: noBorder,
        insideVertical: noBorder,
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: separator }
      },
      rows: [headerRow, ...itemRows]
    });
  }

  const sectionContent = sections.flatMap(section => [
    paragraph('', { size: 8 }, { spacing: { line: 100 }, keepNext: true }),
    sectionTable(section)
  ]);
  const word = new Document({
    creator: 'VITTA',
    title: 'Lista de compras semanal VITTA',
    styles: {
      default: {
        document: {
          run: { font: 'Aptos', size: 21, color: text, language: { value: 'es-CL' } },
          paragraph: { spacing: { after: 0, before: 0, line: 240 } }
        }
      }
    },
    sections: [{
      properties: { page: { size: page, margin } },
      children: [
        paragraph('VITTA', { color: green, size: 32, bold: true, characterSpacing: 45 }, {
          border: { top: { style: BorderStyle.SINGLE, color: teal, size: 18, space: 8 } },
          spacing: { after: 95 },
          keepNext: true
        }),
        paragraph('Lista de compras semanal', { size: 50, bold: true }, {
          spacing: { after: 75 },
          keepNext: true
        }),
        paragraph(`7 días · ${people} ${people === 1 ? 'persona' : 'personas'} · ${dateLabel}`, { color: muted, size: 20 }, {
          spacing: { after: 100 },
          keepNext: true
        }),
        ...sectionContent,
        paragraph('Las cantidades indicadas como cocidas corresponden al alimento listo para usar.', {
          size: 18, color: muted
        }, { spacing: { before: 145 } })
      ]
    }]
  });

  return Packer.toBlob(word);
}
