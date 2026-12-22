# FrameCheck P2 tarayıcıda uzun kurgu aktarımı

Yayımlanmış film görüntüleri, sınır doğrulaması ve güncel FrameCheck entegrasyonu için [gerçek film benchmark’ına](./P2-EDITOR-BENCHMARK.md) bakın.

## Yöntem

- Windows, Intel Core i7-12650H, 16 GB RAM, headless Chromium 160.0.8195.19. Her çalışma yeni tarayıcı sürecinde, yerel statik sunucuda üretim derlemesiyle başlatıldı.
- Kaynak ve hedef kurgularda dört ortak bölüm ve üç farklı kesinti var. Her senaryoda aktarılması gereken 28 satır ve çıkarılan bölümlere ait 6 satır bulunuyor. Gerçek zamanlar kurgu planından hesaplanıyor. Görüntü çiftlerinde ortak ses bulunmuyor. Ses çiftlerinde sabit görüntü, yapay ses, hedefte kazanç ve düşük seviyeli gürültü değişimi var.
- Çiftler 128×80, 8 fps. MP4, H.264 ve sesli çiftlerde 48 kHz stereo AAC kullanıyor. WebM kopyaları VP8 ve sesli çiftte Opus kullanıyor. Hızlı görüntü senaryosu her 250 ms'de yeni bir görsel desen üretiyor. Diğer görüntü senaryolarında desen saniyede bir değişiyor.
- Doğruluk, arayüzden indirilen SRT ile ölçülüyor. Bir satırın hatası, başlangıç ve bitiş mutlak hatalarının büyük olanı. İki uç da ses için 32 ms, görüntü için 250 ms içinde kalırsa satır doğru sayılıyor. Hata yüzdelikleri, dışa aktarılan ve beklenen bir hedefi olan satırlardan hesaplanıyor. Atlanan satırlar kapsamı düşürüyor.
- Analiz süresi, eşleştirme düğmesine tıklama ile sonucun arayüzde görülmesi arasındaki süre. Video seçme ve indirme bu süreye dahil değil. Bellek, Chromium ve alt süreçlerinin Windows çalışma kümelerinin toplamı. Yaklaşık 100 ms'de bir örnek alınıyor. Paylaşılan sayfalar birden fazla süreçte sayılabilir. Anlık tepe örnekler arasına denk gelebilir. Bellek artışı, örneklenen tepeden analiz öncesi örneğin çıkarılmasıyla elde ediliyor.

## İlk ölçümler

Her satır üç yeni tarayıcı oturumunu özetliyor. Doğruluk ve zaman hatası üç tekrarda aynıydı. Süre ortancası ve aralığı saniye, bellek MiB cinsinden. Tepe ve artış sütunları üç tekrarın en yüksek değerlerini gösteriyor.

| Senaryo | Kaynak / hedef | Doğru | Atlandı | Hata ortanca / p95 / en büyük | Analiz ortancası (aralık) | Tepe RSS | Tepe artışı |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ses · MP4 | 5:00 / 5:01 | 25/28 | 3 | 0 / 8 / 8 ms | 3,83 sn (3,82–3,84) | 821,3 | +447,6 |
| Ses · MP4 | 9:59 / 9:59 | 28/28 | 0 | 0 / 6 / 6 ms | 6,48 sn (5,48–6,85) | 1.229,5 | +844,5 |
| Ses · WebM | 9:59 / 9:59 | 28/28 | 0 | 0 / 6 / 6 ms | 8,07 sn (7,94–8,64) | 943,0 | +551,9 |
| Görüntü · MP4 | 5:00 / 5:01 | 28/28 | 0 | 0 / 0 / 0 ms | 0,81 sn (0,80–0,82) | 334,5 | +47,2 |
| Görüntü · MP4 | 9:59 / 9:59 | 28/28 | 0 | 0 / 0 / 0 ms | 0,82 sn (0,81–1,31) | 352,6 | +57,8 |
| Görüntü · WebM | 9:59 / 9:59 | 28/28 | 0 | 0 / 0 / 0 ms | 1,31 sn (1,30–1,34) | 343,5 | +51,2 |
| Görüntü · MP4, hızlı desen | 9:59 / 9:59 | 21/28 | 7 | 0 / 0 / 0 ms | 1,32 sn (1,30–1,32) | 364,1 | +64,6 |

21 analizde tolerans dışı aktarım veya çıkarılmış bölümlerden yanlış aktarım görülmedi. [Tekrarlar, beklenen ve dışa aktarılan satır zamanları, JSON aktarım özetleri ve bellek örneği sayıları](./P2-BROWSER-RESULTS.json)

## İlk ölçümlerin bulguları ve sınır kararı

- Beş dakikalık MP4 ses çiftindeki üç eksik satırın tamamı ortak bölümlerin başına veya sonuna yakındı. Aktarım özeti üçünü de `crosses-section-boundary` olarak kaydetti. On dakikaya yakın ses çiftlerinin iki formatında bütün satırlar tolerans içinde aktarıldı.
- Hızlı görüntü çiftinde `−250 ms` kayan üçüncü ortak bölümün 7 satırı birlikte atlandı. Aynı kurgu planında desenler bir saniye boyunca sabitken 28 satırın tamamı geçti. Sonuç, 1.000 ms kaba örneklemenin kısa ömürlü görüntüleri kesirli kaymada kaçırabildiğini gösteriyor. Bu durumda ince aşamaya üçüncü bölüm için aday ulaşmadı.
- Her iki yöntemde kaynak veya hedef 11 dakika olduğunda uygulama süre uyarısı verdi. Dört koruma senaryosu birer kez çalıştırıldı. Bu denemeler 10 dakikanın üzerindeki analiz performansını kapsamıyor.
- **Ses için 10 dk / 96 MiB korunsun.** Tarayıcı, düşük bit hızlı deneme dosyalarında bile 10 dakikaya yaklaşırken yaklaşık 1,2 GiB çalışma kümesine çıktı. Süreyi artırma kararından önce parçalı ses çözme ve düşük bellekli cihaz ölçümü gerekiyor. Deneme dosyaları 96 MiB eşiğine ulaşmadığı için bu bayt sınırı ayrıca değerlendirmeye açık.
- **Görüntü için 10 dk korunsun.** Ölçülen düşük çözünürlükte bellek artışı ses yolundan daha küçüktü. Temsilî çözünürlüklerde performans ölçümü açık. Kesirli kaymalarda tarama kapsamı [aşağıdaki yeniden ölçümde](#görüntü-kaba-taramasının-yeniden-ölçümü) ele alındı.

Bu sonuçlar sentetik içerik ve tek bir masaüstü tarayıcı yapılandırmasıyla sınırlı. Yüksek çözünürlük, uzun GOP, VFR, konuşma ağırlıklı ses ve farklı cihazlar için ölçüm açık. Gerçek iPhone Safari ve VoiceOver doğrulaması cihaz erişimi bekliyor.

## Görüntü kaba taramasının yeniden ölçümü

İki dakikayı aşan çiftlerde kaynak 1.000 ms aralıkla, hedef ise 250 ms aralıkla örnekleniyor. Her aday yine 1.000 ms aralıklı kare dizileriyle doğrulanıyor. Hedefin dört zaman konumu tek aramada yarışıyor ve benzer maliyetli uzak adaylar belirsiz sayılıyor. İnce zamanlama sonrasında aynı kaymaya sahip bitişik aralıklar birleşiyor.

İlk dört görüntü çifti aynı kodlanmış dosyalarla yeniden ölçüldü. İki yeni 9:59 kontrolünde hedef görüntü tamamen ilgisizdi veya kaynak bölümünün iki kopyası farklı kesirli zaman konumlarında bulunuyordu. Kontrollerde beklenen sonuç açık eşleşme bulunamadı mesajı ve sıfır aktarım. Her çift üç temiz tarayıcı oturumunda ölçüldü.

| Görüntü çifti | Doğru aktarım önce → sonra | Ortanca süre önce → sonra | Tepe RSS önce → sonra | En yüksek RSS artışı önce → sonra |
| --- | ---: | ---: | ---: | ---: |
| 5:00 / 5:01 MP4 | 28/28 → 28/28 | 808 → 827 ms | 334,5 → 345,9 MiB | +47,2 → +55,3 MiB |
| 9:59 MP4 | 28/28 → 28/28 | 817 → 1.808 ms | 352,6 → 380,7 MiB | +57,8 → +76,4 MiB |
| 9:59 WebM | 28/28 → 28/28 | 1.310 → 2.336 ms | 343,5 → 370,5 MiB | +52,4 → +74,3 MiB |
| 9:59 MP4, hızlı desen | 21/28 → 28/28 | 1.315 → 1.807 ms | 364,1 → 386,8 MiB | +64,6 → +85,2 MiB |

- Hızlı görüntü çiftinde `Cue 19`–`Cue 25`, `−250 ms` kaymayla üç tekrarın tamamında 0 ms farkla dışa aktarıldı. Diğer üç çiftin 28 satırı da üçer tekrarda 0 ms farkla aktarıldı.
- On iki pozitif çalışmada beklenen dört bölüm bulundu. Kesilen bölümlere ait altışar satırın hiçbiri dışa aktarılmadı. İlgisiz ve yinelenen görüntü kontrolleri toplam altı çalışmada eşleşme üretmedi. 11 dakikalık kaynak veya hedef iki denemede süre uyarısı verdi. Görüntü sınırı 10 dakika.
- En büyük süre artışı 9:59 WebM senaryosunda 1.026 ms oldu. Hızlı görüntü çiftinde kapsam %75’ten %100’e çıkarken ortanca süre 492 ms, örneklenen tepe RSS 22,7 MiB arttı. Tepe RSS tarayıcı süreç ağacının toplam çalışma kümesidir. [Yeniden ölçümün 20 koşusu ve satır düzeyindeki sonuçları](./P2-PICTURE-PHASE-RESULTS.json)

## Ses aktarımında parçalı çözmenin yeniden ölçümü

Yerel MP4 ve WebM dosyalarında Mediabunny, tarayıcının WebCodecs çözücüsüne bir defada az sayıda ses paketi veriyor. Çözülen paketler sunum zamanına göre mono PCM'e yazılıyor, 8 saniyelik bloklar 16 kHz'e örnekleniyor. Yeniden örnekleme filtresi blokların iki yanında 20 ms örtüşme kullanıyor. Eşleştirme işçisi iki videonun 16 kHz mono dizileriyle çalışmaya devam ediyor. Uyumlu çözücü bulunamadığında veya dosya bu yolda açılamadığında tam dosya Web Audio çözmesi devreye giriyor. [Mediabunny ses paketi akışı](https://mediabunny.dev/api/AudioSampleSink)

Aynı MP4 ve WebM dosyaları, aynı Windows Chromium yapılandırmasında üçer temiz oturumda yeniden ölçüldü. Kaydedilen arayüz aşamaları, her iki videonun parçalı çözüldüğünü doğruluyor. Ayrıca WebCodecs ses çözücüsünü devre dışı bırakıp iki çiftin eski çözme yoluyla çalışması sınandı. Bellek için örneklenen tepe çalışma kümesi ölçüldü.

| Ses çifti | Doğru aktarım | Ortanca / p95 / en büyük hata | Ortanca analiz önce → sonra | Tepe RSS önce → sonra | En yüksek RSS artışı önce → sonra |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5:00 / 5:01 MP4 | 25/28 | 0 / 8 / 8 ms | 3.828 → 3.829 ms | 821,3 → 619,3 MiB | +447,6 → +236,4 MiB |
| 9:59 MP4 | 28/28 | 0 / 6 / 6 ms | 6.476 → 6.332 ms | 1.229,5 → 612,5 MiB | +844,5 → +228,7 MiB |
| 9:59 WebM | 28/28 | 0 / 6 / 6 ms | 8.074 → 8.349 ms | 943,0 → 657,3 MiB | +551,9 → +272,2 MiB |

- Dışa aktarılan her SRT satırının başlangıç ve bitiş zamanları ilk ölçümle aynı kaldı. Her çiftte çıkarılan bölümlerin altı satırı dışarıda kaldı. Beş dakikalık çiftte daha önce görülen aynı üç bölüm sınırı satırı yine atlandı.
- Tepe RSS, 9:59 MP4 çiftinde 617 MiB (%50,2) ve WebM çiftinde 285,7 MiB (%30,3) azaldı. Ortanca analiz MP4’te 144 ms kısaldı ve WebM’de 275 ms uzadı.
- 11 dakikalık kaynak ve hedef süre uyarısını vermeye devam etti. Ses için video başına 10 dk / 96 MiB sınırı geçerli. Ölçüm, düşük çözünürlüklü ve sentetik sesli çiftlerle masaüstü Chromium’u kapsıyor. [13 koşunun satır düzeyindeki sonuçları](./P2-CHUNKED-AUDIO-RESULTS.json)

## Ses aktarımında bölüm sınırı ve boşluk kurtarma yeniden ölçümü

[Ses eşleme](../src/audio-cut-alignment.ts), kaba parmak izi pencerelerinden çıkan aday bölümlerin sınırlarını `128 ms` adımlarla (`1.600 ms`’ye kadar) dışa doğru yürüyerek 12 bantlı log-spektral kosinüs benzerliğiyle (`>= 0,72` ve kaydırılmış kontrol gecikmesine göre ayrım) doğruluyor. Bölüm içinde kalan fakat parmak izi kanıtı `%50`’nin altında kalan satırlar ise alt parçalara bölünerek aynı spektral denetimden geçiriliyor.

| Ses çifti | Doğru aktarım önce → sonra | Ortanca / p95 / en büyük hata | Ortanca analiz (aralık) | Tepe RSS | En yüksek RSS artışı |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5:00 / 5:01 MP4 | 25/28 → 28/28 | 0 / 8 / 8 ms | 3.328 ms (2.813–3.328) | 585,3 MiB | +236,4 MiB |
| 9:59 MP4 | 28/28 → 28/28 | 0 / 6 / 6 ms | 5.338 ms (5.332–5.828) | 597,2 MiB | +240,7 MiB |
| 9:59 WebM | 28/28 → 28/28 | 0 / 6 / 6 ms | 7.339 ms (7.330–8.343) | 626,9 MiB | +270,9 MiB |

- `audio-5min` içinde önceden `crosses-section-boundary` olarak atlanan `Cue 07`, `Cue 19` ve `Cue 28` üç temiz tekrarın tamamında tolerans içinde (`0 / 8 / 8 ms`) geri kazanıldı.
- Üç senaryonun toplam dokuz pozitif çalışmasında sıfır yanlış zamanlı aktarım (`wrongTime = 0`) ve çıkarılan bölümlerden sıfır yanlış aktarım (`removedExported = 0`) görüldü.
- 11 dakikalık kaynak ve hedef denemelerinde (`115 ms` / `56 ms`) süre sınırı uyarısı korundu.

## Yeniden çalıştırma

Python için NumPy ve `imageio-ffmpeg` gerekiyor. Playwright Chromium tarayıcısını kurduktan sonra Windows PowerShell'de `framecheck` dizininden çalıştırın.

```powershell
npm ci
npx playwright install chromium
npm run build
python -m pip install numpy imageio-ffmpeg
python scripts/generate-benchmark-media.py node_modules/.p2-benchmark
$env:FRAMECHECK_BENCHMARK_RUNS = '3'
node scripts/benchmark-browser-transfer.cjs node_modules/.p2-benchmark/manifest.json node_modules/.p2-benchmark/results.json
```

Yalnızca görüntü karşılaştırmasını ve yeni kontrolleri çalıştırmak için son komuta şu senaryoları ekleyin.

```text
picture-5min picture-10min picture-10min-webm picture-10min-fast picture-10min-unrelated picture-10min-repeated picture-11min-source picture-11min-target
```

Ses ölçümü için senaryolar `audio-5min audio-10min audio-10min-webm audio-11min-source audio-11min-target`. Web Audio yolunu tek başına denemek için çalıştırmadan önce `$env:FRAMECHECK_BENCHMARK_DISABLE_AUDIO_DECODER = '1'` ayarlanabilir.

[Çekirdek algoritma ölçümleri](./P2-BENCHMARK.md) hazır ses örnekleri ve kare imzalarıyla çalışır. Bu iki ölçümün süreleri farklı işlem kapsamlarını temsil eder.
