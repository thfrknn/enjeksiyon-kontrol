/* Deneme modu: ayar.js'te sunucu adresi boşken kurallar tarayıcıda çalışır, kayıtlar yalnız bu telefonda durur.
   Buradaki kişiler ve PIN uydurmadır. Sunucu adresi yazılınca bu dosya kullanılmaz. */
var Deneme = (function () {
  'use strict';
  var YER = 'enj_deneme', PIN = '246810';
  var KISILER = [['Operatör 201', 'OPERATOR'], ['Operatör 202', 'OPERATOR'], ['Meydancı 101', 'MEYDANCI'], ['Denetleyici 401', 'DENETLEYICI']];

  /** Bellekte tablo; kaydet verilirse her değişiklikte çağrılır. Testler de bunu kullanır. */
  function ortamKur(veri, secenek) {
    var s = secenek || {}, sayac = 0;
    function kopya(x) { return JSON.parse(JSON.stringify(x)); }
    Object.keys(Cekirdek.TABLOLAR).forEach(function (t) { veri[t] = veri[t] || []; });
    return {
      veri: veri,
      simdi: s.simdi || function () { return Date.now(); },
      rastgele: s.rastgele || function () { return 'r' + (++sayac) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); },
      ozet: s.ozet || basitOzet,
      hataYaz: function (h) { console.error(h); },
      db: {
        oku: function (t) { return kopya(veri[t]).map(function (r, i) { r._s = i; return r; }); },
        ekle: function (t, r) { var y = {}; Cekirdek.TABLOLAR[t].forEach(function (a) { y[a] = r[a] === undefined ? '' : r[a]; }); veri[t].push(y); if (s.kaydet) s.kaydet(veri); },
        guncelle: function (t, r) { Cekirdek.TABLOLAR[t].forEach(function (a) { veri[t][r._s][a] = r[a]; }); if (s.kaydet) s.kaydet(veri); }
      }
    };
  }

  // Yalnız uydurma veri için: güvenli değildir, gerçek sunucu HMAC-SHA256 kullanır
  function basitOzet(m) {
    var a = 2166136261, b = 5381;
    for (var i = 0; i < m.length; i++) { a = Math.imul(a ^ m.charCodeAt(i), 16777619) >>> 0; b = (Math.imul(b, 33) + m.charCodeAt(i)) >>> 0; }
    return a.toString(10) + 'x' + b.toString(10);
  }

  function baslat() {
    var veri = {};
    try { veri = JSON.parse(localStorage.getItem(YER)) || {}; } catch (h) { veri = {}; }
    var o = ortamKur(veri, { kaydet: function (v) { localStorage.setItem(YER, JSON.stringify(v)); } });
    if (!veri.Kisiler.length) {
      Cekirdek.kur(o, 'Yönetici 301');
      var yonetici = o.db.oku('Kisiler')[0], no = { OPERATOR: 201, MEYDANCI: 101, DENETLEYICI: 401 };
      Cekirdek.pinKur(o, yonetici, PIN, false);
      o.db.guncelle('Kisiler', yonetici);
      KISILER.forEach(function (k) {
        var r = { no: String(no[k[1]]++), ad: k[0], rol: k[1], durum: 'AKTIF', son_giris: '' };
        Cekirdek.pinKur(o, r, PIN, false);
        o.db.ekle('Kisiler', r);
      });
      [['1', 12100, 'K-01'], ['2', 25495, 'K-02'], ['3', 46820, 'K-07']].forEach(function (x) {
        var m = o.db.oku('Makineler').filter(function (r) { return r.no === x[0]; })[0];
        m.son_sayac = x[1]; m.kalip = x[2];
        o.db.guncelle('Makineler', m);
      });
    }
    return o;
  }

  var ortam = null;
  return {
    PIN: PIN,
    ortamKur: ortamKur,
    istek: function (v) { ortam = ortam || baslat(); return Promise.resolve(Cekirdek.istek(ortam, v)); }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Deneme;
