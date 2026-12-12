// Çalıştır: node --test "deneme/*.test.js"
const test = require('node:test');
const esit = require('node:assert/strict');
const C = global.Cekirdek = require('../uygulama/cekirdek.js');
const { ortamKur } = require('../uygulama/deneme.js');

const an = (gun, saat) => Date.parse(gun + 'T' + saat + ':00+03:00');
const PIN = '2468';

function kurulu(gun = '2026-12-12', saat = '16:40') {
  let t = an(gun, saat);
  const o = ortamKur({}, { simdi: () => t });
  o.saat = (g, s) => { t = an(g, s); };
  o.ilk = C.kur(o, 'Yönetici 301');
  [['201', 'OPERATOR'], ['202', 'OPERATOR'], ['101', 'MEYDANCI']].forEach(([no, rol]) => {
    const r = { no, ad: 'Kişi ' + no, rol, durum: 'AKTIF', son_giris: '' };
    C.pinKur(o, r, PIN, false);
    o.db.ekle('Kisiler', r);
  });
  o.gir = no => C.istek(o, { islem: 'giris', no, pin: PIN }).anahtar;
  return o;
}
let sira = 0;
const form = (ek = {}) => ({ islem: 'form_gonder', kimlik: 'deneme000000' + (++sira), makine: 1, gun: '2026-12-12', vardiya: 'SABAH', vardiya_secim: 'OTO', kalip: 'K-01', sayac_bas: 100, sayac_bit: 1500, agirlik: '280', cevrim: '158', fire: 12, ...ek });

test('vardiya bitişinin 2 saat önü ve arkası biten vardiyaya yazılır', () => {
  const bak = (g, s) => { const v = C.otoVardiya(an(g, s)); return v.vardiya + ' ' + v.gun; };
  for (const [s, v] of [['14:59', 'SABAH 2026-12-12'], ['15:00', 'SABAH 2026-12-12'], ['17:00', 'SABAH 2026-12-12'], ['19:00', 'SABAH 2026-12-12'], ['19:01', 'AKSAM 2026-12-12'],
    ['23:00', 'AKSAM 2026-12-12'], ['07:00', 'GECE 2026-12-12'], ['09:00', 'GECE 2026-12-12'], ['11:00', 'GECE 2026-12-12'], ['11:01', 'SABAH 2026-12-12'],
    ['00:30', 'AKSAM 2026-12-11'], ['01:00', 'AKSAM 2026-12-11'], ['03:00', 'AKSAM 2026-12-11'], ['03:01', 'GECE 2026-12-12']]) esit.equal(bak('2026-12-12', s), v, s);
  esit.equal(bak('2027-01-01', '00:30'), 'AKSAM 2026-12-31');
});

test('günün her dakikasında otomatik vardiya seçeneklerin içindedir', () => {
  for (let d = 0; d < 1440; d++) {
    const t = an('2026-12-12', '00:00') + d * 60000, oto = C.otoVardiya(t), sec = C.vardiyaSecenekleri(t);
    esit.equal(sec.length, 3);
    esit.ok(sec.some(x => x.vardiya === oto.vardiya && x.gun === oto.gun), C.saatYaz(t) + JSON.stringify([oto, sec]));
  }
});

test('form kaydedilir, sayaç ilerler, aynı form ikinci kez yazılmaz', () => {
  const o = kurulu(), anahtar = o.gir('201'), f = form({ anahtar });
  const c = C.istek(o, f);
  esit.equal(c.uretim, 1400);
  esit.deepEqual(c.uyarilar, []);
  esit.equal(C.istek(o, f).tekrar, true);
  const r = o.veri.Formlar;
  esit.equal(r.length, 1);
  esit.deepEqual([r[0].gun, r[0].vardiya, r[0].cevrim, r[0].kalip, r[0].durum, r[0].kisi_ad], ['2026-12-12', 'SABAH', 15.8, '30x40x10', 'BEKLIYOR', 'Kişi 201']);
  const a = C.istek(o, { islem: 'form_ac', anahtar });
  esit.equal(a.makineler.length, 13);
  esit.equal(a.makineler[0].son_sayac, 1500);
  esit.deepEqual(a.benim, [1]);
});

test('elle seçilen vardiya yazılır ve işaretlenir; başlamamış ve çok eski vardiya reddedilir', () => {
  const o = kurulu(), anahtar = o.gir('201');
  const c = C.istek(o, form({ anahtar, vardiya: 'GECE', vardiya_secim: 'ELLE' }));
  esit.match(c.uyarilar.join(), /Vardiyayı operatör seçti/);
  esit.equal(o.veri.Formlar[0].vardiya_secim, 'ELLE');
  esit.match(C.istek(o, form({ anahtar, vardiya: 'AKSAM' })).hata, /başlamadı/);
  esit.match(C.istek(o, form({ anahtar, gun: '2026-12-08' })).hata, /çok eski/);
  esit.match(C.istek(o, form({ anahtar, vardiya: 'constructor' })).hata, /Vardiya seç/);
  esit.equal(o.veri.Formlar.length, 1);
});

test('yanlış değerler durdurulur, şüpheli değerler işaretlenip geçer', () => {
  const o = kurulu(), anahtar = o.gir('201'), dene = ek => C.istek(o, form({ anahtar, ...ek }));
  esit.match(dene({ sayac_bit: 50 }).hata, /küçük olamaz/);
  esit.match(dene({ sayac_bit: '' }).hata, /Sayacı yaz/);
  esit.match(dene({ fire: 1401 }).hata, /Fire üretimden/);
  esit.match(dene({ agirlik: 'abc' }).hata, /Ağırlığı/);
  esit.match(dene({ cevrim: '0' }).hata, /Çevrimi/);
  esit.match(dene({ makine: 14 }).hata, /Makineyi/);
  esit.match(dene({ kalip: 'yok' }).hata, /ebadını/);
  esit.match(dene({ kimlik: '=A1' }).hata, /kimliği/);
  esit.equal(o.veri.Formlar.length, 0);
  esit.match(dene({ agirlik: 500, sayac_bit: 9000 }).uyarilar.join(), /4000.*en çok 342/);
  esit.match(dene({ sayac_bas: 8000, sayac_bit: 9500 }).uyarilar.join(), /önceki formun bitişiyle tutmuyor/);
});

test('vardiyanın fire toplamı birikir, telefonda bekleyen eski form yeni sayacı ezmez', () => {
  const o = kurulu(), anahtar = o.gir('201');
  C.istek(o, form({ anahtar, fire: 5 }));
  C.istek(o, form({ anahtar, sayac_bas: 1500, sayac_bit: 2000, fire: 7 }));
  esit.equal(o.veri.Formlar[1].fire_toplam, 12);
  C.istek(o, form({ anahtar, sayac_bas: 100, sayac_bit: 900, giris_zamani: an('2026-12-12', '12:00') }));
  esit.equal(o.veri.Formlar[2].giris_zamani, '2026-12-12 12:00:00');
  esit.equal(o.veri.Makineler[0].son_sayac, 2000);
});

test('makineye takılı kalıp varsa operatörün seçimi değil o yazılır', () => {
  const o = kurulu(), anahtar = o.gir('201'), m = o.db.oku('Makineler')[0];
  m.kalip = 'K-02';
  o.db.guncelle('Makineler', m);
  C.istek(o, form({ anahtar, kalip: 'K-01' }));
  esit.equal(o.veri.Formlar[0].kalip, '30x40x14');
});

test('5 yanlış PIN kilitler, süre dolunca açılır; olmayan numara da aynı mesajı verir', () => {
  const o = kurulu(), dene = pin => C.istek(o, { islem: 'giris', no: '201', pin });
  for (let i = 0; i < 5; i++) esit.equal(dene('0000').kod, 'HATALI');
  esit.equal(dene(PIN).kod, 'KILITLI');
  esit.equal(C.istek(o, { islem: 'giris', no: '999', pin: PIN }).hata, 'Numara ya da PIN yanlış.');
  o.saat('2026-12-12', '16:51');
  esit.ok(dene(PIN).anahtar);
});

test('oturumsuz ya da yetkisiz kimse bir şey yapamaz; PIN tabloda açık durmaz', () => {
  const o = kurulu();
  for (const islem of ['ben', 'form_ac', 'form_gonder', 'kisiler', 'kisi_ekle', 'kisi_pin', 'kisi_durum', 'kisi_kilit_ac']) {
    esit.equal(C.istek(o, { islem }).kod, 'OTURUM', islem);
    esit.equal(C.istek(o, { islem, anahtar: 'uydurma' }).kod, 'OTURUM', islem);
  }
  const op = o.gir('201');
  esit.equal(C.istek(o, { islem: 'kisi_ekle', ad: 'Yeni Kişi', rol: 'YONETICI', anahtar: op }).kod, 'YETKI');
  esit.equal(C.istek(o, { islem: 'form_ac', anahtar: o.gir('101') }).kod, 'YETKI');
  for (const islem of ['toString', '__proto__', 'runMonthlyMaintenance', undefined]) esit.match(C.istek(o, { islem, anahtar: op }).hata, /Bilinmeyen/);
  esit.ok(!JSON.stringify(o.veri).includes(PIN));
});

test('ilk yönetici geçici PIN ile girer, değiştirmeden iş yapamaz; kişi ekler, PIN yeniler, pasife alır', () => {
  const o = kurulu(), { no, gecici_pin } = o.ilk;
  esit.equal(no, '301');
  const a = C.istek(o, { islem: 'giris', no, pin: gecici_pin });
  esit.equal(a.pin_degismeli, true);
  const y = v => C.istek(o, { anahtar: a.anahtar, ...v });
  esit.equal(y({ islem: 'kisiler' }).kod, 'PIN_DEGISMELI');
  esit.match(y({ islem: 'pin_degistir', eski: gecici_pin, yeni: '1234' }).hata, /kolay/);
  esit.match(y({ islem: 'pin_degistir', eski: gecici_pin, yeni: '7777' }).hata, /kolay/);
  for (const yeni of ['582', '58291', '582914', '58a9', '']) esit.match(y({ islem: 'pin_degistir', eski: gecici_pin, yeni }).hata, /4 rakam/);
  esit.match(gecici_pin, /^\d{4}$/);
  esit.equal(y({ islem: 'pin_degistir', eski: gecici_pin, yeni: '5829' }).pin_degismeli, false);
  const yeni = y({ islem: 'kisi_ekle', ad: '=HYPERLINK("x") Deneme', rol: 'OPERATOR' });
  esit.equal(yeni.no, '203');
  esit.ok(!o.veri.Kisiler.at(-1).ad.startsWith('='));
  esit.ok(!JSON.stringify(y({ islem: 'kisiler' })).match(/pin_ozet|pin_tuz/));
  const op = o.gir('201');
  y({ islem: 'kisi_pin', no: '201' });
  esit.equal(C.istek(o, { islem: 'form_ac', anahtar: op }).kod, 'OTURUM');
  const op2 = o.gir('202');
  y({ islem: 'kisi_durum', no: '202', durum: 'PASIF' });
  esit.equal(C.istek(o, { islem: 'form_ac', anahtar: op2 }).kod, 'OTURUM');
  esit.match(y({ islem: 'kisi_durum', no: '301', durum: 'PASIF' }).hata, /Kendini/);
  esit.equal(o.veri.Kisiler.length, 5);
});
