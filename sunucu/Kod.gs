/* Google Sheets ile çalışan sunucu. Kurallar burada değil: Apps Script projesine uygulama/cekirdek.js de "Cekirdek.gs" adıyla konur.
   Bu dosya yalnız çekirdeğin istediği "ortam"ı (tablo oku / yaz, saat, özet) Google'a bağlar.
   Kurulum: editörde kurulum() bir kez çalıştırılır, sonra web uygulaması olarak yayınlanır. */

function doPost(e) {
  var kilit = LockService.getScriptLock(), cevap;
  try {
    kilit.waitLock(20000);  // iki telefon aynı anda yazarsa sıraya girer
    cevap = Cekirdek.istek(ortam_(), JSON.parse(e.postData.contents));
    SpreadsheetApp.flush();
  } catch (h) {
    console.error(h);
    cevap = { hata: 'Sunucuda bir sorun oldu, yeniden dene.', kod: 'SUNUCU' };
  } finally {
    kilit.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(cevap)).setMimeType(ContentService.MimeType.JSON);
}

/** Editörden bir kez çalıştırılır: tabloları kurar, ilk yöneticinin geçici PIN'ini günlüğe (Execution log) yazar. Dolu tabloya dokunmaz. */
function kurulum() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('GIZLI')) p.setProperty('GIZLI', Utilities.getUuid() + Utilities.getUuid());
  var ilk = Cekirdek.kur(ortam_());
  Logger.log(ilk ? 'Yönetici numarası ' + ilk.no + ', geçici PIN ' + ilk.gecici_pin + ' (ilk girişte değişecek)' : 'Kurulum daha önce yapılmış, bir şey değişmedi.');
}

function ortam_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), gizli = PropertiesService.getScriptProperties().getProperty('GIZLI'), sayfalar = {};
  if (!gizli) throw new Error('kurulum() çalıştırılmamış');

  function metinMi(sutun) { return Cekirdek.SAYILAR.indexOf(sutun) < 0; }
  function sayfa(tablo) {
    if (sayfalar[tablo]) return sayfalar[tablo];
    var sutunlar = Cekirdek.TABLOLAR[tablo], s = ss.getSheetByName('E_' + tablo);  // E_: eski uygulamanın sayfalarıyla karışmaz
    if (!s) {
      s = ss.insertSheet('E_' + tablo);
      s.getRange(1, 1, 1, sutunlar.length).setValues([sutunlar]);
      s.setFrozenRows(1);
    }
    return (sayfalar[tablo] = s);
  }
  function yaz(tablo, satirNo, r) {
    var sutunlar = Cekirdek.TABLOLAR[tablo], s = sayfa(tablo);
    if (satirNo > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 500);
    var a = s.getRange(satirNo, 1, 1, sutunlar.length);
    // Önce biçim: metin sütunu "@" olmazsa Google 2026-12-12'yi tarihe, 007'yi 7'ye çevirir
    a.setNumberFormats([sutunlar.map(function (ad) { return metinMi(ad) ? '@' : '0.###'; })]);
    a.setValues([sutunlar.map(function (ad) { return r[ad] === undefined || r[ad] === null ? '' : metinMi(ad) ? String(r[ad]) : r[ad]; })]);
  }

  return {
    db: {
      oku: function (tablo) {
        var sutunlar = Cekirdek.TABLOLAR[tablo], s = sayfa(tablo), n = s.getLastRow() - 1;
        if (n < 1) return [];
        return s.getRange(2, 1, n, sutunlar.length).getValues().map(function (d, i) {
          var r = { _s: i + 2 };
          sutunlar.forEach(function (ad, j) { r[ad] = metinMi(ad) ? String(d[j]) : d[j] === '' ? '' : Number(d[j]); });
          return r;
        });
      },
      ekle: function (tablo, r) { yaz(tablo, sayfa(tablo).getLastRow() + 1, r); },
      guncelle: function (tablo, r) { yaz(tablo, r._s, r); }
    },
    simdi: function () { return Date.now(); },
    rastgele: function () { return Utilities.getUuid().replace(/-/g, ''); },
    ozet: function (metin) {
      return Utilities.computeHmacSha256Signature(metin, gizli, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
    },
    hataYaz: function (h) { console.error(h); }
  };
}
