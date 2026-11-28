const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const {
  MAX_FILE_BYTES,
  extractReferenceFile,
  handleReferenceUpload
} = require('./reference-upload');

function createPdf(text) {
  const content = `BT /F1 18 Tf 50 700 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`
  ];
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    document += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createDocx(text) {
  const entries = [
    ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`]
  ];
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const [filename, source] of entries) {
    const name = Buffer.from(filename);
    const data = Buffer.from(source);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    localParts.push(header, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += header.length + name.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function createMultipartRequest(filename, fileBuffer) {
  const boundary = 'king-reference-test-boundary';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    fileBuffer,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);
  const request = Readable.from([body]);
  request.method = 'POST';
  request.headers = {
    'content-type': `multipart/form-data; boundary=${boundary}`,
    'content-length': String(body.length),
    authorization: 'Bearer test-access-token'
  };
  request.socket = { remoteAddress: 'reference-upload-test' };
  return request;
}

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('multipart text upload extracts UTF-8 and returns only bounded reference text', async () => {
  const originalFetch = global.fetch;
  const originalSupabaseUrl = process.env.SUPABASE_URL;
  const originalSupabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  const text = Buffer.from('Fotossíntese: plantas transformam luz em energia.', 'utf8');
  const response = createResponse();
  global.fetch = async (url) => {
    if (url.endsWith('/auth/v1/user')) {
      return { ok: true, status: 200, async text() { return JSON.stringify({ id: 'user-test', email: 'test@example.com' }); } };
    }
    return { ok: true, status: 201, async text() { return JSON.stringify([{ id: 'material-test' }]); } };
  };
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  try {
    await handleReferenceUpload(
      createMultipartRequest('apontamentos.txt', text),
      response
    );
  } finally {
    global.fetch = originalFetch;
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalSupabaseUrl;
    if (originalSupabaseAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalSupabaseAnonKey;
  }

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.filename, 'apontamentos.txt');
  assert.equal(response.body.data.text, 'Fotossíntese: plantas transformam luz em energia.');
  assert.equal(response.body.data.truncated, false);
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('reference extraction supports PDFs and explicitly reports when text is truncated', async () => {
  const pdf = await extractReferenceFile('material.pdf', createPdf('PDF reference text'));
  assert.match(pdf.text, /PDF reference text/);
  assert.equal(pdf.truncated, false);

  const docx = await extractReferenceFile('material.docx', createDocx('DOCX reference text'));
  assert.match(docx.text, /DOCX reference text/);

  const longText = await extractReferenceFile(
    'material.txt',
    Buffer.from('x'.repeat(12001), 'utf8')
  );
  assert.equal(longText.text.length, 12000);
  assert.equal(longText.truncated, true);
});

test('reference extraction rejects unsupported types, invalid UTF-8, and oversized files', async () => {
  await assert.rejects(
    extractReferenceFile('script.exe', Buffer.from('not a document')),
    { statusCode: 415 }
  );
  await assert.rejects(
    extractReferenceFile('notes.txt', Buffer.from([0xc3, 0x28])),
    { statusCode: 415 }
  );
  await assert.rejects(
    extractReferenceFile('large.txt', Buffer.alloc(MAX_FILE_BYTES + 1)),
    { statusCode: 413 }
  );
});
