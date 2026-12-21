# FrameCheck

FrameCheck, altyazıyı videoyla birlikte incelemek, farklı kurgular arasında ses veya görüntüyle yeniden hizalamak, çok dilli altyazı paketlerini tek tıkla güncellemek ve kurgu programlarına (Premiere Pro / DaVinci Resolve) zaman kodlu bulgu listesi teslim etmek için kullanılan yerel öncelikli (local-first) bir stüdyo çalışma alanıdır. Video ve altyazı tamamen tarayıcıda işlenir.

![FrameCheck Sintel çalışma alanı](./docs/workspace-preview.png)

## Öne çıkan özellikler

- **DaVinci Resolve 19 × Apple Pro Studio + Liquid Glass arayüz:** Üç çalışma modu (`Review | Conform | Diff`), sadeleştirilmiş üst çubuk (`Project menu` `•••` açılır menüsü), 3 bölgeli broadcast transport şeridi, `12` segmentli canlı **VU dB ses seviye ölçeri** (`-∞` … `0 dB`, peak-hold) ve opak koyu açılır menüler.
- **Yakınlaştırılabilir `<canvas>` zaman çizelgesi:** `1×–16×` zoom/pan, Web Worker’dan aşamalı çizilen normalize edilmiş çift tonlu ses dalga formu, **Cut Map** kesinti ve atlanan satır katmanı, kategori etiketli (`Text`, `Timing`, `Audio`, `Video`) renkli bulgu bayrakları ve sürükleyerek kenar kısaltma (drag-to-trim).
- **Satır içi düzenleme ve stil koruma:** `+ Cue`, `Split`, `Merge next`, `Delete`, `50` adımlı `Undo / Redo` ve HTML/ASS etiketlerini (`<i>…</i>`, `{\an8}`) koruyan SRT dışa aktarımı.
- **NLE teslimi ve proje kare hızı (FPS):** `23.976 / 24 / 25 / 29.97 / 30 fps` seçicisiyle uyumlu **Premiere Pro Marker CSV**, **DaVinci Resolve CMX 3600 Marker EDL**, JSON ve CSV dışa aktarımı; mevcut altyazıyı ezmeden `Import JSON` ile bulgu birleştirme.
- **Uzun kurgu desteği (60 dk / 2 GiB):** `32 MiB` üzerindeki dosyalarda hızlı 5 noktalı örneklemeli SHA-256 imzası, akış tabanlı Web Worker ses eşlemesi ve sıralı WebCodecs `VideoSampleSink` görüntü eşlemesi (eski tarayıcılarda 10 dakikalık `<video>` yedeği).
- **Çok dilli toplu uygulama (Batch Multi-Language Conform):** Kayıtlı bir kesinti haritasına birden fazla `.srt` / `.vtt` dil dosyasını sürükleyip bırakarak ses/görüntüyü yeniden çözmeden hizalama ve tüm çıktıları `batch-conform-summary.json` ile bağımlılıksız tek bir **ZIP** (`*-batch-conformed.zip`) olarak indirme.

## Klavye kısayolları

Çalışma alanı içinde odak varken (form ve düğme etkileşimlerini bozmadan):

| Tuş | İşlev |
| --- | --- |
| `K` / `Space` | Oynat veya duraklat |
| `J` / `L` | 5 saniye geri / ileri atla |
| `,` / `.` | Önceki / sonraki kareye git (`-1f` / `+1f`, proje FPS değerine göre) |
| `[` / `]` | Önceki / sonraki altyazı satırına git |
| `I` | O anki zaman kodunda yeni bulgu ekle |
| `Ctrl+Z` / `Ctrl+Y` | Altyazı düzenlemesini geri al / yinele (`Cmd` ile macOS’ta) |

## Tarayıcı desteği

- **Masaüstü (birincil):** Güncel Chrome/Chromium, Firefox ve Safari sürümleri tam inceleme, ses/görüntü aktarımı, toplu dil hizalama ve yedekleme akışları için hedeflenir.
- **Mobil:** `375 px` ve üzeri ekranlarda yatay taşma olmadan tek sütunlu inceleme, oynatma, zaman çizelgesi ve bulgu okuma desteklenir; yüksek bellek gerektiren uzun ses/görüntü aktarımı masaüstü tarayıcılar için önerilir.

## Örnek inceleme

1. Sintel örneğinde oynat düğmesine basın veya listeden bir altyazı seçin. **Subtitles** şeridi her altyazının video üzerindeki aralığını gösterir; oynatma başladığında ses dalga formu ve canlı **VU dB** ölçeri çalışır.
2. **Checks** sekmesinde okuma hızı (`CPS`), satır uzunluğu (`LENGTH`) ve çakışma (`OVERLAP`) uyarılarını açın. **Limits** ile eşikleri değiştirin, zaman koduna tıklayıp sorunu videoda görün.
3. **Subtitles** içindeki tek satır cam araç çubuğundan `+ Cue`, `Undo / Redo` ve `Follow` kontrollerini kullanın; bir satıra tıklayıp metni, başlangıç/bitiş zamanını düzenleyin, bölün (`Split`), birleştirin (`Merge next`) veya zaman çizelgesinde kenarından sürükleyip kısaltın.
4. **Report issue** veya **Add issue** ile zaman kodlu bulgu oluşturun. **Issues** sekmesinde bulguları filtreleyin, çözün, düzenleyin, silin (1 adım **Undo delete**) veya alt şeritten **Import JSON** ile dışarıdan bulgu birleştirin.
5. **Export issues** ile inceleme raporunu sürümlü JSON, CSV, **Premiere Pro Marker CSV** veya **DaVinci Resolve Marker EDL** olarak proje FPS’inde indirin.

Kendi içeriğiniz için **Open video** ile bir dosya açın, ardından **Import subtitles** ile UTF-8 SRT veya WebVTT altyazısını yükleyin. Video desteği tarayıcının codec desteğine bağlıdır.

## Altyazı sürümlerini karşılaştırma

1. Üst çubuktan **Diff** (veya **Compare**) görünümünü açın. Sintel’in iki sürümü hazır gelir. Kendi incelemenizde **Baseline** ve **Revision** alanlarına birer UTF-8 SRT veya WebVTT dosyası yükleyin.
2. Metin değişikliklerini, başlangıç ve bitiş farklarını, eklenen veya kaldırılan satırları ve bölünmüş ya da birleşmiş altyazıları semantik renk şeritli kartlarla inceleyin. **Timing tolerance**, varsayılan `100 ms` içindeki zaman farklarını değişiklik saymaz.
3. İki taraftan birinin zaman koduna basın. Video o konuma gider ve o sürümün altyazısını gösterir. **Report difference** ile düzenlenebilir bir bulgu oluşturun.

İki iz yüklüyse oynatıcının altındaki **Review track** seçimi altyazı listesi, zaman çizgisi, **Checks** ve yeni bulgular için kullanılır. **Compare** içindeki **Video captions** bunu değiştirmeden geçici önizleme yapar. **Use as revision** sonucu kaydeder ve inceleme izi olarak seçer. Yalnızca revizyonu olan videolar yeniden açıldığında doğrudan o izle başlar.

Mevcut bir revizyonu içe aktarma veya zaman düzeltme sonucuyla değiştirmek için **Replace revision** ile onay verin. Onay ekranındaki **Download previous SRT**, güncel revizyonu SRT olarak indirir; indirme ve iptal mevcut revizyonu korur. Değişiklik sonrası **Compare** üstündeki **Undo**, önceki revizyonu ve varsa aktarım özetini tek adımda geri getirir.

## Altyazı zamanını otomatik düzeltme ve farklı kurgular

1. **Conform → Sync timing** bölümünü açın. **Baseline subtitles** ile iyi zamanlanmış bir altyazıyı, **Video speech** ile videodaki konuşma aralıklarını veya **Baseline · different cut** ile kesintili başka bir kurgunun altyazısını referans alın.
2. **Analyze timing** önerilen kaymayı, zaman ölçeğini veya kesinti bölümlerini gösterir. Yerleştirilemeyen satırlar **Other cut cues to review** altında listelenir.
3. Önizleme zaman kodlarıyla kontrol ettikten sonra **Download SRT** / **Download summary JSON** indirin veya **Use as revision** ile kaydedin.

## İki video arasında sesle veya görüntüyle aktarım

1. **Open video** ile hedef kurguyu açın. **Conform** modundaki 2×2 ızgaradan **Transfer by audio** veya **Transfer by picture** seçin.
2. **Source video** ile diğer kurguyu, **Source subtitles** ile ona senkron UTF-8 SRT veya WebVTT dosyasını seçip **Match audio** / **Match pictures** çalıştırın.
3. **Sesle aktarım:** Akış tabanlı Web Worker ses parmak izi (`5.1` ön ağırlıklı stereo/mono downmix) ile **60 dakika / 2 GiB**’a kadar desteklenir; bölüm sınırları ve eşleşme boşlukları 12 bantlı log-spektral doğrulamayla kurtarılır.
4. **Görüntüyle aktarım:** WebCodecs `VideoSampleSink` ile **60 dakika**’ya kadar desteklenir (eski tarayıcılarda `10` dakikalık `<video>` yedeği). `2` dakikayı aşan videolarda `1000 ms` kaba tarama + `250 ms` bellekten dilimlenen (`sliceFrames`) ince hizalama ve `walkBoundaryWindowed` sınır genişletmesi kullanılır.
5. **Elle eşleme (`Manual align`):** Hız değişimli kurgularda (ör. PAL/NTSC) veya otomatik eşleşmeyen videolarda 1 nokta ile sabit kayma, 2+ nokta ile parçalı doğrusal hız/kesinti hizalaması yapılabilir.

Sonuçta kaynak/hedef video dosya adları, bölüm kaymaları ve atlanan satır nedenleri sürümlü JSON (`transfer-summary`) olarak saklanır ve **Saved transfer summary** kartından yeniden erişilebilir. İptal edildiğinde veya eşleşme bulunamadığında mevcut revizyon korunur.

## Çok dilli toplu uygulama (Batch Multi-Language Conform)

Yeni bir aktarım sonucunun altında veya yeniden açılan videonun **Saved transfer summary** kartında yer alan **Batch apply to other languages** alanına birden fazla `.srt` / `.vtt` dil dosyasını sürükleyip bırakın veya seçin. Kayıtlı kesinti haritası her dile ses/görüntüyü yeniden çözmeden uygulanır; biçimlendirme etiketleri korunur, kesinti boşlukları raporlanır (`aligned` / `skipped` rozetleri), her dil tekil `.srt` olarak veya `batch-conform-summary.json` ile birlikte tek bir **ZIP** (`Download ZIP`) olarak indirilir.

## İncelemeye geri dönme ve tam yedekleme

**Saved on this device**, temel altyazı, revizyon, aktarım özeti, bulgular ve kontrol sınırlarının IndexedDB’de kaydedildiğini gösterir. Yerel videolar `<= 32 MiB` için tam SHA-256, `> 32 MiB` için hızlı 5 noktalı örneklemeli SHA-256 ile eşleştirilir. Çalışmayı başka bir tarayıcı profiline taşımak için üst çubuktaki **`•••` (`Project menu`) → Backup** ile sürümlü tam inceleme yedeği (`review-backup`) indirip aynı videoyla geri yükleyebilirsiniz. Yanlış video dosyası reddedilir, dolu inceleme üzerine yazılırken onay istenir.

## Yerel kurulum

Node.js 20.19 veya üzeriyle bu dizinde:

```sh
npm ci
npm run dev
```

Uygulama `http://127.0.0.1:4173` adresinde açılır.

## Doğrulama ve performans

```sh
npm test
npm run benchmark
npm run build
npx playwright install chromium firefox webkit
npm run test:browser
npm run test:static
npx playwright test --browser=firefox
```

Doğrulanan sonuçlar:

- **Birim testleri (`npm test`):** `33/33` başarılı ([review.test.ts](./src/review.test.ts) — kesinti hizalama, ses/görüntü aktarımı, spektral sınır kurtarma, `rawText` stil koruma, Premiere CSV/Resolve EDL FPS çıkışı, 5 noktalı SHA-256, akışlı ses parmak izi, cue operasyonları, CRC-32 ZIP ve çok dilli toplu uygulama).
- **Tarayıcı testleri:** `21/21` Chromium E2E, `21/21` Firefox E2E ve `2/2` WebKit statik `dist/` HTTP 206 önizleme testi başarılı (`375 px` mobilde `scrollWidth === 375`).
- **3 dakikalık 1080p uzun-GOP (`-g 240`, 10 s GOP) izole benchmark:**
  - Ses aktarımı: `1.81 s`, `12/12` doğru, `0/8/8 ms` (medyan/p95/max) hata, `0/2` kesinti sızıntısı, `586.8 MiB` peak RSS.
  - Görüntü aktarımı (WebCodecs + `sliceFrames`): `13.96 s` (`Refining section timing`: `7.45 s → 2.69 s`, **2.8× hızlanma**), `12/12` doğru, `0/0/0 ms` hata, `0/2` kesinti sızıntısı.

Kök depodaki [FrameCheck CI](../.github/workflows/framecheck-ci.yml), birim testlerini, üretim derlemesini, Google Chrome ve Firefox tarayıcı paketlerini ve üç motorlu statik yayın provasını çalıştırır.

## Tasarım ve kaynak kodu

[Ürün planı](./docs/PRODUCT-PLAN.md) kullanıcı akışını ve sonraki sürümleri tanımlar. [Açık kaynak incelemeleri](./docs/OPEN-SOURCE-REFERENCES.md) kaynak projeleri ve kullanılan lisanslı paketleri listeler.

## Örnek medya

`public/media/sintel-sample.mp4` ve `public/media/sintel-sample.webp`, Blender Foundation’ın Creative Commons Attribution 3.0 (CC-BY 3.0) lisanslı **Sintel** kısa filminden (`00:02:04–00:02:38`) alınmış 34 saniyelik gerçek diyalog kesitidir. Atıf ve lisans metni: [public/licenses/sintel-CC-BY-3.0.txt](./public/licenses/sintel-CC-BY-3.0.txt) (`© copyright Blender Foundation | durian.blender.org`). Örnek altyazıda metin, zamanlama, okuma hızı ve çakışma incelemesi için kasıtlı farklar bulunur.
