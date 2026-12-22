# P2 · Gerçek film kurgularında aktarım

İlk tablolar P2 prototipinde alınan tarihsel ölçümleri gösterir. Güncel FrameCheck’in NLE ve toplu aktarım sürümü [main entegrasyonu](#main-entegrasyonu) altında ayrıca ölçülür.

## Test medyası

| Film | Kaynak | İngilizce altyazı | Kodlanan boyut |
| --- | --- | --- | --- |
| *Tears of Steel* | [Blender Foundation 720p MOV](https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov) | [Resmî SRT](https://download.blender.org/demo/movies/ToS/subtitles/TOS-en.srt) | 1.280 × 534 |
| *Sintel* | [W3C eğitiminde kullanılan MP4](https://mainline.i3s.unice.fr/mooc/sintel.mp4) | [Xiph arşivindeki SRT](https://media.xiph.org/sintel/subtitles/sintel_en.srt) | 480 × 204 |

İki eser de © Blender Foundation ve CC BY 3.0 kapsamında yayımlanmıştır. Bu koşu için her filmin ilk 9:59'u kaynak olarak yeniden kodlandı. Hedef kurguda üç bölüm çıkarıldı ve yerlerine aynı filmin daha sonraki bölümleri eklendi. Çıkarılan ve eklenen süreler toplamda aynı olduğundan hedef de 9:59. Benchmark varyantları, yayımlanan filmlerden bu çalışma için oluşturulmuş kesimlerdir. Pilot editör teslimleri ve farklı kaynaklardan gelen bağımsız kurgu sürümleri ayrı bir doğrulama olarak açık. [Tears of Steel eser ve lisans bilgisi](https://mango.blender.org/about/) · [Sintel indirme ve eser bilgisi](https://durian.blender.org/download/) · [CC BY 3.0 lisansı](https://creativecommons.org/licenses/by/3.0/)

Her kaynak ve sesli hedef H.264/AAC, 24 fps ve 48 kHz stereo. Görüntü aktarımı aynı hedef kareleri kullanır, hedefin ses izi çıkarılmıştır. İki medya da yerel dosya olarak açılır.

## Bağımsız beklenen sonuç

| Kaynakta ortak aralık | Hedefte beklenen kayma |
| --- | ---: |
| 0:00–2:20 | 0 ms |
| 2:28–4:50 | +2.000 ms |
| 4:59–7:23 | −250 ms |
| 7:33–9:59 | 0 ms |

Yayımlanan İngilizce altyazıların başlangıç ve bitiş zamanları korunur. Satır metni, çıktıdaki birebir satır karşılaştırması için benzersiz kimlikle değiştirilir. Beklenen hedef zaman, satır tamamen ortak bir aralıktaysa kurgu planındaki kaymayla hesaplanır. Çıkarılmış bir aralıktaki veya düzenleme sınırını geçen bir satır için beklenen sonuç dışarıda kalmasıdır. Transferin kendi bölüm tespiti beklenen sonucu hesaplamada kullanılmaz.

Analiz süresi, eşleştirme düğmesinden sonucun görünmesine kadar ölçülür. Bellek, Chromium süreç ağacının yaklaşık 100 ms’de bir ölçülen toplam Windows çalışma kümesidir. SRT’de ses için 32 ms, görüntü için 250 ms tolerans kullanılır. Bir satırın hatası, başlangıç ve bitiş mutlak hatalarının büyük olanıdır. Atlanan satırlar hata yüzdeliklerine girmez ve doğruluk paydasında kalır. [Sentetik benchmark yöntemi](./P2-BROWSER-BENCHMARK.md)

## Sentetik karşılaştırmanın kapsamı

Karşılaştırma, aynı Windows sürümünde ve aynı makinede kaydedilmiş 9:59 sentetik MP4 sonuçlarını kullanır. Ortam Intel Core i7-12650H, 16 GB RAM ve başsız Chromium 160.0.8195.19. Sentetik çiftler 128 × 80 ve 8 fps. Film çiftleri 24 fps, daha büyük kareler ve daha uzun anahtar kare aralığı içerir. Bu ölçüm çözünürlüğün, GOP yapısının ve içeriğin etkilerini ayrı ayrı ölçmez. [Ses başlangıç verisi](./P2-CHUNKED-AUDIO-RESULTS.json) · [Görüntü başlangıç verisi](./P2-PICTURE-PHASE-RESULTS.json)

## Sonuçlar

Dört gerçek film senaryosu üçer temiz tarayıcı oturumunda çalıştırıldı. Her senaryoda üç SRT sonucu satır ve zaman düzeyinde aynıydı. Bellek sütunları üç tekrarda gözlenen en yüksek değerleri gösterir.

| Çift ve yöntem | Doğru / beklenen | Atlandı | Hata ortanca / p95 / en büyük | Analiz ortancası (aralık) | Tepe RSS | En yüksek RSS artışı |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sentetik MP4 · ses | 28/28 | 0 | 0 / 6 / 6 ms | 6,332 sn (5,840–6,336) | 612,5 MiB | +228,7 MiB |
| Tears of Steel · ses | 32/74 | 42 | 0 / 6 / 10 ms | 4,827 sn (4,327–5,325) | 757,5 MiB | +263,7 MiB |
| Sintel · ses | 5/20 | 15 | 0 / 0 / 0 ms | 5,322 sn (4,327–5,338) | 773,6 MiB | +268,9 MiB |
| Sentetik MP4 · görüntü | 28/28 | 0 | 0 / 0 / 0 ms | 1,808 sn (1,804–1,814) | 380,7 MiB | +76,4 MiB |
| Tears of Steel · görüntü | 74/74 | 0 | 0 / 0 / 0 ms | 104,332 sn (101,840–112,899) | 950,6 MiB | +651,2 MiB |
| Sintel · görüntü | 19/20 | 1 | 0 / 0 / 0 ms | 43,518 sn (38,485–46,562) | 800,5 MiB | +526,0 MiB |

- **Ses aktarımında kapsam düştü.** Sentetik MP4’te 28/28 satır aktarılırken *Tears of Steel*’de 32/74 ve *Sintel*’de 5/20 satır doğru aktarıldı. *Tears of Steel*’de 42 eksik satırın 17’si uygulamanın tespit ettiği bölüm sınırını geçti, 14’ü eşleşen bölümlerin dışında kaldı ve 11’i yeterli kanıt alamadı. *Sintel*’de bu sayılar sırasıyla 6, 2 ve 7. İki filmde de kaynak ve hedef parçalı çözme yolunu kullandı.
- **Görüntü aktarımında kapsam korundu, süre ve bellek arttı.** *Tears of Steel*’de 74/74, *Sintel*’de 19/20 satır doğru aktarıldı. *Sintel*’in tek eksik satırı kaynakta 2:28.850’de başlıyordu. Ortak bölümün bilinen başlangıcı 2:28.000 iken uygulama bölümü 2:30.750’den başlattı. Görüntü analizi sentetik MP4’e göre *Tears of Steel*’de yaklaşık 58 kat, *Sintel*’de yaklaşık 24 kat uzun sürdü.
- **Çıkarılan satırlar dışarıda kaldı.** Her yöntemde *Tears of Steel*’in iki, *Sintel*’in dört çıkarılmış veya düzenleme sınırını geçen satırı dışa aktarılmadı. On iki koşuda tolerans dışı zamanla veya beklenmeyen kimlikle dışa aktarılan satır görülmedi.

[12 koşunun ham sonuçları, SRT satır zamanları ve aktarım özetleri](./P2-EDITOR-RESULTS.json)

## Ses aktarımında satır kurtarma

İlk tarama, ses parmak izlerinden güvenilir zaman kaymaları çıkarır. İkinci geçiş yalnızca atlanan satırlara bakar. Yakındaki ses eşleşmelerinin önerdiği konumlarda, satırın tamamındaki PCM örneklerini tek bir gecikmeyle 100 ms’lik parçalar halinde doğrular. Sessizlik tek başına yeterli kanıt sağlamaz. Birden fazla uzak aday doğrulanırsa veya önerilen aralık başka bir kaynak ya da hedef bölümle çakışırsa satır otomatik aktarılmaz.

Aynı iki kodlanmış film çifti üçer kez yeniden test edildi. Ek kontrol olarak *Tears of Steel* kaynak videosu ve altyazısı *Sintel* hedef videosuyla eşleştirildi. Bu ilgisiz çiftten beklenen çıktı sıfır satır.

| Film | Doğru satır önce → sonra | En büyük hata önce → sonra | Ortanca analiz önce → sonra | Tepe RSS önce → sonra |
| --- | ---: | ---: | ---: | ---: |
| Tears of Steel | 32/74 → 74/74 | 10 → 10 ms | 4,827 → 4,328 sn | 757,5 → 621,1 MiB |
| Sintel | 5/20 → 20/20 | 0 → 6 ms | 5,322 → 4,830 sn | 773,6 → 604,4 MiB |

*Tears of Steel* için 42, *Sintel* için 15 satır geri kazanıldı. Önceden dışa aktarılan satırların başlangıç ve bitiş zamanları üç tekrarda da aynı kaldı. Yeni çıkan *Sintel* satırları eklendiğinde en büyük hata 6 ms oldu. Her iki filmde tolerans dışı satır görülmedi. Çıkarılmış altı satır çıktıların dışında kaldı. İlgisiz çift, üç denemede de güvenilir ortak ses bulmadı ve SRT üretmedi. Bellek sütunu üç tekrarda gözlenen en yüksek tarayıcı çalışma kümesidir. [Dokuz koşunun ham verisi ve SRT karşılaştırmaları](./P2-AUDIO-RECOVERY-RESULTS.json)

## Görüntü aktarımında sıralı çözme ve sınır doğrulaması

İki dakikadan uzun yerel video çiftlerinde WebCodecs ve VideoSampleSink kareleri artan zaman sırasıyla çözer. Kaynakta 1.000 ms ve hedefte 250 ms aralıklarla aday taraması sürer. Aynı kare yeniden istendiğinde 16 × 10 imzası önbellekten alınır. Çözülen tam kareler örneklemeden sonra kapatılır. Uygun çözücü olmadığında video oynatıcı üzerinden örnekleme kullanılır. [Mediabunny zaman kodlu kare okuma API’si](https://mediabunny.dev/api/VideoSampleSink#samplesattimestamps)

İkinci doğrulama yalnızca eşleşen tek bir bölümün sınırına takılan satırları değerlendirir. Bölümün dışında en çok üç saniyeye bakar. Satırın bölüme bakan tarafında en az iki ayırt edici karenin aynı kaymayı doğrulaması gerekir. Düşük kontrastlı karartma karelerinde iki videonun parlaklık ve kontrastı karşılaştırılır. Tutarsız bir kare, bir başka bölüme taşma veya yalnızca karanlık karelerden gelen kanıt satırı dışarıda bırakır.

Aynı 9:59 çiftleri üçer temiz Chromium oturumunda yeniden çalıştırıldı. Süre sütunu ortancayı, bellek sütunları üç koşudaki en yüksek değerleri gösterir. Her filmde doğrudan kare çözme yolu kullanıldı.

| Film | Doğru önce → sonra | En büyük hata | Ortanca analiz önce → sonra | Tepe RSS önce → sonra | En yüksek RSS artışı önce → sonra |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tears of Steel | 74/74 → 74/74 | 0 ms | 104,332 → 31,510 sn | 950,6 → 864,8 MiB | +651,2 → +420,4 MiB |
| Sintel | 19/20 → 20/20 | 0 ms | 43,518 → 10,857 sn | 800,5 → 739,3 MiB | +526,0 → +300,0 MiB |

Sintel’in eksik altyazısı kaynakta 02:28.850’de başlayıp 02:31.750’de bitiyordu. Yeni SRT’de beklenen 02:30.850–02:33.750 aralığıyla yer aldı. Daha önce dışa aktarılan satırların zamanları korundu. Kesilmiş veya düzenleme sınırını geçen altı satır dışarıda kaldı. İlgisiz iki filmle yapılan üç kontrol güvenilir ortak görüntü bulmadı. [Dokuz ölçümün ve işlevsel kontrollerin ham verisi](./P2-PICTURE-OPTIMIZED-RESULTS.json)

Hızlı desenli sentetik MP4 ve sentetik WebM kontrollerinde 28/28 satır 0 ms hatayla aktarıldı. 11 dakikalık kaynak ve hedef ayrı ayrı reddedildi. WebCodecs kapalıyken yapılan Sintel kontrolünde oynatıcı yolu 20/20 satırı doğru çıkardı. Bu ek koşular işlevsel doğrulama için yapıldı. Süre ve bellek karşılaştırması yukarıdaki üç bağımsız WebCodecs koşusuna dayanır.

## Main entegrasyonu

Güncel FrameCheck’te sıralı kare çözme ve toplu hizalama zaten mevcuttu. Bu entegrasyon kare kanıtını yeniden kullanır, görüntüde karartma sınırını doğrular ve kısa MP4’lerin mevcut ses doğrulamasından sonra kalan boşlukları PCM ile kontrol eder. Uzun dosyaların akışlı parmak izi yolu ayrıca korunur.

Birer önce ve sonra koşusu, aynı 9:59 film dosyalarıyla ve aynı Windows Chromium ortamında yürütüldü. Bu değerler yukarıdaki üç tekrarlı prototip sonuçlarından ayrıdır.

| Film ve yöntem | Doğru önce → sonra | En büyük hata önce → sonra | Analiz önce → sonra | Tepe RSS önce → sonra |
| --- | ---: | ---: | ---: | ---: |
| Tears of Steel · ses | 59/74 → 74/74 | 10 → 10 ms | 4,840 → 5,330 sn | 663,5 → 657,4 MiB |
| Tears of Steel · görüntü | 74/74 → 74/74 | 0 → 0 ms | 32,011 → 27,467 sn | 723,2 → 739,9 MiB |
| Sintel · ses | 8/20 → 20/20 | 6 → 6 ms | 4,316 → 4,330 sn | 790,0 → 782,8 MiB |
| Sintel · görüntü | 19/20 → 20/20 | 0 → 0 ms | 11,879 → 11,876 sn | 601,7 → 593,7 MiB |

Önceden aktarılan satırların başlangıç ve bitiş zamanları aynı kaldı. Kesilmiş veya kurgu sınırını geçen altı satır dışarıda kaldı. İlgisiz film çifti ses ve görüntü yöntemlerinin ikisinde de SRT üretmedi. [Main karşılaştırmasının ham verisi](./P2-MAIN-INTEGRATION-RESULTS.json)

Önceki FrameCheck README’sinde üç dakikalık 1080p ve 10 saniye GOP’lu bir çift için ses ve görüntüde 12/12 satır, ses analizinde 1,81 saniye ve görüntü analizinde 13,96 saniye raporlanmıştı. Bu ayrı deney yukarıdaki tabloya dahil edilmedi.

## Yeniden çalıştırma

Windows'ta proje dizininde üretim derlemesini hazırlayın. Film ve SRT dosyalarını yukarıdaki kaynaklardan alın. Örnekler bu ölçümde FFmpeg 9.0.2 ile kodlandı.

~~~powershell
npm ci
npx playwright install chromium
npm run build
python -m pip install imageio-ffmpeg
$runDir = 'node_modules/.editor-media'
python scripts/generate-editor-benchmark.py tos "$runDir/tos-master.mov" "$runDir/tos-en.srt" $runDir
python scripts/generate-editor-benchmark.py sintel "$runDir/sintel-master.mp4" "$runDir/sintel-en.srt" $runDir
node -e "const fs=require('node:fs');const p=process.argv[1];const cases=['tos','sintel'].flatMap(n=>JSON.parse(fs.readFileSync(p+'/'+n+'-manifest.json','utf8')));fs.writeFileSync(p+'/manifest.json',JSON.stringify(cases));" $runDir
$env:FRAMECHECK_BENCHMARK_RUNS = '3'
node scripts/benchmark-browser-transfer.cjs "$runDir/manifest.json" "$runDir/results.json"
~~~

Ses kurtarma karşılaştırmasını ve ilgisiz çift kontrolünü çalıştırmak için aynı dosya dizininde şu manifesti kullanın. Üç tekrar ayarı bir önceki komut bloğundan gelir.

~~~powershell
node -e "const fs=require('node:fs');const dir=process.argv[1];const [tos,sintel]=JSON.parse(fs.readFileSync(dir+'/manifest.json','utf8')).filter(x=>x.method==='audio');const unrelated={...tos,name:'tos-sintel-unrelated',target:sintel.target,cues:tos.cues.map(c=>({...c,expected:null})),expectNoMatch:true};fs.writeFileSync(dir+'/audio-recovery-manifest.json',JSON.stringify([tos,sintel,unrelated]));" $runDir
node scripts/benchmark-browser-transfer.cjs "$runDir/audio-recovery-manifest.json" "$runDir/recovery-results.json"
~~~

Görüntü hızlandırma ölçümü için aynı film dosyalarından aşağıdaki manifesti türetin. Üç tekrar ayarı önceki komut bloğundan gelir.

~~~powershell
node -e "const fs=require('node:fs');const dir=process.argv[1];const [tos,sintel]=JSON.parse(fs.readFileSync(dir+'/manifest.json','utf8')).filter(x=>x.method==='picture');const unrelated={...tos,name:'tos-sintel-picture-unrelated',target:sintel.target,cues:tos.cues.map(c=>({...c,expected:null})),expectNoMatch:true};fs.writeFileSync(dir+'/picture-optimized-manifest.json',JSON.stringify([tos,sintel,unrelated]));" $runDir
node scripts/benchmark-browser-transfer.cjs "$runDir/picture-optimized-manifest.json" "$runDir/picture-results.json"
~~~

Video oynatıcı üzerinden sınır doğrulamasını sınamak için son komuta **sintel-picture** senaryo adını ekleyin ve önce **FRAMECHECK_BENCHMARK_DISABLE_VIDEO_DECODER=1** ayarlayın.

| Orijinal girdi | SHA-256 |
| --- | --- |
| Tears of Steel MOV | efa9062d9cdb7a338e40ad530dfdf234806743f29ae6a1a136b97ece4e588e8f |
| Tears of Steel SRT | ce9578f6fe098a5821045a38884b229160f9e7ba27890448a92f5be330c6e6fe |
| Sintel MP4 | b7eff19b35f0f962beb7ffa316340d6813bc001a989f7b5e6ea604d5a001b1f3 |
| Sintel SRT | 4ed7e1f1bc5ff69fe33606960e4c048ba6766237bf33b132fef76e1a92cb64b2 |
