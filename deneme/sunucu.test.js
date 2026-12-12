// sunucu/Kod.gs'i sahte Google Sheets ile çalıştırır. Gerçek Google'a istek atmaz.
const test = require('node:test');
const esit = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

/** Google'ın huyu: metin biçimli olmayan hücreye yazılan "2026-12-12" tarihe, "201" sayıya döner. */
function hucre(v, bicim) {
  if (bicim === '@' || typeof v !== 'string') return v;
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(v);
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
}
function sahteGoogle() {
  const sayfalar = {}, ozellik = {}, gunluk = [];
  const yeni = () => {
    const d = [], b = [];
    return { d, setFrozenRows() {}, getLastRow: () => d.length, getMaxRows: () => 1000, insertRowsAfter() {},
      getRange: (r, c, n, m) => ({
        setNumberFormats(f) { b[r - 1] = f[0]; },
        setValues(v) { v.forEach((s, i) => { d[r - 1 + i] = s.map((x, j) => hucre(x, (b[r - 1 + i] || [])[j])); }); },
        getValues: () => Array.from({ length: n }, (_, i) => d[r - 1 + i].slice(c - 1, c - 1 + m)) }) };
  };
  const g = {
    console, Logger: { log: s => gunluk.push(s) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: a => sayfalar[a] || null, insertSheet: a => (sayfalar[a] = yeni()) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: a => ozellik[a] || null, setProperty: (a, v) => { ozellik[a] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => t }) },
    Utilities: { Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (m, k) => [...crypto.createHmac('sha256', k).update(m).digest()].map(b => (b > 127 ? b - 256 : b)) }
  };
  vm.createContext(g);
  for (const f of ['../uygulama/cekirdek.js', '../sunucu/Kod.gs']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), g);
  return { g, sayfalar, gunluk, iste: v => JSON.parse(g.doPost({ postData: { contents: typeof v === 'string' ? v : JSON.stringify(v) } })) };
}

test('kurulumdan önce kapalı, bozuk istekte ayrıntı sızmaz', () => {
  const s = sahteGoogle();
  s.g.console = { error() {} };
  esit.equal(s.iste({ islem: 'giris', no: '301', pin: '1' }).kod, 'SUNUCU');
  s.g.kurulum();
  esit.deepEqual(s.iste('bozuk'), { hata: 'Sunucuda bir sorun oldu, yeniden dene.', kod: 'SUNUCU' });
});

test('kurulum, ilk yönetici, kişi ekleme ve form uçtan uca Sheet üzerinde çalışır', () => {
  const s = sahteGoogle();
  s.g.kurulum();
  const [, no, pin] = /numarası (\d+), geçici PIN (\d{6})/.exec(s.gunluk[0]);
  s.g.kurulum();
  esit.match(s.gunluk[1], /daha önce yapılmış/);

  const y = s.iste({ islem: 'giris', no, pin });
  s.iste({ islem: 'pin_degistir', anahtar: y.anahtar, eski: pin, yeni: '582914' });
  const k = s.iste({ islem: 'kisi_ekle', anahtar: y.anahtar, ad: 'Operatör 201', rol: 'OPERATOR' });
  const o = s.iste({ islem: 'giris', no: k.no, pin: k.gecici_pin });
  s.iste({ islem: 'pin_degistir', anahtar: o.anahtar, eski: k.gecici_pin, yeni: '739251' });
  const l = s.iste({ islem: 'form_ac', anahtar: o.anahtar });
  esit.equal(l.makineler.length, 13);
  esit.deepEqual([l.makineler[0].marka, l.makineler[3].marka, l.makineler[12].marka, l.makineler[0].son_sayac], ['Yizumi', 'Haitian', 'Ekin', '']);

  const C = s.g.Cekirdek, v = C.otoVardiya(Date.now());
  const f = { islem: 'form_gonder', anahtar: o.anahtar, kimlik: 'a1b2c3d4e5f60718', makine: 13, ...v, vardiya_secim: 'OTO', kalip: 'K-02', sayac_bas: 5, sayac_bit: 905, agirlik: '280,5', cevrim: '1395', fire: 3 };
  esit.equal(s.iste(f).uretim, 900);
  esit.equal(s.iste(f).tekrar, true);
  const d = s.sayfalar.E_Formlar.d;
  esit.equal(d.length, 2);
  const r = Object.fromEntries(d[0].map((a, i) => [a, d[1][i]]));
  esit.deepEqual([r.gun, r.kisi_no, r.agirlik, r.cevrim, r.makine], [v.gun, '201', 280.5, 13.95, 13]);
  const s2 = s.iste({ islem: 'form_ac', anahtar: o.anahtar });
  esit.equal(s2.makineler[12].son_sayac, 905);
  esit.deepEqual(s2.benim, [13]);
  const hepsi = JSON.stringify(Object.values(s.sayfalar).map(x => x.d));
  for (const gizli of [pin, k.gecici_pin, '582914', '739251', o.anahtar, y.anahtar]) esit.ok(!hepsi.includes(gizli));
});
