/* Enjeksiyon takip: bütün kurallar burada. Ağ, ekran ve Google bilgisi yoktur.
   Aynı dosya üç yerde çalışır: Google Apps Script (sunucu/ klasörüne bakın), deneme modu (tarayıcı) ve testler.
   Sunucu değişince (ör. Rulmaksan paneli) yalnız "ortam" değişir:
     ortam.db.oku(tablo) -> [satır]   ortam.db.ekle(tablo, satır)   ortam.db.guncelle(tablo, satır)
     ortam.simdi() -> ms   ortam.ozet(metin) -> geri çevrilemez özet   ortam.rastgele() -> uzun rastgele metin
   Cevap ve hata biçimi panelle aynıdır: giriş {anahtar, ad, rol, pin_degismeli}, hata {hata, kod}. */
var Cekirdek = (function () {
  'use strict';

  var TABLOLAR = {
    Kisiler: ['no', 'ad', 'rol', 'durum', 'pin_ozet', 'pin_tuz', 'pin_degismeli', 'yanlis', 'kilit_bitis', 'son_giris'],
    Oturumlar: ['ozet', 'kisi_no', 'acilis', 'son'],
    Makineler: ['no', 'marka', 'model', 'durum', 'kalip', 'son_sayac', 'son_sayac_zaman'],
    Kaliplar: ['kod', 'ebat', 'gram_min', 'gram_max', 'goz', 'hedef_cevrim', 'durum'],
    Formlar: ['kimlik', 'kayit_zamani', 'giris_zamani', 'gun', 'vardiya', 'vardiya_secim', 'kisi_no', 'kisi_ad', 'makine',
      'kalip', 'sayac_bas', 'sayac_bit', 'uretim', 'fire', 'fire_toplam', 'agirlik', 'cevrim', 'uyari', 'durum', 'onaylayan'],
    Gunluk: ['zaman', 'kisi_no', 'kisi_ad', 'islem', 'ayrinti']
  };
  // Sayı olarak saklanan sütunlar; kalan her şey metindir (Sheet'in "15.8"i tarihe çevirmesi böyle önlenir)
  var SAYILAR = ['yanlis', 'kilit_bitis', 'acilis', 'son', 'son_sayac', 'son_sayac_zaman', 'gram_min', 'gram_max', 'goz',
    'hedef_cevrim', 'makine', 'sayac_bas', 'sayac_bit', 'uretim', 'fire', 'fire_toplam', 'agirlik', 'cevrim'];

  var ROLLER = { MEYDANCI: ['Meydancı', 100], OPERATOR: ['Operatör', 200], YONETICI: ['Yönetici', 300], DENETLEYICI: ['Denetleyici', 400] };
  var DK = 60000, SAAT = 60 * DK, GUN = 24 * SAAT;
  var TURKIYE = 3 * SAAT;         // yaz saati yok; telefonun saat dilimine güvenilmez
  var TOLERANS_DK = 120;          // vardiya bitişinden 2 saat önce ve sonra girilen form biten vardiyaya yazılır
  var EN_ESKI = 3 * GUN;          // daha eski vardiyaya form girilmez, denetleyici düzeltir
  var OTURUM = 14 * GUN;
  var PIN_HANE = 4, PIN_HAK = 5, PIN_KILIT = 10 * DK;
  var EN_COK_URETIM = 4000;       // bir formda bunun üstü uyarıdır

  function Hata(mesaj, kod) { this.mesaj = mesaj; this.kod = kod || 'GECERSIZ'; }

  // ---- zaman ve vardiya ----
  function iki(n) { return (n < 10 ? '0' : '') + n; }
  function yerel(ms) { return new Date(ms + TURKIYE); }  // yalnız getUTC* ile okunur
  function gunYaz(ms) { var d = yerel(ms); return d.getUTCFullYear() + '-' + iki(d.getUTCMonth() + 1) + '-' + iki(d.getUTCDate()); }
  function saatYaz(ms) { var d = yerel(ms); return iki(d.getUTCHours()) + ':' + iki(d.getUTCMinutes()); }
  function zamanYaz(ms) { return gunYaz(ms) + ' ' + saatYaz(ms) + ':' + iki(yerel(ms).getUTCSeconds()); }
  function gunBasi(gun) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(gun || '');
    if (!p) throw new Hata('Gün okunamadı.');
    return Date.UTC(+p[1], p[2] - 1, +p[3]) - TURKIYE;
  }

  // Üretim günü D: GECE D 01-09, SABAH D 09-17, AKSAM D 17 - D+1 01 (paneldeki enj_uretim.vardiya_gunu ile aynı)
  var VARDIYALAR = { GECE: { ad: 'Gece', bas: 1 }, SABAH: { ad: 'Sabah', bas: 9 }, AKSAM: { ad: 'Akşam', bas: 17 } };
  function vardiyaBasi(v, gun) { return gunBasi(gun) + VARDIYALAR[v].bas * SAAT; }

  /** O an içinde bulunulan vardiya. */
  function vardiyaAni(ms) {
    var saat = yerel(ms).getUTCHours();
    if (saat < 1) return { vardiya: 'AKSAM', gun: gunYaz(ms - GUN) };
    return { vardiya: saat < 9 ? 'GECE' : saat < 17 ? 'SABAH' : 'AKSAM', gun: gunYaz(ms) };
  }

  /** Forma kendiliğinden yazılacak vardiya. 15:00 - 19:00 (ikisi dahil) Sabah, 23:00 - 03:00 Akşam, 07:00 - 11:00 Gece. */
  function otoVardiya(ms, toleransDk) {
    var t = toleransDk === undefined ? TOLERANS_DK : toleransDk;
    return vardiyaAni(ms - (t + 1) * DK);
  }

  /** Kişinin seçebileceği üç vardiya: her birinin en son başlamış örneği, en yenisi sonda. */
  function vardiyaSecenekleri(ms) {
    return Object.keys(VARDIYALAR).map(function (v) {
      var gun = gunYaz(ms);
      if (vardiyaBasi(v, gun) > ms) gun = gunYaz(ms - GUN);
      return { vardiya: v, gun: gun };
    }).sort(function (a, b) { return vardiyaBasi(a.vardiya, a.gun) - vardiyaBasi(b.vardiya, b.gun); });
  }

  function vardiyaDogrula(ms, v, gun) {
    if (!VARDIYALAR.hasOwnProperty(v)) throw new Hata('Vardiya seç.');
    var bas = vardiyaBasi(v, gun);
    if (bas > ms + 5 * DK) throw new Hata('Bu vardiya daha başlamadı.');
    if (ms - bas > EN_ESKI) throw new Hata('Bu vardiya çok eski, denetleyici eklemeli.');
  }

  // ---- sayılar ----
  /** "1.740" ve "1740" -> 1740; boş ya da bozuksa null. Eksi ve kesir kabul etmez. */
  function tamSayi(x) {
    var s = String(x === undefined || x === null ? '' : x).replace(/[.\s]/g, '');
    return /^\d{1,9}$/.test(s) ? parseInt(s, 10) : null;
  }
  function ondalik(x) {
    var s = String(x === undefined || x === null ? '' : x).trim().replace(',', '.');
    return /^\d{1,6}(\.\d+)?$/.test(s) ? parseFloat(s) : null;
  }
  /** Operatör virgülsüz yazarsa: 185 -> 18,5 ve 1395 -> 13,95. Bir iki haneli sayı olduğu gibi kalır. */
  function cevrimDuzelt(x) {
    var s = String(x === undefined || x === null ? '' : x).trim();
    if (/^\d{3,4}$/.test(s)) s = s.slice(0, 2) + '.' + s.slice(2);
    var n = ondalik(s);
    return n && n > 0 && n < 1000 ? n : null;
  }
  /** Serbest yazı: satır sonu yok, baştaki = + - @ atılır (Sheet formül sanmasın), boyu sınırlı. */
  function temiz(x, boy) {
    return String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, boy || 80);
  }

  /** Formun hesabı. hata: gönderilemez. uyarilar: gönderilir ama meydancıya işaretli düşer. Ekran ve sunucu aynısını kullanır. */
  function formBak(f, makine, kalip) {
    var bas = tamSayi(f.sayac_bas), bit = tamSayi(f.sayac_bit), fire = tamSayi(f.fire === '' || f.fire === undefined ? 0 : f.fire);
    var agirlik = ondalik(f.agirlik), cevrim = cevrimDuzelt(f.cevrim), u = [];
    var s = { bas: bas, bit: bit, fire: fire, agirlik: agirlik, cevrim: cevrim, uyarilar: u };
    function hata(alan, mesaj) { s.alan = alan; s.hata = mesaj; return s; }
    if (bas === null) return hata('bas', 'Başlangıç sayacını yaz.');
    if (bit === null) return hata('bit', 'Sayacı yaz.');
    if (bit < bas) return hata('bit', 'Sayaç başlangıçtan küçük olamaz.');
    s.uretim = bit - bas;
    if (!kalip) return hata('kalip', 'Kasa ebadını seç.');
    if (!agirlik) return hata('agirlik', 'Ağırlığı yaz.');
    if (!cevrim) return hata('cevrim', 'Çevrimi yaz.');
    if (fire === null) return hata('fire', 'Fireyi yaz.');
    if (fire > s.uretim) return hata('fire', 'Fire üretimden çok olamaz.');
    if (s.uretim === 0) u.push('Sayaç hiç ilerlememiş.');
    if (s.uretim > EN_COK_URETIM) u.push('Üretim ' + EN_COK_URETIM + ' adedi geçiyor, sayacı kontrol et.');
    if (kalip.gram_min && agirlik < kalip.gram_min) u.push('Ağırlık düşük, bu ebatta en az ' + kalip.gram_min + ' gr.');
    if (kalip.gram_max && agirlik > kalip.gram_max) u.push('Ağırlık yüksek, bu ebatta en çok ' + kalip.gram_max + ' gr.');
    var son = makine && makine.son_sayac;
    if (son !== '' && son !== null && son !== undefined && son !== bas) u.push('Başlangıç, önceki formun bitişiyle tutmuyor.');
    return s;
  }

  // ---- sunucu işlemleri ----
  function bul(liste, alan, deger) {
    for (var i = 0; i < liste.length; i++) if (String(liste[i][alan]) === String(deger)) return liste[i];
    return null;
  }
  function pinOzeti(o, pin, tuz) { return o.ozet('pin|' + tuz + '|' + pin); }
  function pinKur(o, kisi, pin, gecici) {
    kisi.pin_tuz = o.rastgele();
    kisi.pin_ozet = pinOzeti(o, pin, kisi.pin_tuz);
    kisi.pin_degismeli = gecici ? 'E' : 'H';
    kisi.yanlis = 0;
    kisi.kilit_bitis = 0;
  }
  function kolayPin(pin) { return /^(\d)\1+$/.test(pin) || '01234567890'.indexOf(pin) >= 0 || '09876543210'.indexOf(pin) >= 0; }
  function geciciPin(o) {
    for (;;) {
      var h = o.ozet(o.rastgele()).replace(/\D/g, '');
      if (h.length >= PIN_HANE && !kolayPin(h.slice(0, PIN_HANE))) return h.slice(0, PIN_HANE);
    }
  }
  function oturumlariKapat(o, kisiNo, haric) {
    o.db.oku('Oturumlar').forEach(function (s) {
      if (s.kisi_no === kisiNo && s.ozet !== haric && s.son) { s.son = 0; o.db.guncelle('Oturumlar', s); }
    });
  }
  function yaz(o, kisi, islem, ayrinti) {
    o.db.ekle('Gunluk', { zaman: zamanYaz(o.simdi()), kisi_no: kisi ? kisi.no : '', kisi_ad: kisi ? kisi.ad : '', islem: islem, ayrinti: temiz(ayrinti, 200) });
  }
  function ozetKisi(k) { return { no: k.no, ad: k.ad, rol: k.rol, rol_ad: ROLLER[k.rol][0], pin_degismeli: k.pin_degismeli === 'E' }; }

  function giris(o, v) {
    var k = bul(o.db.oku('Kisiler'), 'no', String(v.no || '').trim()), simdi = o.simdi(), red = new Hata('Numara ya da PIN yanlış.', 'HATALI');
    if (!k || k.durum !== 'AKTIF' || !k.pin_ozet) throw red;
    if (k.kilit_bitis > simdi) throw new Hata('Çok yanlış denendi. ' + Math.ceil((k.kilit_bitis - simdi) / DK) + ' dakika sonra dene ya da yöneticiden yeni PIN iste.', 'KILITLI');
    if (pinOzeti(o, String(v.pin || ''), k.pin_tuz) !== k.pin_ozet) {
      k.yanlis = (k.yanlis || 0) + 1;
      if (k.yanlis >= PIN_HAK) { k.yanlis = 0; k.kilit_bitis = simdi + PIN_KILIT; yaz(o, k, 'PIN kilitlendi', PIN_HAK + ' yanlış deneme'); }
      o.db.guncelle('Kisiler', k);
      throw red;
    }
    k.yanlis = 0; k.kilit_bitis = 0; k.son_giris = zamanYaz(simdi);
    o.db.guncelle('Kisiler', k);
    var anahtar = o.rastgele() + o.rastgele();
    o.db.ekle('Oturumlar', { ozet: o.ozet('oturum|' + anahtar), kisi_no: k.no, acilis: simdi, son: simdi + OTURUM });
    var s = ozetKisi(k);
    s.anahtar = anahtar;
    return s;
  }

  function oturum(o, anahtar) {
    var yok = new Hata('Oturumun kapandı, yeniden gir.', 'OTURUM');
    if (!anahtar) throw yok;
    var s = bul(o.db.oku('Oturumlar'), 'ozet', o.ozet('oturum|' + anahtar));
    if (!s || s.son <= o.simdi()) throw yok;
    var k = bul(o.db.oku('Kisiler'), 'no', s.kisi_no);
    if (!k || k.durum !== 'AKTIF') throw yok;
    return { kisi: k, kayit: s };
  }

  function pinDegistir(o, v, k, kayit) {
    var yeni = String(v.yeni || '');
    if (pinOzeti(o, String(v.eski || ''), k.pin_tuz) !== k.pin_ozet) {
      k.yanlis = (k.yanlis || 0) + 1;
      if (k.yanlis >= PIN_HAK) { k.yanlis = 0; k.kilit_bitis = o.simdi() + PIN_KILIT; oturumlariKapat(o, k.no); }
      o.db.guncelle('Kisiler', k);
      throw new Hata('Şimdiki PIN yanlış.');
    }
    if (!/^\d+$/.test(yeni) || yeni.length !== PIN_HANE) throw new Hata('Yeni PIN ' + PIN_HANE + ' rakam olmalı.');
    if (yeni === String(v.eski)) throw new Hata('Yeni PIN eskisinden farklı olmalı.');
    if (kolayPin(yeni)) throw new Hata('Bu PIN çok kolay, başka bir tane seç.');
    pinKur(o, k, yeni, false);
    o.db.guncelle('Kisiler', k);
    oturumlariKapat(o, k.no, kayit.ozet);
    yaz(o, k, 'PIN değiştirdi', '');
    return ozetKisi(k);
  }

  function acikKaliplar(o) { return o.db.oku('Kaliplar').filter(function (x) { return x.durum !== 'PASIF'; }); }

  function formAc(o, v, k) {
    var simdi = o.simdi(), benim = [];  // kişinin son 7 günde form girdiği son iki makine (atama yazılınca atanan makineler olacak)
    o.db.oku('Formlar').slice().reverse().forEach(function (f) {
      if (f.kisi_no === k.no && benim.length < 2 && benim.indexOf(f.makine) < 0 && simdi - gunBasi(f.gun) < 7 * GUN) benim.push(f.makine);
    });
    return {
      zaman: simdi,
      makineler: o.db.oku('Makineler').map(function (m) {
        return { no: +m.no, marka: m.marka, durum: m.durum, kalip: m.kalip || '', son_sayac: m.son_sayac };
      }),
      kaliplar: acikKaliplar(o).map(function (x) { return { kod: x.kod, ebat: x.ebat, gram_min: x.gram_min, gram_max: x.gram_max }; }),
      benim: benim.sort(function (a, b) { return a - b; })
    };
  }

  function formGonder(o, v, k) {
    var simdi = o.simdi(), kimlik = temiz(v.kimlik, 60);
    if (!/^[A-Za-z0-9]{12,60}$/.test(kimlik)) throw new Hata('Form kimliği eksik.');
    var formlar = o.db.oku('Formlar'), eski = bul(formlar, 'kimlik', kimlik);
    if (eski) {  // aynı form ikinci kez geldi (cevap yolda kaybolmuş): yeniden yazılmaz
      if (eski.kisi_no !== k.no) throw new Hata('Form kimliği kullanılmış.');
      return { tekrar: true, uretim: eski.uretim, uyarilar: [] };
    }
    vardiyaDogrula(simdi, v.vardiya, v.gun);
    var m = bul(o.db.oku('Makineler'), 'no', v.makine);
    if (!m) throw new Hata('Makineyi seç.');
    var kaliplar = acikKaliplar(o), kalip = bul(kaliplar, 'kod', m.kalip) || bul(kaliplar, 'kod', v.kalip);  // takılı kalıp önce gelir
    var b = formBak(v, m, kalip);
    if (b.hata) throw new Hata(b.hata);
    // Telefonda bekleyen form: giriş anı telefondan gelir, ama gelecekte ya da çok eskide olamaz
    var giris = Number(v.giris_zamani) || simdi;
    if (giris > simdi || simdi - giris > EN_ESKI) giris = simdi;
    var toplam = b.fire;
    formlar.forEach(function (f) { if (f.gun === v.gun && f.vardiya === v.vardiya && +f.makine === +m.no && f.durum !== 'IPTAL') toplam += f.fire || 0; });
    var oto = otoVardiya(giris), elle = v.vardiya_secim === 'ELLE';
    if (elle && (oto.vardiya !== v.vardiya || oto.gun !== v.gun)) b.uyarilar.push('Vardiyayı operatör seçti.');
    o.db.ekle('Formlar', {
      kimlik: kimlik, kayit_zamani: zamanYaz(simdi), giris_zamani: zamanYaz(giris), gun: v.gun, vardiya: v.vardiya, vardiya_secim: elle ? 'ELLE' : 'OTO',
      kisi_no: k.no, kisi_ad: k.ad, makine: +m.no, kalip: kalip.ebat, sayac_bas: b.bas, sayac_bit: b.bit, uretim: b.uretim,
      fire: b.fire, fire_toplam: toplam, agirlik: b.agirlik, cevrim: b.cevrim, uyari: b.uyarilar.join(' '), durum: 'BEKLIYOR', onaylayan: ''
    });
    // Telefonda bekleyip geç gelen form, daha yeni bir sayacın üstüne yazmaz
    if (giris >= (m.son_sayac_zaman || 0)) { m.son_sayac = b.bit; m.son_sayac_zaman = giris; o.db.guncelle('Makineler', m); }
    return { uretim: b.uretim, uyarilar: b.uyarilar, son_sayac: m.son_sayac };
  }

  function kisiler(o) {
    var simdi = o.simdi();
    return {
      kisiler: o.db.oku('Kisiler').map(function (k) {
        var s = ozetKisi(k);
        s.durum = k.durum; s.kilitli = k.kilit_bitis > simdi; s.son_giris = k.son_giris;
        return s;
      }).sort(function (a, b) { return a.no - b.no; }),
      gunluk: o.db.oku('Gunluk').slice(-15).reverse().map(function (g) { return { zaman: g.zaman, kisi_ad: g.kisi_ad, islem: g.islem, ayrinti: g.ayrinti }; })
    };
  }
  function kisiEkle(o, v, k) {
    var ad = temiz(v.ad, 60);
    if (ad.length < 3) throw new Hata('Ad soyad yaz.');
    if (!ROLLER.hasOwnProperty(v.rol)) throw new Hata('Rol seç.');
    var taban = ROLLER[v.rol][1], no = taban + 1;
    o.db.oku('Kisiler').forEach(function (x) { if (+x.no > taban && +x.no < taban + 100 && +x.no >= no) no = +x.no + 1; });  // numara yeniden kullanılmaz
    if (no >= taban + 100) throw new Hata('Bu rolde numara kalmadı.');
    var yeni = { no: String(no), ad: ad, rol: v.rol, durum: 'AKTIF', son_giris: '' }, pin = geciciPin(o);
    pinKur(o, yeni, pin, true);
    o.db.ekle('Kisiler', yeni);
    yaz(o, k, 'Kişi ekledi', no + ' ' + ad);
    return { no: yeni.no, gecici_pin: pin };
  }
  function hedefKisi(o, v) {
    var h = bul(o.db.oku('Kisiler'), 'no', v.no);
    if (!h) throw new Hata('Kişi bulunamadı.');
    return h;
  }
  function kisiPin(o, v, k) {
    var h = hedefKisi(o, v), pin = geciciPin(o);
    pinKur(o, h, pin, true);
    o.db.guncelle('Kisiler', h);
    oturumlariKapat(o, h.no);
    yaz(o, k, 'Yeni PIN verdi', h.no + ' ' + h.ad);
    return { no: h.no, gecici_pin: pin };
  }
  function kisiKilitAc(o, v, k) {
    var h = hedefKisi(o, v);
    h.yanlis = 0; h.kilit_bitis = 0;
    o.db.guncelle('Kisiler', h);
    yaz(o, k, 'Kilit açtı', h.no + ' ' + h.ad);
    return { no: h.no };
  }
  function kisiDurum(o, v, k) {
    var h = hedefKisi(o, v);
    if (v.durum !== 'AKTIF' && v.durum !== 'PASIF') throw new Hata('Durum seç.');
    if (h.no === k.no) throw new Hata('Kendini pasife alamazsın.');
    h.durum = v.durum;
    o.db.guncelle('Kisiler', h);
    if (v.durum === 'PASIF') oturumlariKapat(o, h.no);
    yaz(o, k, v.durum === 'PASIF' ? 'Pasife aldı' : 'Aktif etti', h.no + ' ' + h.ad);
    return { no: h.no, durum: h.durum };
  }

  // İşlem adı -> [fonksiyon, izinli roller (boş: giriş yapmış herkes)]. Listede olmayan işlem yoktur.
  var ISLEMLER = {
    ben: [function (o, v, k) { return ozetKisi(k); }],
    pin_degistir: [pinDegistir],
    cikis: [function (o, v, k, kayit) { kayit.son = 0; o.db.guncelle('Oturumlar', kayit); return {}; }],
    form_ac: [formAc, ['OPERATOR']],
    form_gonder: [formGonder, ['OPERATOR']],
    kisiler: [kisiler, ['YONETICI']],
    kisi_ekle: [kisiEkle, ['YONETICI']],
    kisi_pin: [kisiPin, ['YONETICI']],
    kisi_kilit_ac: [kisiKilitAc, ['YONETICI']],
    kisi_durum: [kisiDurum, ['YONETICI']]
  };
  var PIN_DEGISMEDEN = ['ben', 'pin_degistir', 'cikis'];

  /** Tek giriş kapısı. Her zaman nesne döner; hata {hata, kod} olur. Beklenmeyen hatanın ayrıntısı dışarı verilmez. */
  function istek(ortam, v) {
    try {
      v = v && typeof v === 'object' ? v : {};
      if (v.islem === 'giris') return giris(ortam, v);
      var t = ISLEMLER.hasOwnProperty(v.islem) ? ISLEMLER[v.islem] : null;
      if (!t) throw new Hata('Bilinmeyen işlem.');
      var s = oturum(ortam, v.anahtar);
      if (s.kisi.pin_degismeli === 'E' && PIN_DEGISMEDEN.indexOf(v.islem) < 0) throw new Hata('Önce PIN\'ini değiştir.', 'PIN_DEGISMELI');
      if (t[1] && t[1].indexOf(s.kisi.rol) < 0) throw new Hata('Bu işlem için yetkin yok.', 'YETKI');
      return t[0](ortam, v, s.kisi, s.kayit);
    } catch (h) {
      if (h instanceof Hata) return { hata: h.mesaj, kod: h.kod };
      if (ortam.hataYaz) ortam.hataYaz(h);
      return { hata: 'Sunucuda bir sorun oldu, yeniden dene.', kod: 'SUNUCU' };
    }
  }

  // ---- ilk kurulum ----
  var EBATLAR = [['30x40x10', 220, 342], ['30x40x14', 248, 552], ['30x40x15', 344, 369], ['30x40x18', 369, 429], ['30x40x22', 457, 594],
    ['30x50x11', 323, 393], ['30x50x12', 334, 411], ['30x50x14', 407, 461], ['30x50x18', 444, 536], ['30x50x22', 442, 617],
    ['35x50x16', 539, 685], ['35x50x26', 1023, 1172], ['35x50x30', 1064, 1356], ['40x60x18', 528, 685]];
  function markaBul(no) { return no <= 3 ? 'Yizumi' : no === 13 ? 'Ekin' : 'Haitian'; }

  /** Boş tabloları doldurur, dolu olana dokunmaz. İlk yöneticinin geçici PIN'ini döner (kişi varsa null). */
  function kur(o, yoneticiAd) {
    if (!o.db.oku('Makineler').length) {
      for (var no = 1; no <= 13; no++) {
        o.db.ekle('Makineler', { no: String(no), marka: markaBul(no), model: '', durum: 'CALISIYOR', kalip: '', son_sayac: '', son_sayac_zaman: 0 });
      }
    }
    if (!o.db.oku('Kaliplar').length) {
      EBATLAR.forEach(function (e, i) {
        o.db.ekle('Kaliplar', { kod: 'K-' + iki(i + 1), ebat: e[0], gram_min: e[1], gram_max: e[2], goz: 1, hedef_cevrim: 0, durum: 'AKTIF' });
      });
    }
    if (o.db.oku('Kisiler').length) return null;
    return kisiEkle(o, { ad: yoneticiAd || 'İlk yönetici', rol: 'YONETICI' }, null);
  }

  return {
    TABLOLAR: TABLOLAR, SAYILAR: SAYILAR, ROLLER: ROLLER, VARDIYALAR: VARDIYALAR, PIN_HANE: PIN_HANE, istek: istek, kur: kur, pinKur: pinKur,
    vardiyaAni: vardiyaAni, otoVardiya: otoVardiya, vardiyaSecenekleri: vardiyaSecenekleri, formBak: formBak, cevrimDuzelt: cevrimDuzelt,
    tamSayi: tamSayi, saatYaz: saatYaz, gunYaz: gunYaz
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Cekirdek;
