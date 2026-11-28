const path = require('node:path');
const Busboy = require('busboy');
require('@napi-rs/canvas');
const mammoth = require('mammoth');
const { PDFParse } = require('pdf-parse');
const { allowStudyRequest } = require('./rate-limit');
const { saveStudyMaterial, verifyAccessToken } = require('../supabase');

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024;
const MAX_REFERENCE_CHARS = 12000;
const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv']);

function uploadError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function normalizeExtractedText(text) {
  const normalized = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (!normalized) {
    throw uploadError('Não foi encontrado texto legível no ficheiro. PDFs digitalizados precisam de OCR, que não está disponível.', 422);
  }
  return {
    text: normalized.slice(0, MAX_REFERENCE_CHARS),
    truncated: normalized.length > MAX_REFERENCE_CHARS
  };
}

async function extractReferenceFile(filename, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw uploadError('O ficheiro está vazio ou inválido.');
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw uploadError('O ficheiro excede o limite de 4 MB.', 413);
  }

  const extension = path.extname(path.basename(filename || '')).toLowerCase();
  if (TEXT_EXTENSIONS.has(extension)) {
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw uploadError('O ficheiro de texto não está codificado em UTF-8.', 415);
    }
    return normalizeExtractedText(text);
  }

  if (extension === '.pdf') {
    if (!buffer.subarray(0, 1024).toString('latin1').includes('%PDF-')) {
      throw uploadError('O conteúdo do ficheiro não parece ser um PDF válido.', 415);
    }
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      return normalizeExtractedText(parsed.text || '');
    } catch (error) {
      console.error('PDF text extraction failed:', error?.message || error);
      throw uploadError('Não foi possível ler o PDF. Confirma se não está protegido por palavra-passe.', 422);
    } finally {
      await parser.destroy();
    }
  }

  if (extension === '.docx') {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw uploadError('O conteúdo do ficheiro não parece ser um documento Word DOCX válido.', 415);
    }
    try {
      const parsed = await mammoth.extractRawText({ buffer });
      return normalizeExtractedText(parsed.value || '');
    } catch {
      throw uploadError('Não foi possível ler o documento Word. Guarda-o novamente no formato DOCX e tenta outra vez.', 422);
    }
  }

  throw uploadError('Formato não suportado. Envia um ficheiro TXT, MD, CSV, PDF ou DOCX.', 415);
}

function readUpload(req) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    throw uploadError('O pedido excede o limite de upload permitido.', 413);
  }

  return new Promise((resolve, reject) => {
    let parser;
    let fileCount = 0;
    let fileResult = null;
    let totalRequestBytes = 0;
    let settled = false;
    let parseError = null;

    const fail = (error) => {
      if (!parseError) parseError = error;
    };
    const rejectOnce = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    try {
      parser = Busboy({
        headers: req.headers,
        limits: { fileSize: MAX_FILE_BYTES, files: 2, fields: 1, parts: 2 }
      });
    } catch {
      rejectOnce(uploadError('Envia o ficheiro como multipart/form-data.'));
      return;
    }

    parser.on('file', (fieldName, stream, info) => {
      fileCount += 1;
      if (fieldName !== 'file' || fileCount > 1 || !info.filename) {
        fail(uploadError('Envia apenas um ficheiro no campo file.'));
        stream.resume();
        return;
      }

      const chunks = [];
      let fileBytes = 0;
      stream.on('data', (chunk) => {
        fileBytes += chunk.length;
        chunks.push(chunk);
      });
      stream.on('limit', () => fail(uploadError('O ficheiro excede o limite de 4 MB.', 413)));
      stream.on('end', () => {
        if (!stream.truncated && !parseError) {
          fileResult = {
            filename: path.basename(info.filename).slice(0, 255),
            buffer: Buffer.concat(chunks, fileBytes)
          };
        }
      });
    });

    parser.on('field', () => fail(uploadError('O pedido de upload não pode conter campos adicionais.')));
    parser.on('filesLimit', () => fail(uploadError('Envia apenas um ficheiro por pedido.')));
    parser.on('fieldsLimit', () => fail(uploadError('O pedido de upload contém campos não suportados.')));
    parser.on('partsLimit', () => fail(uploadError('Envia apenas um ficheiro por pedido.')));
    parser.on('error', () => fail(uploadError('O pedido de upload está malformado.')));
    parser.on('close', () => {
      if (parseError) return rejectOnce(parseError);
      if (!fileResult) return rejectOnce(uploadError('Seleciona um ficheiro para carregar.'));
      if (!settled) {
        settled = true;
        resolve(fileResult);
      }
    });

    req.on('data', (chunk) => {
      totalRequestBytes += chunk.length;
      if (totalRequestBytes > MAX_REQUEST_BYTES) {
        const error = uploadError('O pedido excede o limite de upload permitido.', 413);
        fail(error);
        req.unpipe(parser);
        parser.destroy();
        req.resume();
        rejectOnce(error);
      }
    });
    req.on('aborted', () => rejectOnce(uploadError('O upload foi interrompido.', 400)));
    req.on('error', () => rejectOnce(uploadError('Não foi possível receber o ficheiro.', 400)));
    parser.on('error', () => rejectOnce(parseError || uploadError('O pedido de upload está malformado.')));
    req.pipe(parser);
  });
}

async function handleReferenceUpload(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }
  if (!allowStudyRequest(req)) {
    return res.status(429).json({ error: 'Atingiste o limite temporário de pedidos. Tenta novamente mais tarde.' });
  }

  try {
    const user = await verifyAccessToken(req);
    const file = await readUpload(req);
    const extracted = await extractReferenceFile(file.filename, file.buffer);
    await saveStudyMaterial(user, {
      title: file.filename,
      materialType: 'reference',
      subject: '',
      content: extracted.text
    });
    return res.status(200).json({
      success: true,
      data: { filename: file.filename, ...extracted }
    });
  } catch (error) {
    return res.status(error.statusCode || 422).json({
      error: error.message || 'Não foi possível extrair texto do ficheiro.'
    });
  }
}

module.exports = {
  MAX_FILE_BYTES,
  MAX_REFERENCE_CHARS,
  extractReferenceFile,
  handleReferenceUpload
};
