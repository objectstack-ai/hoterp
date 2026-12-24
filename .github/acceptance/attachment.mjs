import fs from 'node:fs'; const B = 'http://localhost:8080', password = 'Maple-Oak-2026', email = 'olive.grant@example.com';
const call = async (token, method, path, body, type = 'application/json') => {
  const r = await fetch(path.startsWith('http') ? path : B + path, { method, headers: { origin: B, ...(body !== undefined && { 'content-type': type }), ...(token && { authorization: 'Bearer ' + token }) }, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body });
  const text = await r.text(); let j; try { j = JSON.parse(text); } catch { j = text; } return { status: r.status, j };
};
if (process.argv[2] === 'attach') {
  await call(null, 'POST', '/api/v1/auth/sign-up/email', { email, password, name: 'Olive Grant' });
}
const { j: { token, user } } = await call(null, 'POST', '/api/v1/auth/sign-in/email', { email, password });
if (process.argv[2] === 'attach') {
  const place = await call(token, 'POST', '/api/v1/data/erp_warehouse', { code: 'MAIN', name: 'Main', keeper: user.id });
  const made = await call(token, 'POST', '/api/v1/data/erp_stock_movement', { movement_type: 'receipt', reason: 'purchase', to_warehouse: (place.j.data ?? place.j).record.id });
  const parentId = (made.j.data ?? made.j).record.id; const text = 'Delivery note DN-1';
  const up = await call(token, 'POST', '/api/v1/storage/upload/presigned', { filename: 'note.txt', mimeType: 'text/plain', size: text.length, scope: 'attachments' });
  const put = await call(token, 'PUT', up.j.data.uploadUrl, text, 'text/plain');
  const done = await call(token, 'POST', '/api/v1/storage/upload/complete', { fileId: up.j.data.fileId, attachTo: { parentObject: 'erp_stock_movement', parentId } });
  console.log('uploaded', up.status, put.status, done.status, JSON.stringify(done.j).slice(0, 300)); fs.writeFileSync('/tmp/url', up.j.data.downloadUrl);
}
const url = fs.readFileSync('/tmp/url', 'utf8'); let got = await call(token, 'GET', url); if (got.j?.data?.url) got = await call(token, 'GET', got.j.data.url); console.log('GET the file', got.status, JSON.stringify(got.j).slice(0, 300));
const list = await call(token, 'GET', '/api/v1/data/sys_attachment?top=5'); console.log('the list of attachments still names', JSON.stringify((list.j.data ?? list.j).records?.map((x) => x.file_name ?? x.name ?? x.id)));
