/* Ekranlar. Veri hep Hat'tan gelir, hesap hep Cekirdek'te yapılır; burada yalnız gösterim var. */
(function () {
  'use strict';
  var kok = document.getElementById('uygulama'), oturum = Hat.oku('enj_oturum', null), form = null;

  // ---- küçük yardımcılar ----
  function el(ad, ozellik, cocuklar) {
    var e = document.createElement(ad);
    Object.keys(ozellik || {}).forEach(function (a) {
      var v = ozellik[a];
      if (a === 'metin') e.textContent = v;
      else if (a.slice(0, 2) === 'on') e.addEventListener(a.slice(2), v);
      else if (a === 'value' || a === 'disabled' || a === 'hidden' || a === 'selected') e[a] = v;
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(a, v === true ? '' : v);
    });
    (cocuklar || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function goster(parcalar) { kok.replaceChildren.apply(kok, parcalar.filter(Boolean)); }
  function sayi(n) { return Number(n).toLocaleString('tr-TR'); }
  function tarih(gun) { return gun.split('-').reverse().join('.'); }
  function haber(sinif, metin) { return el('p', { class: 'haber ' + sinif, role: sinif === 'hata' ? 'alert' : 'status', metin: metin }); }
  function dugme(metin, sinif, tikla) { return el('button', { type: 'button', class: 'dugme ' + (sinif || ''), metin: metin, onclick: tikla }); }
  function alan(id, etiket, ozellik) {
    var o = { id: id, class: 'giris', type: 'text' };
    Object.keys(ozellik || {}).forEach(function (a) { o[a] = ozellik[a]; });
    var g = el('input', o);
    return { giris: g, kutu: el('div', { class: 'alan' }, [el('label', { for: id, metin: etiket }), g]) };
  }
  /** PIN alanı: yanındaki düğme rakamları gösterir, bir daha basınca gizler. */
  function pinAlani(id, etiket, tamamla, hane) {
    var a = alan(id, etiket, { type: 'password', inputmode: 'numeric', maxlength: hane, autocomplete: tamamla, class: 'giris buyuk pin' });
    var goz = dugme('Göster', 'goz', function () {
      var acik = a.giris.type === 'text';
      a.giris.type = acik ? 'password' : 'text';
      goz.textContent = acik ? 'Göster' : 'Gizle';
      goz.setAttribute('aria-label', acik ? 'PIN\'i göster' : 'PIN\'i gizle');
    });
    goz.setAttribute('aria-label', 'PIN\'i göster');
    a.kutu.appendChild(el('div', { class: 'pin-satir' }, [a.giris, goz]));
    return a;
  }
  /** PIN uygulamada saklanmaz, cihazın şifre kasasına verilir; cihaz kişiye sorar, sonraki girişte kendisi doldurur. */
  var KASA_VAR = !!(window.PasswordCredential && navigator.credentials), kaydedilsin = false;
  function kasayaVer(no, pin) {
    if (!kaydedilsin) return;
    try { navigator.credentials.store(new PasswordCredential({ id: no, password: pin, name: oturum.ad })).catch(function () {}); } catch (h) { /* kaydedilemezse giriş yine sürer */ }
  }
  function ust() {
    return el('header', { class: 'ust' }, [
      el('img', { src: 'resim/logo.webp', alt: 'Rulmaksan', class: 'logo' }), el('strong', { metin: 'Enjeksiyon takip' }),
      el('span', { class: 'kisi', metin: oturum.ad }), dugme('Çıkış', 'cikis', cik)]);
  }
  function denemeNotu() {
    return AYAR.sunucu ? null : el('p', { class: 'deneme', metin: 'Deneme modu: kayıtlar yalnız bu cihazda. Operatör 201, yönetici 301, PIN ' + Deneme.PIN + '.' });
  }
  function cik() { Hat.cikis(); oturum = null; form = null; girisEkrani(); }
  /** Oturum düştüyse giriş ekranına döner. */
  function oturumBak(c) {
    if (c.kod === 'OTURUM') { Hat.yaz('enj_oturum', null); oturum = null; form = null; girisEkrani(c.hata); return true; }
    if (c.kod === 'PIN_DEGISMELI') { pinEkrani(); return true; }
    return false;
  }

  // ---- giriş ----
  function girisEkrani(mesaj) {
    var an = Cekirdek.vardiyaAni(Hat.simdi()).vardiya, v = Cekirdek.VARDIYALAR[an];
    function saat(s) { return (s % 24 < 10 ? '0' : '') + s % 24 + ':00'; }
    var no = alan('no', 'Personel numaran', { inputmode: 'numeric', autocomplete: 'username', placeholder: 'Örnek: 201', class: 'giris buyuk' });
    // Eskiden 6 haneli PIN verilmişti: ilk girişte o da yazılabilsin diye alan 6 rakam alır
    var pin = pinAlani('pin', 'PIN, ' + Cekirdek.PIN_HANE + ' rakam', 'current-password', 6), kaydet = el('input', { type: 'checkbox', id: 'kaydet' });
    var yer = el('div', {}, [mesaj ? haber('hata', mesaj) : null]), gir = el('button', { type: 'submit', class: 'dugme ana', metin: 'Giriş yap' });
    goster([
      el('header', { class: 'karsilama' }, [el('img', { src: 'resim/logo.webp', alt: 'Rulmaksan', class: 'logo iri' }),
        el('h1', { metin: 'Enjeksiyon takip' }), el('p', { metin: 'Şimdi ' + v.ad.toLocaleLowerCase('tr') + ' vardiyası, ' + saat(v.bas) + ' – ' + saat(v.bas + 8) })]),
      el('form', { class: 'govde dar', onsubmit: function (e) {
        e.preventDefault();
        if (!no.giris.value.trim() || !pin.giris.value) { yer.replaceChildren(haber('hata', 'Numaranı ve PIN\'ini yaz.')); return; }
        gir.disabled = true; gir.textContent = 'Giriliyor…';
        Hat.giris(no.giris.value.trim(), pin.giris.value).then(function (c) {
          if (c.hata) { gir.disabled = false; gir.textContent = 'Giriş yap'; pin.giris.value = ''; yer.replaceChildren(haber('hata', c.hata)); return; }
          oturum = c;
          kaydedilsin = kaydet.checked;
          if (!c.pin_degismeli) kasayaVer(c.no, pin.giris.value);  // geçici PIN kaydedilmez, yenisi kaydedilir
          ac();
        });
      } }, [no.kutu, pin.kutu,
        KASA_VAR ? el('label', { class: 'isaret', for: 'kaydet' }, [kaydet, 'PIN\'imi bu cihazda kaydet'])
          : el('p', { class: 'soluk', metin: 'PIN\'ini kaydetmek istersen telefonun sorduğunda Kaydet\'e bas.' }),
        yer, gir,
        el('p', { class: 'soluk', metin: 'PIN\'ini unuttuysan yöneticin yenisini verir. 5 yanlış denemede giriş 10 dakika kapanır.' }), denemeNotu()])
    ]);
  }

  function pinEkrani() {
    var eski = pinAlani('eski', 'Sana verilen PIN', 'current-password', 6), yer = el('div');
    var yeni = pinAlani('yeni', 'Yeni PIN, ' + Cekirdek.PIN_HANE + ' rakam', 'new-password', Cekirdek.PIN_HANE), tekrar = pinAlani('tekrar', 'Yeni PIN, bir daha', 'new-password', Cekirdek.PIN_HANE);
    goster([ust(), el('form', { class: 'govde dar', onsubmit: function (e) {
      e.preventDefault();
      if (yeni.giris.value !== tekrar.giris.value) { yer.replaceChildren(haber('hata', 'İki yeni PIN aynı değil.')); return; }
      Hat.istek('pin_degistir', { eski: eski.giris.value, yeni: yeni.giris.value }).then(function (c) {
        if (c.kod === 'OTURUM' && oturumBak(c)) return;
        if (c.hata) { yer.replaceChildren(haber('hata', c.hata)); return; }
        oturum.pin_degismeli = false;
        Hat.yaz('enj_oturum', oturum);
        kasayaVer(oturum.no, yeni.giris.value);
        ac();
      });
    } }, [el('h1', { metin: 'PIN\'ini değiştir' }), el('p', { class: 'soluk', metin: 'Yalnız senin bileceğin bir PIN seç.' }), eski.kutu, yeni.kutu, tekrar.kutu, yer,
      el('button', { type: 'submit', class: 'dugme ana', metin: 'Kaydet ve devam et' })])]);
  }

  function bekleEkrani() {
    goster([ust(), el('main', { class: 'govde dar' }, [el('h1', { metin: oturum.rol_ad }), el('p', { metin: 'Bu ekran hazırlanıyor. Şimdilik operatör formu ve kişiler açık.' }), denemeNotu()])]);
  }

  function ac() {
    if (!oturum) return girisEkrani();
    if (oturum.pin_degismeli) return pinEkrani();
    if (oturum.rol === 'OPERATOR') return formAc();
    if (oturum.rol === 'YONETICI') return kisilerAc();
    bekleEkrani();
  }

  // ---- operatör formu ----
  var BOS = { kalip: '', sayac_bas: '', sayac_bit: '', agirlik: '', cevrim: '', fire: '0' };
  function taslakAdi() { return oturum.no + '|' + form.makine; }
  function taslakYaz() {
    var t = Hat.oku('enj_taslak', {}), dolu = form.deger.sayac_bit || form.deger.agirlik || form.deger.cevrim || form.deger.fire !== '0';
    if (dolu) t[taslakAdi()] = { zaman: Hat.simdi(), deger: form.deger }; else delete t[taslakAdi()];
    Hat.yaz('enj_taslak', t);
  }
  function makine(no) { return form.liste.makineler.filter(function (m) { return m.no === no; })[0]; }
  function kalipBul(kod) { return form.liste.kaliplar.filter(function (k) { return k.kod === kod; })[0] || null; }

  function formAc() {
    var eski = Hat.oku('enj_liste', null);
    goster([ust(), el('main', { class: 'govde' }, [el('p', { role: 'status', metin: 'Açılıyor…' })])]);
    Hat.bosalt().then(function () { return Hat.istek('form_ac'); }).then(function (c) {
      if (oturumBak(c)) return;
      if (c.hata && (!eski || eski.no !== oturum.no)) {
        goster([ust(), el('main', { class: 'govde dar' }, [haber('hata', c.hata), dugme('Yeniden dene', 'ana', formAc)])]);
        return;
      }
      if (c.hata) c = eski.liste; else Hat.yaz('enj_liste', { no: oturum.no, liste: c });
      form = { liste: c, makine: 0, hepsi: !c.benim.length, elle: false, deger: null, haber: null };
      otoSec();
      if (c.benim.length) makineSec(c.benim[0]); else formCiz();
    });
  }
  function otoSec() { form.elle = false; form.vardiya = Cekirdek.otoVardiya(Hat.simdi()); }
  function makineSec(no) {
    form.makine = no; form.hepsi = false; form.basYaz = false; form.haber = null;
    var m = makine(no), t = Hat.oku('enj_taslak', {})[taslakAdi()];
    form.deger = {};
    Object.keys(BOS).forEach(function (a) { form.deger[a] = BOS[a]; });
    if (t && Hat.simdi() - t.zaman < 12 * 3600000) {
      form.deger = t.deger;
      form.haber = haber('bilgi', 'Yarım kalan formun geri geldi.');
    }
    if (m.son_sayac !== '' && !form.deger.sayac_bas) form.deger.sayac_bas = String(m.son_sayac);
    if (kalipBul(m.kalip)) form.deger.kalip = m.kalip;
    formCiz();
  }

  function vardiyaKutusu() {
    var simdi = Hat.simdi(), s = form.vardiya, yol = Cekirdek.vardiyaSecenekleri(simdi);
    // Form açıkken yeni vardiya başladıysa seçili olan listede kalmalı
    if (!yol.some(function (x) { return x.vardiya === s.vardiya && x.gun === s.gun; })) yol = yol.filter(function (x) { return x.vardiya !== s.vardiya; }).concat([s]);
    var ad = Cekirdek.VARDIYALAR[s.vardiya].ad.toLocaleLowerCase('tr');
    return el('fieldset', { class: 'vardiya' }, [el('legend', { metin: 'Vardiya' }),
      el('div', { class: 'uclu' }, yol.map(function (x) {
        var secili = x.vardiya === s.vardiya && x.gun === s.gun;
        return el('button', { type: 'button', class: 'sec', 'aria-pressed': String(secili), onclick: function () { form.vardiya = x; form.elle = true; formCiz(); } },
          [el('strong', { metin: Cekirdek.VARDIYALAR[x.vardiya].ad }), el('span', { metin: tarih(x.gun).slice(0, 5) })]);
      })),
      el('p', { class: 'soluk', metin: form.elle ? 'Vardiyayı sen seçtin.' : 'Saate göre ' + ad + ' seçildi. Yanlışsa değiştir.' })]);
  }

  function makineDugmesi(m) {
    var durum = { ARIZALI: 'Arızalı', KAPALI: 'Kapalı' }[m.durum], k = kalipBul(m.kalip);
    return el('button', { type: 'button', class: 'sec', 'aria-pressed': String(m.no === form.makine), onclick: function () { makineSec(m.no); } },
      [el('strong', { metin: 'Enjeksiyon ' + m.no }), el('span', { metin: durum || (k ? k.ebat.replace(/x/g, '×') : m.marka) })]);
  }

  function formCiz() {
    var l = form.liste, m = form.makine ? makine(form.makine) : null;
    var gosterilen = form.hepsi ? l.makineler : l.makineler.filter(function (x) { return l.benim.indexOf(x.no) >= 0 || x.no === form.makine; });
    goster([ust(),
      el('div', { class: 'baslik' }, [el('h1', { metin: 'Vardiya formu' }), denemeNotu(), bekleyenKutusu(), vardiyaKutusu(),
        el('div', { class: 'makineler', role: 'group', 'aria-label': 'Makine' }, gosterilen.map(makineDugmesi).concat(
          form.hepsi ? [] : [dugme('Başka makine', 'ikincil', function () { form.hepsi = true; formCiz(); })]))]),
      el('main', { class: 'govde' }, m && !form.hepsi ? formAlanlari(m) : [form.haber, el('p', { metin: 'Önce makineyi seç.' })])
    ]);
  }

  function bekleyenKutusu() {
    var l = Hat.bekleyenler(oturum.no), hatali = l.filter(function (f) { return f.hata; }), n = l.length - hatali.length;
    if (!l.length) return null;
    return el('div', { class: 'bekleyen' }, [
      n ? el('p', { role: 'status', metin: n + ' form telefonda bekliyor, bağlantı gelince gidecek.' }) : null].concat(hatali.map(function (f) {
      return el('div', { class: 'satir' }, [el('p', { metin: 'Enjeksiyon ' + f.form.makine + ' formu alınmadı: ' + f.hata + ' Sayaç ' + sayi(f.form.sayac_bit) + '.' }),
        dugme('Gördüm, kaldır', 'ikincil', function () { Hat.kaldir(f.form.kimlik); formCiz(); })]);
    })));
  }

  function formAlanlari(m) {
    var d = form.deger, takili = kalipBul(m.kalip), uretim = el('p', { class: 'sonuc', 'aria-live': 'polite' }), uyari = el('div', { 'aria-live': 'polite' }), gonder = dugme('Formu gönder', 'ana', yolla);
    var hataYeri = el('div');
    function yazan(ad) { return function (e) { d[ad] = e.target.value; taslakYaz(); bak(); }; }
    function bak() {
      var s = Cekirdek.formBak(d, m, kalipBul(d.kalip));
      uretim.className = 'sonuc' + (s.alan === 'bit' && d.sayac_bit ? ' kotu' : '');
      uretim.textContent = s.alan === 'bit' && d.sayac_bit ? s.hata : s.uretim === undefined ? '' : 'Üretim: ' + sayi(s.uretim) + ' adet';
      uyari.replaceChildren.apply(uyari, s.hata ? [] : s.uyarilar.map(function (u) { return haber('uyari', u); }));
      gonder.textContent = !s.hata && s.uyarilar.length ? 'Doğru, yine de gönder' : 'Formu gönder';
      hataYeri.replaceChildren();
      return s;
    }
    function yolla() {
      var s = bak();
      if (s.hata) {
        hataYeri.replaceChildren(haber('hata', s.hata));
        var g = document.getElementById(s.alan);
        if (g) g.focus();
        return;
      }
      var gidecek = { makine: m.no, gun: form.vardiya.gun, vardiya: form.vardiya.vardiya, vardiya_secim: form.elle ? 'ELLE' : 'OTO', kalip: d.kalip,
        sayac_bas: s.bas, sayac_bit: s.bit, agirlik: s.agirlik, cevrim: s.cevrim, fire: s.fire };
      gonder.disabled = true; gonder.textContent = 'Gönderiliyor…';
      Hat.formKoy(gidecek).then(function (c) {
        if (c.hata) {  // sunucu almadı: yazılanlar ekranda kalır, bekleyen listesinde tutulmaz
          Hat.bekleyenler(oturum.no).forEach(function (f) { if (f.form.kimlik === gidecek.kimlik) Hat.kaldir(gidecek.kimlik); });
          formCiz();
          document.querySelector('main').prepend(haber('hata', c.hata));
          return;
        }
        // Sonraki form bu sayaçtan başlar; bağlantı yokken de listede dursun
        m.son_sayac = s.bit;
        if (form.liste.benim.indexOf(m.no) < 0) form.liste.benim = form.liste.benim.concat([m.no]).slice(-2);
        Hat.yaz('enj_liste', { no: oturum.no, liste: form.liste });
        form.deger = Object.assign({}, BOS);
        taslakYaz();
        otoSec();
        makineSec(m.no);
        form.bekledi = !!c.bekliyor;
        form.haber = haber(c.bekliyor ? 'bilgi' : 'tamam', c.bekliyor ? 'Bağlantı yok. Enjeksiyon ' + m.no + ' formu telefonda bekliyor, bağlantı gelince kendiliğinden gidecek.' :
          'Enjeksiyon ' + m.no + ' formu kaydedildi, ' + sayi(s.uretim) + ' adet. Meydancı onayı bekliyor.');
        formCiz();
        window.scrollTo(0, 0);
      });
    }

    var bit = alan('bit', 'Sayaç şimdi kaç?', { inputmode: 'numeric', autocomplete: 'off', value: d.sayac_bit, oninput: yazan('sayac_bit'), class: 'giris buyuk' });
    var agirlik = alan('agirlik', 'Ağırlık, gr', { inputmode: 'decimal', autocomplete: 'off', value: d.agirlik, oninput: yazan('agirlik') });
    var cevrim = alan('cevrim', 'Çevrim, sn', { inputmode: 'decimal', autocomplete: 'off', value: d.cevrim, oninput: yazan('cevrim'), onchange: function (e) {
      var n = Cekirdek.cevrimDuzelt(e.target.value);  // 1395 -> 13,95
      if (n) { e.target.value = d.cevrim = String(n).replace('.', ','); taslakYaz(); }
    } });
    var fire = el('input', { id: 'fire', class: 'giris buyuk orta', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: d.fire, oninput: yazan('fire') });
    function fireOyna(n) { fire.value = d.fire = String(Math.max(0, (Cekirdek.tamSayi(d.fire) || 0) + n)); taslakYaz(); bak(); }
    var basAcik = form.basYaz || m.son_sayac === '';
    var parcalar = [form.haber,
      el('div', { class: 'kart makine' }, [el('img', { src: 'resim/' + m.marka.toLowerCase() + '.webp', alt: '', width: 148, height: 50 }),
        el('div', {}, [el('strong', { metin: 'Enjeksiyon ' + m.no }), el('span', { class: 'soluk', metin: takili ? 'Takılı kalıp ' + takili.ebat.replace(/x/g, '×') : m.marka })])]),
      takili ? null : el('div', { class: 'alan' }, [el('label', { for: 'kalip', metin: 'Kasa ebadı' }), el('select', { id: 'kalip', class: 'giris', onchange: yazan('kalip') },
        [el('option', { value: '', metin: 'Seç' })].concat(form.liste.kaliplar.map(function (k) { return el('option', { value: k.kod, selected: k.kod === d.kalip, metin: k.ebat.replace(/x/g, '×') }); })))]),
      basAcik ? alan('bas', 'Sayaç başlangıcı', { inputmode: 'numeric', autocomplete: 'off', value: d.sayac_bas, oninput: yazan('sayac_bas') }).kutu :
        el('div', { class: 'kart satir' }, [el('span', { metin: 'Sayaç başlangıcı' }), el('strong', { class: 'iri', metin: sayi(d.sayac_bas) }),
          dugme('Değiştir', 'ikincil', function () { form.basYaz = true; formCiz(); document.getElementById('bas').focus(); })]),
      el('div', { class: 'alan' }, [bit.kutu, uretim]),
      el('div', { class: 'ikili' }, [agirlik.kutu, cevrim.kutu]),
      el('div', { class: 'alan' }, [el('label', { for: 'fire', metin: 'Fire, adet' }), el('div', { class: 'fire' }, [
        el('button', { type: 'button', class: 'dugme ikincil artieksi', 'aria-label': 'Fireyi bir azalt', metin: '−', onclick: function () { fireOyna(-1); } }), fire,
        el('button', { type: 'button', class: 'dugme ikincil artieksi', 'aria-label': 'Fireyi bir artır', metin: '+', onclick: function () { fireOyna(1); } })])]),
      uyari, hataYeri, gonder,
      el('p', { class: 'soluk', metin: 'İnternet yoksa form telefonda bekler, bağlantı gelince kendiliğinden gider.' })];
    bak();
    return parcalar.filter(Boolean);
  }

  // ---- yönetici: kişiler ----
  function kisilerAc(mesaj) {
    Hat.istek('kisiler').then(function (c) {
      if (oturumBak(c)) return;
      if (c.hata) { goster([ust(), el('main', { class: 'govde dar' }, [haber('hata', c.hata), dugme('Yeniden dene', 'ana', function () { kisilerAc(); })])]); return; }
      kisilerCiz(c, mesaj);
    });
  }
  function kisilerCiz(c, mesaj) {
    var yer = el('div', {}, [mesaj]);
    function yap(islem, v, anlat) {
      return Hat.istek(islem, v).then(function (s) {
        if (oturumBak(s)) return;
        if (s.hata) { yer.replaceChildren(haber('hata', s.hata)); return; }
        kisilerAc(haber('tamam', anlat(s)));
        window.scrollTo(0, 0);
      });
    }
    function pinYaz(s) { return s.no + ' numaranın geçici PIN\'i ' + s.gecici_pin + '. Yalnız şimdi görünür, kişiye ver; ilk girişte değiştirecek.'; }
    function emin(d, metin, is) {  // geri alınabilir ama dikkat isteyen işler iki dokunuşla
      if (d.dataset.emin) { is(); return; }
      d.dataset.emin = '1'; d.textContent = metin;
    }
    var ad = alan('ad', 'Ad soyad', { autocomplete: 'off' }), rol = el('select', { id: 'rol', class: 'giris' }, Object.keys(Cekirdek.ROLLER).map(function (r) {
      return el('option', { value: r, metin: Cekirdek.ROLLER[r][0], selected: r === 'OPERATOR' });
    }));
    goster([ust(), el('main', { class: 'govde genis' }, [denemeNotu(),
      el('div', {}, [el('h1', { metin: 'Kişiler' }), el('p', { class: 'soluk', metin: 'Kimse silinmez, ayrılan pasife alınır. PIN\'i kimse göremez, yalnız yenisi verilir.' })]), yer,
      el('form', { class: 'kart ekle', onsubmit: function (e) { e.preventDefault(); yap('kisi_ekle', { ad: ad.giris.value, rol: rol.value }, pinYaz); } },
        [ad.kutu, el('div', { class: 'alan' }, [el('label', { for: 'rol', metin: 'Rol' }), rol]), el('button', { type: 'submit', class: 'dugme ana', metin: 'Kişi ekle' })]),
      el('table', { class: 'liste' }, [el('thead', {}, [el('tr', {}, ['No', 'Ad soyad', 'Rol', 'Giriş', 'Son giriş', 'İşlem'].map(function (b) { return el('th', { scope: 'col', metin: b }); }))]),
        el('tbody', {}, c.kisiler.map(function (k) {
          var pasif = k.durum === 'PASIF', durum = pasif ? 'Pasif' : k.kilitli ? 'Kilitli, 5 yanlış PIN' : k.pin_degismeli ? 'PIN değiştirecek' : 'Açık';
          return el('tr', { class: pasif ? 'pasif' : '' }, [el('th', { scope: 'row', metin: k.no }), el('td', { metin: k.ad }), el('td', { metin: k.rol_ad }), el('td', { metin: durum }),
            el('td', { metin: k.son_giris ? tarih(k.son_giris.slice(0, 10)) + ' ' + k.son_giris.slice(11, 16) : 'Hiç girmedi' }),
            el('td', { class: 'islem' }, [
              k.kilitli ? dugme('Kilidi aç', 'ikincil', function () { yap('kisi_kilit_ac', { no: k.no }, function () { return k.ad + ' yeniden girebilir.'; }); }) : null,
              pasif ? null : dugme('Yeni PIN ver', 'ikincil', function (e) { emin(e.target, 'Eskisi silinsin mi? Evet', function () { yap('kisi_pin', { no: k.no }, pinYaz); }); }),
              k.no === oturum.no ? null : pasif ? dugme('Aktif et', 'ikincil', function () { yap('kisi_durum', { no: k.no, durum: 'AKTIF' }, function () { return k.ad + ' aktif.'; }); }) :
                dugme('Pasife al', 'ikincil', function (e) { emin(e.target, 'Emin misin? Evet', function () { yap('kisi_durum', { no: k.no, durum: 'PASIF' }, function () { return k.ad + ' pasife alındı.'; }); }); })])]);
        }))]),
      el('section', { class: 'kart' }, [el('h2', { metin: 'Kim ne yaptı' }), el('ul', {}, c.gunluk.map(function (g) {
        return el('li', { metin: tarih(g.zaman.slice(0, 10)).slice(0, 5) + ' ' + g.zaman.slice(11, 16) + ', ' + (g.kisi_ad || 'Kurulum') + ': ' + g.islem + (g.ayrinti ? ', ' + g.ayrinti : '') });
      }))])])]);
  }

  // ---- açılış ----
  Hat.dinle(function () {
    if (!form || !oturum || (form.deger && form.deger.sayac_bit)) return;  // yazarken ekran yenilenmez
    if (form.bekledi && !Hat.bekleyenler(oturum.no).length) { form.bekledi = false; form.haber = haber('tamam', 'Bekleyen formların gitti.'); }
    formCiz();
  });
  window.addEventListener('online', function () { Hat.bosalt(); });
  setInterval(function () { if (navigator.onLine && Hat.bekleyenler().length) Hat.bosalt(); }, 60000);
  document.addEventListener('visibilitychange', function () {
    // Saatlerce açık kalmış boş form: vardiya yeniden hesaplanır
    if (!document.hidden && form && form.deger && !form.elle && !form.deger.sayac_bit) { otoSec(); formCiz(); }
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  ac();
})();
