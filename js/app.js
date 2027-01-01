const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const $ = id => document.getElementById(id);
const kids = (e, n) => [...e.children].filter(c => c.localName === n);
const kid = (e, n) => kids(e, n)[0];
const make = (d, n, a = {}) => { const e = d.createElementNS(W, 'w:' + n); for (const k in a) e.setAttributeNS(W, 'w:' + k, a[k]); return e };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a };

// Mỗi run chỉ giữ một thành phần để dễ cắt
function explode(p) {
  for (const r of kids(p, 'r')) {
    const pr = kid(r, 'rPr'), items = [...r.children].filter(c => c !== pr);
    if (items.length < 2) continue;
    for (const it of items) { const n = r.cloneNode(false); if (pr) n.appendChild(pr.cloneNode(true)); n.appendChild(it); p.insertBefore(n, r) }
    r.remove();
  }
}
const nodesOf = p => [...p.children].filter(c => c.localName !== 'pPr');
function textOf(n) {
  if (n.localName !== 'r') return [...n.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('');
  if (kid(n, 't')) return kid(n, 't').textContent;
  if (kid(n, 'tab')) return '\t';
  return [...n.children].some(c => c.localName !== 'rPr') ? '\uFFFC' : '';
}
const join = ns => ns.map(textOf).join('');
function setText(r, s) { const t = kid(r, 't'); t.textContent = s; t.setAttribute('xml:space', 'preserve') }
function splitAt(p, pos) {
  let at = 0;
  for (const n of nodesOf(p)) {
    const s = textOf(n), end = at + s.length;
    if (n.localName === 'r' && kid(n, 't') && pos > at && pos < end) { const b = n.cloneNode(true); setText(n, s.slice(0, pos - at)); setText(b, s.slice(pos - at)); p.insertBefore(b, n.nextSibling); return }
    at = end;
  }
}
function replaceRange(nodes, start, end, str) {
  let at = 0, done = false;
  for (const n of nodes) {
    const s = textOf(n), a = at, b = at + s.length; at = b;
    if (b <= start || a >= end || !kid(n, 't')) continue;
    setText(n, s.slice(0, Math.max(0, start - a)) + (done ? '' : str) + s.slice(Math.max(0, end - a))); done = true;
  }
}
function marked(r) {
  const pr = r.localName === 'r' && kid(r, 'rPr'); if (!pr) return false;
  const u = kid(pr, 'u'), c = kid(pr, 'color'), h = c && c.getAttributeNS(W, 'val');
  if (u && u.getAttributeNS(W, 'val') !== 'none') return true;
  if (!/^[0-9a-f]{6}$/i.test(h || '')) return false;
  const [R, G, B] = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); return R > 180 && G < 90 && B < 90;
}
function unmark(n) {
  for (const r of n.localName === 'r' ? [n] : n.getElementsByTagNameNS(W, 'r')) {
    const pr = kid(r, 'rPr'); if (pr) for (const c of [...pr.children]) if (c.localName === 'u' || c.localName === 'color') c.remove();
  }
}

// In đậm phần chữ từ đầu đến vị trí end
function bold(nodes, end) {
  let at = 0;
  for (let i = 0; i < nodes.length && at < end; i++) {
    const n = nodes[i], t = textOf(n);
    if (n.localName === 'r' && kid(n, 't')) {
      if (at + t.length > end) {
        const b = n.cloneNode(true); setText(n, t.slice(0, end - at)); setText(b, t.slice(end - at));
        nodes.splice(i + 1, 0, b); n.parentNode?.insertBefore(b, n.nextSibling);
      }
      const d = n.ownerDocument;
      let pr = kid(n, 'rPr'); if (!pr) { pr = make(d, 'rPr'); n.insertBefore(pr, n.firstChild) }
      kids(pr, 'b').concat(kids(pr, 'bCs')).forEach(e => e.remove());
      const next = [...pr.children].find(c => c.localName !== 'rStyle' && c.localName !== 'rFonts') || null;
      pr.insertBefore(make(d, 'b'), next); pr.insertBefore(make(d, 'bCs'), next);
    }
    at += textOf(n).length;
  }
}

// Canh đều hai bên, giữ nguyên đoạn đang canh giữa hoặc canh phải
function justify(p) {
  if (p.localName !== 'p') return;
  const d = p.ownerDocument;
  let pr = kid(p, 'pPr'); if (!pr) { pr = make(d, 'pPr'); p.insertBefore(pr, p.firstChild) }
  const old = kid(pr, 'jc');
  if (old && !['left', 'start'].includes(old.getAttributeNS(W, 'val'))) return;
  old?.remove();
  const after = ['textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
  pr.insertBefore(make(d, 'jc', { val: 'both' }), [...pr.children].find(c => after.includes(c.localName)) || null);
}

// Câu dẫn in đậm toàn bộ thì chuyển về in thường; chỉ đậm vài từ thì giữ nguyên
function plainStem(paras, skip) {
  const all = paras.flatMap(p => p.localName === 'r' ? [p] : p.localName === 'p' ? [...p.getElementsByTagNameNS(W, 'r')] : []);
  let at = 0; const runs = [];
  for (const r of all) {
    const t = textOf(r);
    if (at >= skip && kid(r, 't') && /[\p{L}\p{N}]/u.test(t)) runs.push(r);
    at += t.length;
  }
  const isBold = r => { const pr = kid(r, 'rPr'), b = pr && kid(pr, 'b'); return !!b && !['0', 'false', 'off'].includes(b.getAttributeNS(W, 'val')) };
  if (!runs.length || !runs.every(isBold)) return;
  let n = 0;
  for (const r of all) {
    const start = n; n += textOf(r).length;
    const pr = start >= skip && kid(r, 'rPr'); if (!pr) continue;
    for (const tag of ['b', 'bCs']) kid(pr, tag)?.setAttributeNS(W, 'w:val', '0');
  }
}

// Đổi Shift + Enter thành ngắt đoạn để canh đều không làm giãn chữ
function splitBreaks(p) {
  if (kid(p, 'pPr') && kid(kid(p, 'pPr'), 'numPr')) return;
  explode(p);
  let buf = [];
  for (const n of nodesOf(p)) {
    const br = n.localName === 'r' && kid(n, 'br');
    if (!br || !['', 'textWrapping'].includes(br.getAttributeNS(W, 'type') || '')) { buf.push(n); continue }
    const q = p.cloneNode(false), pr = kid(p, 'pPr');
    if (pr) { const c = pr.cloneNode(true); kid(c, 'sectPr')?.remove(); q.appendChild(c) }
    q.append(...buf); p.parentNode.insertBefore(q, p); n.remove(); buf = [];
  }
}

// Phương án đặt trong bảng: tách từng ô thành đoạn, xếp theo thứ tự A, B, C, D
function fromTable(tbl, type) {
  const re = type === 1 ? /^\s*([A-D])\./ : /^\s*([a-d])[.)]/;
  const text = p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('');
  const cells = [];
  for (const tr of kids(tbl, 'tr')) {
    const row = kids(tr, 'tc').map(tc => {
      const ps = [...tc.getElementsByTagNameNS(W, 'p')].filter(p => !isBlank(p));
      return { ps, letter: (ps.length && text(ps[0]).match(re) || [])[1] };
    });
    const n = row.filter(c => c.letter).length;
    row.forEach(c => { if (c.letter) c.ps[0].perRow = n });
    cells.push(...row);
  }
  const marked = cells.filter(c => c.letter).sort((a, b) => a.letter.localeCompare(b.letter));
  if (!marked.length) return [tbl];
  return [...cells.filter(c => !c.letter), ...marked].flatMap(c => c.ps);
}

const isBlank = e => e.localName === 'p' && ![...e.getElementsByTagNameNS(W, 't')].some(t => t.textContent.trim())
  && ![...e.getElementsByTagName('*')].some(c => ['object', 'drawing', 'pict', 'br', 'sym', 'fldChar', 'oMath', 'sectPr'].includes(c.localName));

// Đặt mọi phương án về cùng một màu chữ, không tô nền, để không lộ đáp án
function plainColor(n) {
  for (const r of n.localName === 'r' ? [n] : n.getElementsByTagNameNS(W, 'r')) {
    const d = r.ownerDocument;
    let pr = kid(r, 'rPr'); if (!pr) { pr = make(d, 'rPr'); r.insertBefore(pr, r.firstChild) }
    kids(pr, 'color').concat(kids(pr, 'highlight'), kids(pr, 'shd')).forEach(e => e.remove());
    const after = ['spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'u', 'effect', 'bdr', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath', 'rPrChange'];
    pr.insertBefore(make(d, 'color', { val: '000000' }), [...pr.children].find(c => after.includes(c.localName)) || null);
  }
}

function parse(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const sect = kid(body, 'sectPr');
  // Dấu ngắt trang ẩn do Word tự ghi, không phải nội dung
  [...doc.getElementsByTagNameNS(W, 'lastRenderedPageBreak')].forEach(e => e.remove());
  [...body.getElementsByTagNameNS(W, 'p')].forEach(splitBreaks);
  const head = [], parts = [], tail = []; let part = null, q = null, ended = false;
  for (const el of [...body.children]) {
    if (el === sect) continue;
    const t = [...el.getElementsByTagNameNS(W, 't')].map(x => x.textContent).join('');
    let m;
    if (ended || (/^[\s\-–—_*]*HẾT[\s\-–—_*.]*$/i.test(t) && parts.length)) { ended = true; tail.push(el) }
    else if ((m = t.match(/^\s*PH[ẦÂA]N\s*(III|II|I|[123])(?![\wÀ-ỹ])/i))) {
      const v = m[1].toUpperCase(); part = { type: { I: 1, II: 2, III: 3 }[v] || +v, title: [el], qs: [] }; parts.push(part); q = null
    }
    else if (/^\s*Câu\s*\d+\s*[:.)]/i.test(t)) {
      if (!part) { part = { type: 1, title: [], qs: [] }; parts.push(part) }
      q = { els: [el] }; part.qs.push(q)
    }
    else if (q) q.els.push(el);
    else (part ? part.title : head).push(el);
  }
  // Bỏ dòng trống trong câu hỏi, tránh bị chen giữa các phương án khi trộn
  // Bỏ dòng trống; tách phần "Lời giải" ra khỏi câu hỏi (chỉ dùng để đọc đáp án)
  parts.forEach(p => p.qs.forEach(q => {
    q.els = q.els.filter(e => !isBlank(e));
    const i = q.els.findIndex(e => /^\s*(lời giải|hướng dẫn giải)/i.test([...e.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').normalize()));
    q.extra = i > 0 ? q.els.splice(i) : [];
  }));
  return { doc, body, sect, head, parts, tail };
}

// Tách một câu thành phần dẫn và các phương án
function split(q, type) {
  const L = type === 1 ? 'ABCD' : 'abcd', stem = [], opts = [];
  let next = 0, cur = null;
  for (const el of q.els.flatMap(e => e.localName === 'tbl' ? fromTable(e, type) : [e])) {
    if (el.localName !== 'p') { (cur ? cur.segs : stem).push(cur ? { el } : el); continue }
    explode(el);
    const text = join(nodesOf(el)), cuts = [];
    const re = type === 1 ? /(^\s*|[\s\uFFFC.;])([A-D])\./g : /(^\s*|[\s\uFFFC.;](?=[a-d]\))|\t\s*|\s{2,})([a-d])[.)]/g; // "a." chỉ nhận ở đầu dòng, sau tab hoặc nhiều dấu cách, tránh nhầm "cạnh a."
    let m; while ((m = re.exec(text))) if (m[2] === L[next]) { cuts.push(m.index + m[1].length); next++ }
    if (!cuts.length) { (cur ? cur.segs : stem).push(cur ? { el } : el); continue }
    cuts.forEach(c => splitAt(el, c));
    let at = 0, i = -1; const groups = [[]];
    for (const n of nodesOf(el)) {
      if (i + 1 < cuts.length && at >= cuts[i + 1] && textOf(n)) { i++; groups.push([]) }
      groups[groups.length - 1].push(n); at += textOf(n).length;
    }
    const before = groups.shift();
    if (join(before).trim()) { const p = el.cloneNode(false), pr = kid(el, 'pPr'); if (pr) p.appendChild(pr.cloneNode(true)); p.append(...before); (cur ? cur.segs : stem).push(cur ? { el: p } : p) }
    for (const g of groups) {
      while (g.length && !textOf(g[g.length - 1]).trim()) g.pop();
      cur = { segs: [{ pPr: kid(el, 'pPr'), nodes: g }], line: el.perRow || cuts.length, table: !!el.perRow };
      cur.ok = marked(g.find(n => textOf(n).trim()));
      opts.push(cur);
    }
  }
  return { stem, opts };
}

const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (s, style = '', size = 26) => `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${style}<w:color w:val="000000"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(s)}</w:t></w:r>`;
const para = (content, center = true) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/>${center ? '<w:jc w:val="center"/>' : ''}</w:pPr>${content}</w:p>`;

// Phần đầu đề theo file mẫu
function headerNodes(doc, info, code, width) {
  const B = '<w:b/><w:bCs/>', I = '<w:i/><w:iCs/>';
  const left = Math.round(width * 0.43), right = width - left;
  const cell = (w, c) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${c}</w:tc>`;
  const pages = info.pages ? run(info.pages, I) : `<w:fldSimple w:instr="NUMPAGES">${run('1', I)}</w:fldSimple>`;
  const xml = `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${left}"/><w:gridCol w:w="${right}"/></w:tblGrid><w:tr>`
    + cell(left, para(run(info.so.toUpperCase())) + para(run(info.truong.toUpperCase(), B)) + para(run('¯¯¯¯¯¯¯¯¯¯')) + para(run('Đề có ', I) + pages + run(' trang', I)))
    + cell(right, para(run(info.ky.toUpperCase(), B)) + para(run('MÔN: ' + info.mon.toUpperCase(), B)) + para(run(`Thời gian: ${info.time} phút`)))
    + '</w:tr><w:tr>' + cell(left, para(run('ĐỀ CHÍNH THỨC'))) + cell(right, para(run('Mã đề: ' + code, B))) + '</w:tr></w:tbl>'
    + para(run('Họ tên học sinh: ' + '.'.repeat(52) + ' Số báo danh: ' + '.'.repeat(14)), false) + para('', false);
  const root = new DOMParser().parseFromString(`<w:body xmlns:w="${W}">${xml}</w:body>`, 'application/xml').documentElement;
  return [...root.children].map(n => doc.importNode(n, true));
}

// Gắn footer "Mã đề – Trang x/z" vào file Word
async function addFooter(zip, code, width) {
  const fld = n => `<w:fldSimple w:instr="${n}">${run('1', '', 24)}</w:fldSimple>`;
  zip.file('word/footer_tron.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="${W}">`
    + `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${width}"/></w:tabs></w:pPr>` + run('Mã đề: ' + code, '', 24) + '<w:r><w:tab/></w:r>' + run('Trang ', '', 24) + fld('PAGE') + run('/', '', 24) + fld('NUMPAGES') + '</w:p></w:ftr>');
  const add = async (path, mark, tag, end) => {
    const s = await zip.file(path).async('string');
    if (!s.includes(mark)) zip.file(path, s.replace(end, tag + end));
  };
  await add('word/_rels/document.xml.rels', 'rIdTron', `<Relationship Id="rIdTron" Type="${R_NS}/footer" Target="footer_tron.xml"/>`, '</Relationships>');
  await add('[Content_Types].xml', 'footer_tron', '<Override PartName="/word/footer_tron.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>', '</Types>');
}

function useFooter(doc, body) {
  let list = [...doc.getElementsByTagNameNS(W, 'sectPr')].filter(s => s.parentNode.localName !== 'sectPrChange');
  if (!kid(body, 'sectPr')) { const s = make(doc, 'sectPr'); body.appendChild(s); list.push(s) }
  for (const s of list) {
    kids(s, 'footerReference').concat(kids(s, 'titlePg')).forEach(e => e.remove());
    const before = [...s.children].find(c => c.localName !== 'headerReference') || null;
    for (const type of ['default', 'even']) {
      const ref = make(doc, 'footerReference', { type });
      ref.setAttributeNS(R_NS, 'r:id', 'rIdTron'); s.insertBefore(ref, before);
    }
  }
}

function build(xml, restart, code, info) {
  const { doc, body, sect, head, parts, tail } = parse(xml);
  const out = [], key = [], errors = [], count = { 1: 0, 2: 0, 3: 0 }; let num = 0;
  const sz = sect && kid(sect, 'pgSz'), mg = sect && kid(sect, 'pgMar');
  const tw = (e, a, d) => +(e && e.getAttributeNS(W, a)) || d;
  const width = tw(sz, 'w', 11906) - tw(mg, 'left', 1134) - tw(mg, 'right', 1134);
  if (code && info) out.push(...headerNodes(doc, info, code, width));
  else if (code) {
    const p = make(doc, 'p'), pr = make(doc, 'pPr'), r = make(doc, 'r'), rp = make(doc, 'rPr'), t = make(doc, 't');
    pr.appendChild(make(doc, 'jc', { val: 'right' })); rp.appendChild(make(doc, 'b')); t.textContent = 'Mã đề: ' + code;
    r.append(rp, t); p.append(pr, r); out.push(p);
  }
  if (!(info && info.replace)) out.push(...head);
  parts.forEach((part, pi) => {
    out.push(...part.title); if (restart) num = 0;
    const src = code ? shuffle(part.qs) : part.qs;
    for (const q of src) {
      num++; const name = `Phần ${part.type}, câu thứ ${part.qs.indexOf(q) + 1}`; count[part.type]++;
      const first = q.els[0]; explode(first);
      const m = join(nodesOf(first)).match(/^(\s*Câu\s*)(\d+)/i);
      if (m) replaceRange(nodesOf(first), m[1].length, m[0].length, String(num));
      const head_ = join(nodesOf(first)).match(/^\s*Câu\s*\d+\s*[.:)]?/i);
      if (head_) bold(nodesOf(first), head_[0].length);
      const skip = head_ ? head_[0].length : 0;
      const label = `Phần ${part.type} - Câu ${num}`;
      if (part.type === 3) {
        let ans = null;
        for (const el of q.els) {
          const a = [...el.getElementsByTagNameNS(W, 't')].map(x => x.textContent).join('').match(/^\s*(Đáp án|ĐA)\s*[:.](.*)/i);
          if (a) ans = a[2].trim(); else { justify(el); out.push(el) }
        }
        for (const el of q.extra) {
          const a = [...el.getElementsByTagNameNS(W, 't')].map(x => x.textContent).join('').match(/(Đáp án|ĐA)\s*[:.](.*)/i);
          if (a && !ans) ans = a[2].trim();
        }
        ans = ans && ans.replace(/\.$/, '');
        plainStem(q.els.filter(el => out.includes(el)), skip);
        if (!ans) errors.push(name + ': không đọc được đáp án (cần dòng "Đáp án: ...", đáp án dạng chữ hoặc số).');
        key.push([label, ans || '']); continue;
      }
      const { stem, opts } = split(q, part.type); plainStem(stem, skip); stem.forEach(justify); out.push(...stem);
      if (opts.length !== 4) errors.push(`${name}: tìm thấy ${opts.length} phương án (cần 4; chưa hỗ trợ đánh số tự động của Word).`);
      const right = opts.filter(o => o.ok).length;
      if (part.type === 1 && right !== 1) errors.push(`${name}: có ${right} đáp án được đánh dấu (cần đúng 1).`);
      const order = code ? shuffle(opts) : opts;
      const L = part.type === 1 ? 'ABCD' : 'abcd';
      order.forEach((o, i) => {
        const nodes = o.segs[0].nodes;
        const k = join(nodes).search(/[A-Da-d]/); replaceRange(nodes, k, k + 1, L[i]); // Phần 2 thống nhất dạng a) b) c) d)
        if (part.type === 2) replaceRange(nodes, k + 1, k + 2, ')');
        bold(nodes, k + 2);
        // Phương án in đậm toàn bộ cũng chuyển về in thường để không lộ đáp án
        plainStem(o.segs.flatMap(g => g.nodes || [g.el]), k + 2);
        // Xóa gạch chân, tô đỏ ở ký hiệu (gồm cả dấu . hoặc ) ) và ở toàn bộ phương án đúng
        if (o.ok) o.segs.forEach(s => (s.nodes || [s.el]).forEach(unmark));
        else { let at = 0; for (const n of nodes) { const t = textOf(n); if (at >= k + 2 && t.trim()) break; unmark(n); at += t.length } }
        // Chạy sau khi xóa đánh dấu, để mọi phương án cùng màu
        o.segs.forEach(g => (g.nodes || [g.el]).forEach(plainColor));
      });
      // Giữ số phương án trên mỗi dòng như đề gốc
      let per = opts.length && opts.every(o => o.segs.length === 1) ? Math.max(...opts.map(o => o.line)) : 1;
      // Phương án lấy từ bảng mà dài thì bớt số cột
      if (opts.some(o => o.table)) {
        const longest = Math.max(...opts.map(o => join(o.segs[0].nodes).length));
        while (per > 1 && longest > 90 / per - 6) per = per > 2 ? 2 : 1;
      }
      for (let i = 0; i < order.length; i += per) {
        const group = order.slice(i, i + per);
        const p = make(doc, 'p'), base = group[0].segs[0].pPr;
        const pr = base ? base.cloneNode(true) : make(doc, 'pPr');
        if (per > 1) {
          kid(pr, 'jc')?.remove();
          kid(pr, 'tabs')?.remove();
          const tabs = make(doc, 'tabs'), left = tw(kid(pr, 'ind'), 'left', 0) || tw(kid(pr, 'ind'), 'start', 0);
          for (let j = 1; j < per; j++)tabs.appendChild(make(doc, 'tab', { val: 'left', pos: Math.round(left + j * (width - left) / per) }));
          const prev = [...pr.children].find(c => !['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd'].includes(c.localName));
          pr.insertBefore(tabs, prev || null);
        }
        p.appendChild(pr);
        group.forEach((o, j) => {
          if (j) { const r = make(doc, 'r'); r.appendChild(make(doc, 'tab')); p.appendChild(r) }
          p.append(...o.segs[0].nodes);
        });
        justify(p); out.push(p);
        group.forEach(o => o.segs.slice(1).forEach(s => { justify(s.el); out.push(s.el) }));
      }
      key.push([label, part.type === 1 ? L[order.findIndex(o => o.ok)] || '' : order.map(o => o.ok ? 'Đ' : 'S').join('')]);
    }
  });
  if (!count[1] && !count[2] && !count[3]) errors.push('Không tìm thấy câu nào bắt đầu bằng "Câu 1:" hoặc "Câu 1.".');
  // Dòng kết thúc đề, thay cho dòng HẾT sẵn có (nếu có)
  const end = new DOMParser().parseFromString(`<w:body xmlns:w="${W}">${para(run('--- HẾT ---', '<w:b/><w:bCs/>'))}</w:body>`, 'application/xml').documentElement.firstElementChild;
  body.replaceChildren(...out, doc.importNode(end, true), ...tail.slice(1), ...(sect ? [sect] : []));
  useFooter(doc, body);
  return { xml: new XMLSerializer().serializeToString(doc), key, errors, count, width };
}

let zip, xml, base;
$('file').onchange = async e => {
  const f = e.target.files[0]; $('go').disabled = true; $('report').textContent = ''; if (!f) return;
  try {
    zip = await JSZip.loadAsync(f); xml = await zip.file('word/document.xml').async('string'); base = f.name.replace(/\.docx$/i, '');
    const { errors, count } = build(xml, true, null);
    const say = (s, c) => { const p = document.createElement('p'); p.textContent = s; p.className = c || ''; $('report').appendChild(p) };
    say(`Phần 1: ${count[1]} câu. Phần 2: ${count[2]} câu. Phần 3: ${count[3]} câu.`);
    errors.forEach(s => say(s, 'err'));
    if (errors.length) say('Hãy sửa file Word rồi chọn lại.', 'err'); else $('go').disabled = false;
  } catch (err) { $('report').textContent = 'Không đọc được file. Hãy chọn file .docx. Chi tiết: ' + err.message }
};
// Ô nhập mã đề tùy chọn
const total = () => Math.min(48, Math.max(1, Math.floor(+$('count').value) || 1));
function drawCodes() {
  const on = $('custom').checked, box = $('codes'), old = [...box.children].map(i => i.value);
  $('firstBox').hidden = on; box.hidden = !on; box.textContent = '';
  if (on) for (let i = 0; i < total(); i++) {
    const e = document.createElement('input');
    e.value = old[i] ?? (+$('first').value || 101) + i; e.maxLength = 10; e.setAttribute('aria-label', 'Mã đề thứ ' + (i + 1));
    box.appendChild(e);
  }
}
$('custom').onchange = $('count').oninput = drawCodes;

// Ô để trống thì lấy nội dung gợi ý (placeholder); riêng số trang để trống là tự đếm
function readInfo() {
  const v = Object.fromEntries(['so', 'truong', 'ky', 'mon', 'time', 'pages'].map(id => [id, $(id).value.trim() || (id === 'pages' ? '' : $(id).placeholder)]));
  return { ...v, replace: $('replace').checked };
}

// Tạo file .xlsx chỉ bằng JSZip. Cột "Câu" là số, các ô khác là chữ để Excel không tự đổi kiểu
async function makeXlsx(rows) {
  const x = new JSZip(), head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const rel = (kind, target) => `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${R_NS}/${kind}" Target="${target}"/></Relationships>`;
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
  const data = rows.map((r, i) => `<row r="${i + 1}">` + r.map((v, j) => i && !j
    ? `<c r="${col(j)}${i + 1}"><v>${v}</v></c>`
    : `<c r="${col(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('') + '</row>').join('');
  x.file('[Content_Types].xml', `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/></Types>`);
  x.file('_rels/.rels', rel('officeDocument', 'xl/workbook.xml'));
  x.file('xl/_rels/workbook.xml.rels', rel('worksheet', 'worksheets/sheet1.xml'));
  x.file('xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${R_NS}"><sheets><sheet name="Đáp án" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  x.file('xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}"><sheetData>${data}</sheetData><ignoredErrors><ignoredError sqref="A1:${col(rows[0].length - 1)}${rows.length}" numberStoredAsText="1"/></ignoredErrors></worksheet>`);
  return x.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

$('go').onclick = async () => {
  const first = +$('first').value || 101;
  const codes = $('custom').checked ? [...$('codes').children].map(i => i.value.trim()) : Array.from({ length: total() }, (_, i) => String(first + i));
  $('msg').textContent = '';
  if (codes.some(c => !/^[\p{L}\p{N}_-]+$/u.test(c)) || new Set(codes).size !== codes.length) {
    $('msg').textContent = 'Mỗi mã đề phải có giá trị, không trùng nhau, chỉ gồm chữ, số, dấu - hoặc _.'; return;
  }
  $('go').disabled = true;
  const all = new JSZip(), keys = [], info = readInfo();
  for (const code of codes) {
    const r = build(xml, $('restart').checked, code, info);
    zip.file('word/document.xml', r.xml);
    await addFooter(zip, code, r.width);
    all.file(`${base}_ma_${code}.docx`, await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
    keys.push(r.key);
  }
  // Chỉ bọc nháy khi nội dung có dấu ; " hoặc xuống dòng (để không lệch cột)
  const cell = s => /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const rows = [['Câu', ...codes], ...keys[0].map((k, i) => [String(i + 1), ...keys.map(x => x[i][1])])];
  all.file('dap_an.csv', '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n'));
  all.file('dap_an.xlsx', await makeXlsx(rows));
  const a = document.createElement('a'); a.href = URL.createObjectURL(await all.generateAsync({ type: 'blob' }));
  a.download = base + '_tron.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('go').disabled = false;
};
