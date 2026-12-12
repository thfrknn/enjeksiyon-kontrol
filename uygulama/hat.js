/* Sunucuyla tek bağlantı noktası ve telefonda bekleyen formlar. Başka platforma taşınırken yalnız bu dosya değişir. */
var Hat = (function () {
  'use strict';
  var SURE = 25000, gidiyor = null, dinleyen = function () {};

  function oku(ad, yok) { try { return JSON.parse(localStorage.getItem(ad)) || yok; } catch (h) { return yok; } }
  function yaz(ad, v) { if (v === null) localStorage.removeItem(ad); else localStorage.setItem(ad, JSON.stringify(v)); }

  function yolla(v) {
    if (!AYAR.sunucu) return Deneme.istek(v);
    var kes = new AbortController(), saat = setTimeout(function () { kes.abort(); }, SURE);
    // Başlık yazılmaz: düz metin gövde, Apps Script'in karşılamadığı ön sorguyu (OPTIONS) önler
    return fetch(AYAR.sunucu, { method: 'POST', body: JSON.stringify(v), signal: kes.signal, credentials: 'same-origin' })
      .then(function (c) { return c.json(); })
      .then(function (c) { if (!c || typeof c !== 'object') throw new Error('cevap'); return c; })
      .catch(function () { return { hata: 'Sunucuya ulaşılamadı.', kod: 'BAGLANTI' }; })
      .then(function (c) { clearTimeout(saat); return c; });
  }

  function istek(islem, v) {
    var o = oku('enj_oturum', null), g = {};
    Object.keys(v || {}).forEach(function (a) { g[a] = v[a]; });
    g.islem = islem;
    if (o) g.anahtar = o.anahtar;
    return yolla(g).then(function (c) {
      if (c.zaman) yaz('enj_saat_farki', { fark: c.zaman - Date.now() });
      return c;
    });
  }
  /** Sunucunun saati: telefonun saati yanlış olsa da vardiya doğru seçilir. */
  function simdi() { return Date.now() + oku('enj_saat_farki', { fark: 0 }).fark; }

  function kimlik() {
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  }

  // ---- bekleyen formlar: önce telefona yazılır, sunucu "aldım" deyince listeden düşer ----
  function bekleyenler(no) { return oku('enj_bekleyen', []).filter(function (f) { return !no || f.kisi_no === no; }); }
  function degistir(kimligi, yeni) {
    var l = oku('enj_bekleyen', []), s = [];
    l.forEach(function (f) { if (f.form.kimlik !== kimligi) s.push(f); else if (yeni) s.push(yeni); });
    yaz('enj_bekleyen', s);
  }
  function formKoy(form) {
    var o = oku('enj_oturum', null), l = oku('enj_bekleyen', []);
    form.kimlik = kimlik();
    form.giris_zamani = simdi();
    l.push({ kisi_no: o.no, anahtar: o.anahtar, form: form });
    yaz('enj_bekleyen', l);
    return bosalt().then(function (sonuclar) { return sonuclar[form.kimlik] || { bekliyor: true }; });
  }
  /** Bekleyenleri sırayla yollar. Form kimin ise onun oturumuyla gider; telefonu başkası kullansa da karışmaz. */
  function bosalt() {
    if (gidiyor) return gidiyor.then(bosalt);
    var sonuc = {}, sira = bekleyenler().filter(function (f) { return !f.hata; });
    gidiyor = sira.reduce(function (once, f) {
      return once.then(function (dur) {
        if (dur) return true;
        var g = { islem: 'form_gonder', anahtar: f.anahtar };
        Object.keys(f.form).forEach(function (a) { g[a] = f.form[a]; });
        return yolla(g).then(function (c) {
          if (c.kod === 'BAGLANTI' || c.kod === 'SUNUCU') return true;
          if (c.kod === 'OTURUM' || c.kod === 'PIN_DEGISMELI') return false;  // kişi yeniden girince gider
          sonuc[f.form.kimlik] = c;
          if (c.hata) { f.hata = c.hata; degistir(f.form.kimlik, f); } else degistir(f.form.kimlik, null);
          return false;
        });
      });
    }, Promise.resolve(false)).then(function () { gidiyor = null; if (sira.length) dinleyen(); return sonuc; },
      function (h) { gidiyor = null; throw h; });
    return gidiyor;
  }

  function giris(no, pin) {
    return yolla({ islem: 'giris', no: no, pin: pin }).then(function (c) {
      if (c.hata) return c;
      yaz('enj_oturum', c);
      var l = oku('enj_bekleyen', []);
      l.forEach(function (f) { if (f.kisi_no === c.no) f.anahtar = c.anahtar; });
      yaz('enj_bekleyen', l);
      return c;
    });
  }
  function cikis() {
    var o = oku('enj_oturum', null);
    // Bekleyen formu olan kişinin oturumu sunucuda açık kalır, yoksa formu gidemez
    if (o && !bekleyenler(o.no).length) yolla({ islem: 'cikis', anahtar: o.anahtar });
    yaz('enj_oturum', null);
  }

  return { oku: oku, yaz: yaz, istek: istek, giris: giris, cikis: cikis, simdi: simdi, formKoy: formKoy, bosalt: bosalt, bekleyenler: bekleyenler,
    kaldir: function (kimligi) { degistir(kimligi, null); }, dinle: function (f) { dinleyen = f; } };
})();
