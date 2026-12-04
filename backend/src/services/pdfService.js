import {
  PDFArray,
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFSignature,
  PDFString,
  PDFTextField,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import { ApiError } from '../utils/ApiError.js';

function decodePdfText(obj) {
  if (!obj) return '';
  if (obj instanceof PDFString || obj instanceof PDFHexString) {
    return obj.decodeText();
  }
  return '';
}

function humanizeFieldName(name) {
  return String(name || '')
    .replace(/\[[0-9]+\]/g, '')
    .replace(/[._-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDateFieldHeuristic(fieldName, tooltip, fieldDict) {
  const combined = `${fieldName} ${tooltip}`.toLowerCase();
  if (
    /\b(date|dob|birth|signed_on|signing_date|effective_date|expiry|expiration|start_date|end_date|due_date)\b/i.test(
      combined
    )
  ) {
    return true;
  }

  try {
    const aa = fieldDict.lookup(PDFName.of('AA'));
    if (aa instanceof PDFDict) {
      const fAction = aa.lookup(PDFName.of('F'));
      if (fAction instanceof PDFDict) {
        const js = decodePdfText(fAction.lookup(PDFName.of('JS')));
        if (/AFDate/i.test(js)) return true;
      }
    }
  } catch {
    // Ignore optional AA parsing errors
  }

  return false;
}

function extractWidgetExportValue(widget, fallbackIndex) {
  try {
    const onVal = widget.getOnValue?.();
    if (onVal) {
      return onVal.decodeText();
    }
    const ap = widget.dict.lookup(PDFName.of('AP'));
    if (ap instanceof PDFDict) {
      const normal = ap.lookup(PDFName.of('N'));
      if (normal instanceof PDFDict) {
        for (const [key] of normal.entries()) {
          const decoded = key.decodeText();
          if (decoded && decoded !== 'Off') {
            return decoded;
          }
        }
      }
    }
  } catch {
    // fallback below
  }
  return `Option_${fallbackIndex + 1}`;
}

function buildPageLookup(pdfDoc) {
  const pages = pdfDoc.getPages();
  const pageRefMap = new Map();
  const annotRefMap = new Map();
  const annotDictMap = new Map();

  pages.forEach((page, index) => {
    const pageNumber = index + 1;
    if (page.ref) {
      pageRefMap.set(page.ref.toString(), pageNumber);
    }
    const annots = page.node.Annots();
    if (annots instanceof PDFArray) {
      for (let i = 0; i < annots.size(); i += 1) {
        const entry = annots.get(i);
        if (entry instanceof PDFRef) {
          annotRefMap.set(entry.toString(), pageNumber);
          const resolved = pdfDoc.context.lookup(entry);
          if (resolved) annotDictMap.set(resolved, pageNumber);
        } else if (entry) {
          annotDictMap.set(entry, pageNumber);
        }
      }
    }
  });

  return function resolveWidgetPage(widget) {
    if (annotDictMap.has(widget.dict)) {
      return annotDictMap.get(widget.dict);
    }
    const pRef = widget.P?.();
    if (pRef instanceof PDFRef && pageRefMap.has(pRef.toString())) {
      return pageRefMap.get(pRef.toString());
    }
    const foundRef = pdfDoc.context.getObjectRef(widget.dict);
    if (foundRef && annotRefMap.has(foundRef.toString())) {
      return annotRefMap.get(foundRef.toString());
    }
    return 1;
  };
}

async function loadPdfDocumentResilient(buffer) {
  try {
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
    return { pdfDoc, hadEncryptionBypass: false };
  } catch (err) {
    const msg = String(err?.message || '');
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      try {
        const pdfDoc = await PDFDocument.load(buffer, {
          ignoreEncryption: true,
          throwOnInvalidObject: false,
        });
        if (pdfDoc.getPages().length > 0) {
          return { pdfDoc, hadEncryptionBypass: true };
        }
      } catch {
        // Fall through to clean user error
      }
      throw new ApiError(
        400,
        'This PDF is password-locked and cannot be opened without its open password. Please upload an unlocked PDF.'
      );
    }
    throw new ApiError(400, `Unable to parse PDF document: ${msg || 'Invalid PDF structure'}`);
  }
}

export async function inspectPdfBuffer(buffer) {
  const { pdfDoc, hadEncryptionBypass } = await loadPdfDocumentResilient(buffer);

  const pages = pdfDoc.getPages();
  if (!pages.length) {
    throw new ApiError(400, 'PDF document contains no pages.');
  }

  const pageSizes = pages.map((page, index) => {
    const { width, height } = page.getSize();
    const rotation = page.getRotation()?.angle || 0;
    return {
      pageNumber: index + 1,
      width,
      height,
      rotation,
    };
  });

  let hasAcroForm = false;
  let hasXFA = false;
  try {
    const acroFormDict = pdfDoc.catalog.lookup(PDFName.of('AcroForm'));
    if (acroFormDict instanceof PDFDict) {
      hasAcroForm = true;
      if (acroFormDict.has(PDFName.of('XFA'))) {
        hasXFA = true;
      }
    }
  } catch {
    // No AcroForm catalog entry
  }

  const resolveWidgetPage = buildPageLookup(pdfDoc);
  const extractedFields = [];
  const fieldTypeCounts = {
    text: 0,
    date: 0,
    checkbox: 0,
    radio: 0,
    dropdown: 0,
    signature: 0,
  };

  if (hasAcroForm) {
    const form = pdfDoc.getForm();
    const rawFields = form.getFields();

    for (const field of rawFields) {
      let fieldName = '';
      let dict;
      try {
        fieldName = field.getName();
        dict = field.acroField.dict;
      } catch {
        continue;
      }
      const rawWidgets = field.acroField.getWidgets();
      let tooltip = decodePdfText(dict.lookup(PDFName.of('TU')));
      if (!tooltip && rawWidgets.length > 0) {
        try {
          tooltip = decodePdfText(rawWidgets[0].dict.lookup(PDFName.of('TU')));
        } catch {
          // ignore
        }
      }
      const fieldLabel = tooltip || humanizeFieldName(fieldName) || fieldName;
      const isReadOnly = Boolean(field.isReadOnly?.());
      const isRequired = Boolean(field.isRequired?.());

      let fieldType = null;
      let nativePdfType = field.constructor?.name || 'PDFField';
      let options = [];
      let defaultValue = null;
      let isMultiline = false;
      let maxLength = null;

      if (field instanceof PDFTextField) {
        nativePdfType = 'PDFTextField';
        const isDate = detectDateFieldHeuristic(fieldName, tooltip, dict);
        fieldType = isDate ? 'date' : 'text';
        isMultiline = Boolean(field.isMultiline?.());
        maxLength = field.getMaxLength?.() ?? null;
        defaultValue = field.getText?.() ?? '';
      } else if (field instanceof PDFCheckBox) {
        nativePdfType = 'PDFCheckBox';
        fieldType = 'checkbox';
        defaultValue = Boolean(field.isChecked?.());
      } else if (field instanceof PDFRadioGroup) {
        nativePdfType = 'PDFRadioGroup';
        fieldType = 'radio';
        options = field.getOptions?.() || [];
        defaultValue = field.getSelected?.() ?? '';
      } else if (field instanceof PDFDropdown) {
        nativePdfType = 'PDFDropdown';
        fieldType = 'dropdown';
        options = field.getOptions?.() || [];
        const selected = field.getSelected?.() || [];
        defaultValue = selected[0] ?? '';
      } else if (field instanceof PDFOptionList) {
        nativePdfType = 'PDFOptionList';
        fieldType = 'dropdown';
        options = field.getOptions?.() || [];
        const selected = field.getSelected?.() || [];
        defaultValue = selected[0] ?? '';
      } else if (field instanceof PDFSignature) {
        nativePdfType = 'PDFSignature';
        fieldType = 'signature';
        defaultValue = null;
      } else if (field instanceof PDFButton) {
        // Only treat non-signature push buttons as signature if explicitly named so; skip utility buttons (Print/Reset)
        if (/sig(nature)?/i.test(fieldName) || /sig(nature)?/i.test(tooltip)) {
          nativePdfType = 'PDFButtonSignature';
          fieldType = 'signature';
          defaultValue = null;
        } else {
          continue;
        }
      } else {
        continue;
      }

      const widgets = [];
      for (let wIdx = 0; wIdx < rawWidgets.length; wIdx += 1) {
        const widget = rawWidgets[wIdx];
        try {
          const rect = widget.getRectangle();
          const pageNumber = resolveWidgetPage(widget);
          let exportValue = '';
          if (fieldType === 'radio') {
            exportValue = options[wIdx] || extractWidgetExportValue(widget, wIdx);
          } else if (fieldType === 'checkbox') {
            exportValue = extractWidgetExportValue(widget, wIdx);
          }
          widgets.push({
            pageNumber,
            rect: {
              x: Number(rect.x.toFixed(2)),
              y: Number(rect.y.toFixed(2)),
              width: Number(rect.width.toFixed(2)),
              height: Number(rect.height.toFixed(2)),
            },
            exportValue,
          });
        } catch {
          // Skip malformed widget dictionary
        }
      }

      if (!widgets.length) continue;

      fieldTypeCounts[fieldType] += 1;
      extractedFields.push({
        fieldName,
        fieldLabel,
        fieldType,
        nativePdfType,
        pageNumber: widgets[0].pageNumber,
        widgets,
        options,
        defaultValue,
        isReadOnly,
        isRequired,
        isMultiline,
        maxLength,
      });
    }
  }

  extractedFields.sort((a, b) => {
    if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
    const ay = a.widgets[0]?.rect?.y ?? 0;
    const by = b.widgets[0]?.rect?.y ?? 0;
    if (Math.abs(ay - by) > 4) return by - ay;
    return (a.widgets[0]?.rect?.x ?? 0) - (b.widgets[0]?.rect?.x ?? 0);
  });

  extractedFields.forEach((f, idx) => {
    f.sortOrder = idx;
  });

  const detectedFieldCount = extractedFields.length;
  const isEditableAcroForm = detectedFieldCount > 0;
  const editabilityWarnings = [];
  let editabilityStatus = 'editable_acroform';

  if (hasXFA && detectedFieldCount === 0) {
    editabilityStatus = 'xfa_unsupported';
    editabilityWarnings.push(
      'This PDF contains a dynamic XFA form without standard AcroForm fields. Please export/save as a standard AcroForm PDF or enable optional overlay entry.'
    );
  } else if (detectedFieldCount === 0) {
    editabilityStatus = 'non_editable_flat';
    editabilityWarnings.push(
      'No native editable AcroForm fields were detected in this PDF (it may be a scanned or flattened document). To collect structured form data, upload an editable AcroForm PDF or enable optional overlay annotation mode.'
    );
  } else if (hasXFA) {
    editabilityWarnings.push(
      'Hybrid XFA/AcroForm detected. Standard AcroForm fields were extracted and remain editable.'
    );
  }

  if (hadEncryptionBypass) {
    editabilityWarnings.push(
      'This PDF carried owner-permission encryption flags and was unlocked for workflow use.'
    );
  }

  return {
    pageCount: pages.length,
    pageSizes,
    hasAcroForm,
    isEditableAcroForm,
    hasXFA,
    editabilityStatus,
    editabilityWarnings,
    detectedFieldCount,
    fieldTypeCounts,
    fields: extractedFields,
  };
}

function parseHexColor(hex = '#0f172a') {
  const cleaned = String(hex).replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(0.06, 0.09, 0.16);
}

async function embedSignatureImageIntoRect(pdfDoc, page, rect, dataUrl) {
  const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(String(dataUrl || '').trim());
  if (!match) return false;
  const format = match[1].toLowerCase();
  const bytes = Buffer.from(match[2], 'base64');

  const image =
    format === 'png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

  const imgDims = image.scale(1);
  const pad = Math.min(2, rect.width * 0.04, rect.height * 0.04);
  const availW = Math.max(1, rect.width - pad * 2);
  const availH = Math.max(1, rect.height - pad * 2);
  const scale = Math.min(availW / imgDims.width, availH / imgDims.height);
  const drawW = imgDims.width * scale;
  const drawH = imgDims.height * scale;
  const drawX = rect.x + (rect.width - drawW) / 2;
  const drawY = rect.y + (rect.height - drawH) / 2;

  page.drawImage(image, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });
  return true;
}

function removeSignatureWidgetsOnFlatten(pdfDoc, field) {
  try {
    const fieldRef = pdfDoc.context.getObjectRef(field.acroField.dict);
    const widgets = field.acroField.getWidgets();
    const pages = pdfDoc.getPages();
    for (const widget of widgets) {
      const widgetRef = pdfDoc.context.getObjectRef(widget.dict);
      for (const page of pages) {
        const annots = page.node.Annots();
        if (!(annots instanceof PDFArray)) continue;
        for (let i = annots.size() - 1; i >= 0; i -= 1) {
          const entry = annots.get(i);
          if (
            (widgetRef && entry instanceof PDFRef && entry.toString() === widgetRef.toString()) ||
            entry === widget.dict
          ) {
            annots.remove(i);
          }
        }
      }
    }

    const acroForm = pdfDoc.catalog.lookup(PDFName.of('AcroForm'));
    if (acroForm instanceof PDFDict) {
      const fieldsArr = acroForm.lookup(PDFName.of('Fields'));
      if (fieldsArr instanceof PDFArray) {
        for (let i = fieldsArr.size() - 1; i >= 0; i -= 1) {
          const entry = fieldsArr.get(i);
          if (
            (fieldRef && entry instanceof PDFRef && entry.toString() === fieldRef.toString()) ||
            entry === field.acroField.dict
          ) {
            fieldsArr.remove(i);
          }
        }
      }
    }
  } catch {
    // Non-fatal fallback
  }
}

export async function generateUpdatedPdfBuffer(
  originalPdfBuffer,
  { masterFields = [], fieldValues = {}, overlayElements = [], flatten = false } = {}
) {
  const { pdfDoc } = await loadPdfDocumentResilient(originalPdfBuffer);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  let hasAcroForm = false;
  try {
    const acro = pdfDoc.catalog.lookup(PDFName.of('AcroForm'));
    hasAcroForm = acro instanceof PDFDict;
  } catch {
    hasAcroForm = false;
  }

  const signatureFieldsToClean = [];

  if (hasAcroForm) {
    const form = pdfDoc.getForm();
    const fieldMap = new Map();
    for (const f of form.getFields()) {
      try {
        fieldMap.set(f.getName(), f);
        if (f instanceof PDFSignature || f instanceof PDFButton) {
          signatureFieldsToClean.push(f);
        }
      } catch {
        // ignore malformed field
      }
    }

    for (const fieldDef of masterFields) {
      const fieldName = fieldDef.fieldName;
      if (!Object.prototype.hasOwnProperty.call(fieldValues, fieldName)) continue;

      const pdfField = fieldMap.get(fieldName);
      if (!pdfField) continue;

      const rawVal = fieldValues[fieldName];

      try {
        if (pdfField instanceof PDFTextField) {
          let strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
          const maxLen = pdfField.getMaxLength?.();
          if (maxLen && strVal.length > maxLen) {
            strVal = strVal.slice(0, maxLen);
          }
          pdfField.setText(strVal);
          try {
            pdfField.updateAppearances(helvetica);
          } catch {
            // Keep value even if custom appearance update is skipped
          }
        } else if (pdfField instanceof PDFCheckBox) {
          const checked =
            rawVal === true ||
            rawVal === 'true' ||
            rawVal === 'Yes' ||
            rawVal === 'On' ||
            rawVal === '1' ||
            rawVal === 1;
          if (checked) {
            pdfField.check();
          } else {
            pdfField.uncheck();
          }
        } else if (pdfField instanceof PDFRadioGroup) {
          const valStr = rawVal === null || rawVal === undefined ? '' : String(rawVal);
          const validOptions = pdfField.getOptions?.() || [];
          if (valStr && validOptions.includes(valStr)) {
            pdfField.select(valStr);
          } else if (valStr) {
            const widgets = pdfField.acroField.getWidgets();
            const matchIdx = widgets.findIndex((w) => {
              try {
                return w.getOnValue()?.decodeText() === valStr;
              } catch {
                return false;
              }
            });
            if (matchIdx >= 0 && validOptions[matchIdx]) {
              pdfField.select(validOptions[matchIdx]);
            } else {
              pdfField.clear();
            }
          } else {
            pdfField.clear();
          }
        } else if (pdfField instanceof PDFDropdown || pdfField instanceof PDFOptionList) {
          const validOptions = pdfField.getOptions?.() || [];
          if (Array.isArray(rawVal)) {
            const filtered = rawVal.map(String).filter((v) => validOptions.includes(v));
            if (filtered.length) pdfField.select(filtered);
            else pdfField.clear();
          } else {
            const valStr = rawVal === null || rawVal === undefined ? '' : String(rawVal);
            if (valStr && validOptions.includes(valStr)) {
              pdfField.select(valStr);
            } else {
              pdfField.clear();
            }
          }
          try {
            pdfField.updateAppearances(helvetica);
          } catch {
            // Keep value even if appearance update skipped
          }
        } else if (pdfField instanceof PDFSignature || pdfField instanceof PDFButton) {
          if (typeof rawVal === 'string' && rawVal.startsWith('data:image/')) {
            for (const widget of fieldDef.widgets || []) {
              const targetPage = pages[(widget.pageNumber || 1) - 1];
              if (targetPage && widget.rect) {
                await embedSignatureImageIntoRect(pdfDoc, targetPage, widget.rect, rawVal);
              }
            }
          }
        }
      } catch (err) {
        console.warn(`[PDF Field Warning] Failed updating "${fieldName}": ${err.message}`);
      }
    }

    if (flatten) {
      // Remove signature/button widget boxes before flattening so standard flatten doesn't trip on /FT /Sig
      for (const sigField of signatureFieldsToClean) {
        removeSignatureWidgetsOnFlatten(pdfDoc, sigField);
      }

      if (form.getFields().length > 0) {
        try {
          form.flatten({ updateFieldAppearances: true });
        } catch {
          try {
            form.flatten({ updateFieldAppearances: false });
          } catch (flattenErr) {
            console.warn(`[PDF Flatten Fallback] ${flattenErr.message}`);
            for (const f of form.getFields()) {
              try {
                f.enableReadOnly();
              } catch {
                // ignore
              }
            }
          }
        }
      }

      // Remove XFA payload after flattening so all PDF viewers render the flattened page streams
      try {
        const acroFormDict = pdfDoc.catalog.lookup(PDFName.of('AcroForm'));
        if (acroFormDict instanceof PDFDict && acroFormDict.has(PDFName.of('XFA'))) {
          acroFormDict.delete(PDFName.of('XFA'));
        }
      } catch {
        // non-fatal
      }
    }
  }

  // Draw optional overlay elements (used for non-AcroForm / scanned PDFs or explicit overlays)
  for (const el of overlayElements || []) {
    const pageIndex = (el.pageNumber || 1) - 1;
    const page = pages[pageIndex];
    if (!page) continue;

    if (el.type === 'signature' && typeof el.value === 'string' && el.value.startsWith('data:image/')) {
      await embedSignatureImageIntoRect(
        pdfDoc,
        page,
        { x: el.x, y: el.y, width: el.width, height: el.height },
        el.value
      );
    } else if (el.type === 'checkbox') {
      const checked = el.value === true || el.value === 'true' || el.value === 'X';
      page.drawRectangle({
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        borderColor: rgb(0.2, 0.25, 0.35),
        borderWidth: 1,
      });
      if (checked) {
        const size = Math.max(9, Math.min(el.width, el.height) * 0.8);
        page.drawText('X', {
          x: el.x + el.width * 0.22,
          y: el.y + el.height * 0.2,
          size,
          font: helveticaBold,
          color: parseHexColor(el.color),
        });
      }
    } else if ((el.type === 'text' || el.type === 'date') && el.value) {
      const fontSize = Number(el.fontSize) || 11;
      const lines = String(el.value).split('\n');
      let cursorY = el.y + el.height - fontSize - 2;
      for (const line of lines) {
        if (cursorY < el.y - 2) break;
        page.drawText(line, {
          x: el.x + 2,
          y: cursorY,
          size: fontSize,
          font: helvetica,
          color: parseHexColor(el.color),
          maxWidth: Math.max(20, el.width - 4),
        });
        cursorY -= fontSize * 1.25;
      }
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
