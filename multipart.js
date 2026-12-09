// Minimal multipart/form-data parser (Node standard library only).
// Works on raw Buffers throughout so binary file content is never corrupted
// by string decoding. Returns { fields, files } where files are
// { fieldName, filename, contentType, data: Buffer }.

function splitOn(buffer, delimiter) {
  const parts = [];
  let start = 0;
  for (;;) {
    const idx = buffer.indexOf(delimiter, start);
    if (idx === -1) {
      parts.push(buffer.subarray(start));
      return parts;
    }
    parts.push(buffer.subarray(start, idx));
    start = idx + delimiter.length;
  }
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/.exec(contentType || '');
  if (!match) throw new Error('Missing multipart boundary');
  const delimiter = Buffer.from(`--${match[1] || match[2]}`);

  const segments = splitOn(buffer, delimiter);
  const fields = {};
  const files = [];

  // segments[0] is the preamble; the closing segment starts with "--".
  for (let i = 1; i < segments.length; i++) {
    let segment = segments[i];
    if (segment[0] === 0x2d && segment[1] === 0x2d) break; // "--" closing marker
    // Each part is wrapped in CRLF: strip the leading one and the trailing one
    // (the trailing CRLF belongs to the next delimiter).
    if (segment[0] === 0x0d && segment[1] === 0x0a) segment = segment.subarray(2);
    if (
      segment[segment.length - 2] === 0x0d &&
      segment[segment.length - 1] === 0x0a
    ) {
      segment = segment.subarray(0, segment.length - 2);
    }
    const headerEnd = segment.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const headerText = segment.subarray(0, headerEnd).toString('utf8');
    const body = segment.subarray(headerEnd + 4);

    const headers = {};
    for (const line of headerText.split('\r\n')) {
      const colon = line.indexOf(':');
      if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
    const disposition = headers['content-disposition'] || '';
    const nameMatch = /name="([^"]*)"/.exec(disposition);
    if (!nameMatch) continue;
    const name = nameMatch[1];
    const filenameMatch = /filename="([^"]*)"/.exec(disposition);

    if (filenameMatch) {
      if (filenameMatch[1] === '') continue; // empty file input: no file chosen
      files.push({
        fieldName: name,
        filename: filenameMatch[1],
        contentType: headers['content-type'] || 'application/octet-stream',
        data: Buffer.from(body), // copy out of the shared request buffer
      });
    } else {
      fields[name] = body.toString('utf8');
    }
  }
  return { fields, files };
}

module.exports = { parseMultipart };
