# CutCue Studio ürün planı

## Ürün ve kullanıcı

CutCue Studio, altyazı editörü, yerelleştirme uzmanı veya video incelemecisinin izlerken yakaladığı bir sorunu tam zamanı ve bağlamıyla editöre iletmesini sağlar. İlk hedef tek bir kişinin tek videoyu incelemesi. Başlangıç akışı örnek içerikle öğrenilebilir. Gerçek çalışma, yerel video ve altyazı dosyalarıyla aynı ekranda yürür.

**Ana görev** — İzle → altyazı satırını bul → konuma git → bulguyu kaydet → konumu yeniden aç → raporu teslim et.

| Karar | Mevcut çalışma |
| --- | --- |
| Girdi | İnceleme başına bir hedef video, karşılaştırılabilen iki UTF-8 SRT veya WebVTT altyazı sürümü ve yerleşik örnek. Sesle veya görüntüyle aktarım sırasında ikinci video kaynak olarak açılır. |
| Oynatma | Başlatma ve duraklatma, ses, hız, altyazı görünürlüğü, zaman çizgisi ve komşu altyazı satırlarına atlama. |
| İnceleme | Aranabilir altyazı listesi, aktif satırın takibi, altyazı şeritleri ve tıklanabilir bulgu işaretleri. |
| Bulgu | Yakaladığı anı sabitleyen form, kategori ve açıklama, ilişkilendirilen altyazı bağlamı, açık/çözüldü durumu, düzenleme/silme ve durum/kategori filtresi. |
| Teslimat | Sürümlü JSON raporu (mevcut altyazıyı ezmeden içe aktarılabilir) ve tablo araçları için CSV. Medya adı, zaman damgası, kategori, açıklama, durum, varsa altyazı kopyası ve iz bilgisi (`track`). |
| Kalite | Okuma hızı, satır uzunluğu, satır sayısı, ekranda kalma süresi ve çakışma kontrolleri. Kullanıcı eşikleri değiştirebilir ve bir uyarıyı bulguya dönüştürebilir. |
| Karşılaştırma | İki sürümdeki metin ve zaman farkları, ekleme, kaldırma ve bölünme/birleşme. Aynı videoda sürüm bazlı önizleme ve bulguya dönüştürme. |
| Senkronizasyon | Referans altyazıyla sabit kayma ve doğrusal zaman ölçeği. Video konuşma aralıklarıyla sabit kayma. Sonucu videoda önizleme, SRT indirme veya revizyon olarak saklama. |
| Kurgu hizalama | Hedef videoya uygun aynı dilde altyazıyla kesinti adayı, bölüm başına zaman kayması ve videoda önizleme. Yerleştirilemeyen satırlar çıktıdan önce incelemeye açılır. |
| Sesle altyazı aktarımı | Açık hedef video ile kaynak videonun ortak sesini tarar. Kaynağa zamanlanmış altyazıyı eşleşen bölümlere aktarır ve belirsiz satırları incelemeye açar. |
| Görüntüyle altyazı aktarımı | İki kurgunun ortak kare dizilerini ses izi olmadan eşler. Bölüm aralıkları, kaymalar ve belirsiz satırlar hedef video üzerinde incelenebilir. |
| Veri | Altyazı, bulgu ve kalite sınırları IndexedDB’de saklanır. Yerel medya tekrar seçildiğinde dosya içeriğiyle eşleşen inceleme yüklenir. |

## Tasarım dili

Masaüstünde 16:9 video alanı ve zaman çizgisi solda, altyazı ve bulgu sekmeleri sağda yer alır. Dar ekranda video, kontroller ve inceleme paneli tek sütuna iner. Mat antrasit yüzeyler ve ince ayırıcılar videonun görsel ağırlığını korur. Kehribar vurgu seçili altyazıyı, oynatma konumunu ve birincil eylemi gösterir. Geist metin, IBM Plex Mono zaman kodu için kullanılır. İngilizce arayüz, portföydeki proje dilini izler.

Altyazı takibi isteğe bağlı kaydırma yapar, odak sabit kalır. Bulguların durumu metinle görünür. Form odağı sınırlar, Escape ile kapanır ve çağıran denetime geri döner. Kısayollar çalışma alanında etkinleşir. Form ve arama alanları normal klavye davranışını korur.

## Mühendislik kararları

- React ve TypeScript uygulamasını kardeş projelerden bağımsız çalıştır. Tarayıcı hedefleri tek bir Browserslist dosyasından gelsin. Babel dönüşümü ve TypeScript tip kontrolü ayrı ilerlesin. Video bileşenini kullanıcı etkileşiminde dinamik import ile yükle ve üretim ağ isteğiyle doğrula. [Webpack dinamik import](https://webpack.js.org/guides/code-splitting/), [Babel tarayıcı hedefleri](https://babeljs.io/docs/babel-preset-env).
- Oynatma konumu için video elemanını kaynak al. Modelde tamsayı milisaniye, medya API’sinde saniye kullan. Altyazı aralıklarında başlangıç dahil, bitiş hariçtir. Örtüşen satırların her biri aktiftir.
- Bozuk altyazı bloklarını sayarak bildir ve geri kalan geçerli satırları içe aktar. Boş veya okunamayan izde mevcut altyazıyı koru. Altyazı metnini düz metin olarak göster. Stiller, konumlandırma ve VTT bölge ayarlarının tam gösterimi sonraki sürüme ait. [WebVTT biçimi](https://developer.mozilla.org/en-US/docs/Web/API/WebVTT_API/Web_Video_Text_Tracks_Format).
- Yerel video değişince nesne URL’sini serbest bırak ve bekleyen altyazı okumasını geçersiz kıl. Dosyanın tamamından elde edilen SHA-256 ile çalışma kaydını eşleştir. IndexedDB yazımında sürüm kontrolüyle eski sekmenin yeni kaydın üzerine yazmasını engelle.

## Mevcut sürümün durumu

| Durum | İş akışı | Kanıt ve sınır |
| --- | --- | --- |
| Tamamlandı | Yerel videoda altyazı ve zaman kodlu bulgu inceleme | Klavye akışı, oynatıcının ihtiyaç anında yüklenmesi, kalite bulgusu ve JSON/CSV teslimi otomasyon kapsamında. [Tarayıcı testleri](../tests/workspace.spec.ts) |
| Tamamlandı | Karşılaştırma ve tek videoda zaman düzeltmesi | Metin/zaman farkı, gecikme ve doğrusal kayma, konuşma aralığı ve iki altyazı zaman çizelgesiyle bölüm hizalama çalışıyor. [Algoritma testleri](../src/review.test.ts) |
| Tamamlandı | İki farklı kurgudan sesle ve görüntüyle aktarım | Sonuç kaynak ve hedef dosya adlarını, önizlemeyi, onaylı SRT çıktısını ve sürümlü JSON aktarım özetini (yöntem, bölüm kaymaları ve atlanan satır nedenleri) içerir. Revizyonu değiştirmeden önce açık onay ve önceki SRT’yi indirme seçeneği var. İki aktarım yolu kalıcı tarayıcı testlerinde özetin yeniden açılmada korunduğunu, iptal ve eşleşme bulunamamasından sonra mevcut revizyonun korunduğunu doğrular. Sesle aktarım video başına 10 dk ve 96 MiB sınırında çalışır. Görüntü aktarımında 10 dk sınırı var. İki dakika üzerindeki kaba tarama kaynağı 1.000 ms, hedefi 250 ms aralıklarla örnekler. [Aktarım özeti](../src/transfer-summary.ts), [tarayıcı testleri](../tests/workspace.spec.ts) |
| Tamamlandı | Aktarılan revizyonu kalite kontrolden geçirip teslim etme | **Use as revision** ortak izi seçer. Oynatıcı, altyazı listesi, zaman çizgisi, Checks ve bulgu bağlamı bu izi kullanır. Yalnızca revizyonu olan hedefte aktarım, kalite bulgusu ve yeniden açma aynı tarayıcı testinde çalışır. [İz seçimi ve kalite kontrolü](../src/App.tsx#L63), [tarayıcı testleri](../tests/workspace.spec.ts) |
| Tamamlandı | Oturuma dönme ve işi başka tarayıcıya taşıma | Aynı dosya içeriğini yeniden seçince IndexedDB kaydı (seçili iz ve aktarım özeti dâhil) geri yükleniyor. Sürümlü tam inceleme yedeği (`kind: 'review-backup'`, `schemaVersion: 1`) dışa aktarılıp yeni tarayıcı profilinde aynı videoyla geri yüklenebiliyor; yanlış video veya aktarım özeti reddediliyor, mevcut inceleme üzerine yazılırken onay isteniyor ve çakışan sekmede geri yükleme engelleniyor. Revizyon değişikliği 1 adım geri alınabiliyor. [Yedek şeması](../src/review-backup.ts), [depolama şeması](../src/review-storage.ts), [tarayıcı testleri](../tests/workspace.spec.ts) |
| Kısmi | Yayın, cihaz ve erişilebilirlik | [CutCue Studio CI](../../.github/workflows/cutcue-studio-ci.yml) Chrome ve Firefox paketlerinin yanında Chromium, Firefox ve WebKit’te [statik yayın provasını](../tests/static-preview.spec.ts) çalıştırır. Prova `dist/` çıktısında HTTP 206 yanıtını ve dönen baytları, dinamik modül yüklemeyi, 375 px görünümü, oynatmayı ve bulgu kaydı, dışa aktarımı ve yeniden açmayı kapsar. Gerçek macOS/iOS Safari cihazı, ekran okuyucu ve pilot kullanıcı doğrulaması açık. |

## Sıradaki adımlar

Önerilen sıra, kısa klipte aktarım → kalite kontrolü → editöre teslim döngüsünü bitirip uzun kurgu hedefini gerçek dosyalarla ölçmek. Portföy gösterimi ve günlük editör kullanımı aynı çekirdek akışı paylaşır.

| Öncelik | İş | Bittiğinde |
| --- | --- | --- |
| P1 · Sonucu denetlenebilir ve taşınabilir yap | Aktarım yöntemini, kaynak ve hedefi, bölüm kaymalarını ve atlanan satırları sürümlü bir özette sakla. Önceki revizyonu bir adım geri almayı ve gerekirse seçili izi kalıcı tutmayı tasarla. Editöre giden bulgu raporu, aktarım özeti ve tam inceleme yedeği kendi amaçlarına göre sürümlenir. | SRT ile birlikte hangi satırların çıktıya girdiği ve neden incelemeye bırakıldığı görülebilir. Geçerli yedek yeni profilde aynı videoyla açılır. Yanlış video veya çakışan kayıt, mevcut incelemeyi sessizce değiştirmez. |
| P1 · Yayın provası ve pilot | Statik sunucuda doğrudan açılışı ve video aralığı isteklerini doğrula. Chromium, Firefox ve WebKit’te test et, gerçek Safari/iOS cihazında ve ekran okuyucuyla kısa inceleme yap. İlk pilotu birkaç editör ve temsilî medya çiftiyle yürüt. | Bir kullanıcı ilk bulguyu kaydedip çıktıyı alır, ikinci kişi bulgunun ait olduğu izi ve zamanı açar. 375 pikselde yatay taşma görülmez. İptal veya desteklenmeyen medyada mevcut revizyon korunur. |
| P2 · Uzun kurgu ve elle eşleme | Dosya çiftlerinde doğru eşleşme oranı, aktarılan satır oranı, zaman hatası, analiz süresi ve en yüksek bellek kullanımını ölç. Sessizlik, sabit ve tekrar eden görüntü, kesinti, yeniden kodlama ve hız değişimini ayrı değerlendir. Manuel eşleme noktalarını atlanan satırların sıklığı ve pilot ihtiyacı üzerinden değerlendir. | [Çekirdek ölçümü](./P2-BENCHMARK.md) ve kodlanmış sentetik çiftlerle [üretim sürümü tarayıcı ölçümü](./P2-BROWSER-BENCHMARK.md) tamamlandı. Görüntü taraması 250 ms kaymış bölümün 7 satırını geri kazandı. Sesin parçalı çözülmesi 9:59 MP4 ve WebM çiftlerinde doğruluk korunurken tepe belleği düşürdü. **Manual align** hız ve kesinti hizalamasını destekler. Ses için 10 dk / 96 MiB ve görüntü için 10 dk sınırı geçerli. Temsilî editör medyası ve düşük bellekli cihaz ölçümü açık. [Elle eşleme](../src/manual-alignment.ts) |
| Karara bağlı · Ekip kullanımı | Birden fazla editörün aynı incelemeyi sürdürme ihtiyacı doğrulanırsa paylaşım, yetki, yorum ve sürüm geçmişini planla. | Hedef kullanıcı, medya saklama yaklaşımı ve iş akışına giren teslim formatı belli olur. |

## Ürün ve mühendislik çapraz incelemesi

| Soru | Plan kararı |
| --- | --- |
| Mühendislik → Ürün · İlk sürümün başarı ölçütü hızlı portföy gezintisi mi, editörün kendi dosyasıyla işi tamamlaması mı? | Yerel tek kullanıcı iş akışı kısa, beklentileri belli iki medya çiftiyle baştan sona çalışmalı. Aynı akış portföy demosuna temel olur. Sürümün ilk hedef kitlesi ürün sahibinin kararıyla kesinleşir. |
| Mühendislik → Ürün · Eşleştirilemeyen satırlarda manuel düzeltme ilk sürümün şartı mı? | İlk adım açık kapsam, dışlama onayı ve önceki revizyonu koruma. Elle eşleme ihtiyacı pilot sırasında ölçülür. |
| Ürün → Mühendislik · Aktarılan revizyonu kalite kontrollerine bağlamak için şema değişikliği gerekir mi? | İz tercihi ve bir adımlık revizyon geçmişi, v1 kaydında isteğe bağlı alanlardır. Eski kayıtların varsayılan izi yüklü dosyalardan türetilir. Önceki revizyon ile aktarım özeti video yeniden açıldığında da geri alınabilir. |
| Ürün → Mühendislik · Uzun videoyu açmadan önce hangi teknik kanıt gerekli? | Önce 30–60 saniyelik bilinen kurgu çiftleriyle doğruluk kazanılır. Ardından H.264/AAC, VP8/Opus ve sessiz MP4 ile mevcut sınırlar, analiz süresi, bellek ve iptal ölçülür. |

## Kullanıcı doğrulaması

- Editör pilotu için ses ve görüntü kurgu çiftleri, [katılımcı görevleri](./pilot/START-HERE.md), [geri bildirim formu](./pilot/FEEDBACK.md) ve [başarı ölçütleri](./pilot/FACILITATOR.md) hazır. Katılımcı oturumları ve gerçek iPhone Safari ve VoiceOver doğrulaması açık.

- Kısa örneği ilk kez açan bir kullanıcıyla ilk bulguya kadar geçen süreyi ölç. Başlangıç hedefi bir dakika. Sonra raporu teslim alan kişinin satırı ve doğru video konumunu bulabildiğini doğrula.
- İlk turda editörün hangi uygulamada çalıştığını ve hangi çıktıyı açtığını öğren. SRT, CSV, JSON veya başka bir teslim biçimi önceliği buna göre belirlenir.
- Uzun kurgu öncelikliyse temsilî klip süresini, yaygın codec ve konteyneri ve gerekli zaman hassasiyetini belirle. Bunlar performans çalışmasının kabul ölçütüne girer.
