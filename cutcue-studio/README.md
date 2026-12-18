# CutCue Studio

**Altyazıyı yeni video kurgusuna taşıyın, sonucu videoda doğrulayın ve zaman kodlu bulguları teslim edin.**

Bir videonun kısaltılmış sürümü geldiğinde eski altyazıyı baştan zamanlamak gerekebilir. CutCue Studio, iki videodaki ortak ses veya görüntüyü kullanarak aynı bölümleri bulur. Hedef kurgu için yeni zamanlar önerir ve eşleşmeyen satırları incelemeye bırakır. Altyazı editörleri ve yerelleştirme ekipleri sonucu oynatıcı, altyazı listesi ve zaman çizelgesi üzerinden kontrol edebilir.

[Kurulum](#yerel-kurulum) · [Örnek aktarım](#örnek-bir-kurguyu-aktarın) · [Kullanım kılavuzu](./docs/USER-GUIDE.md) · [Ölçümler](./docs/P2-BROWSER-BENCHMARK.md)

![CutCue Studio’da Stillwater videosu, seçili altyazı satırı ve zaman çizelgesi](./docs/workspace-preview.png)

## Yerel kurulum

Node.js **20.19 veya üzeri** ve npm gerekir. CutCue Studio, [my-portfolio deposunun](../README.md) `cutcue-studio/` dizininde yer alır. GitHub’dan ilk kez indiriyorsanız proje dalıyla başlayın.

```sh
git clone --branch codex/cutcue-studio https://github.com/abdullahberkeozder/my-portfolio.git
cd my-portfolio/cutcue-studio
npm ci
npm run dev
```

Depo zaten bilgisayarınızdaysa proje dalındaki `cutcue-studio/` dizininde son iki komutu çalıştırın. [Çalışma alanını](http://127.0.0.1:4173/) açın. Kurulum GitHub ve npm erişimi gerektirir. İncelediğiniz video ve altyazı dosyaları tarayıcıda işlenir.

## Önce bir bulgu kaydedin

Uygulama, altyazıları hazır olan **Stillwater** örneğiyle açılır. Bir altyazı satırına tıklayarak videoyu o zamana götürün. **Checks** bölümünden bir uyarıyı açın ve **Report issue** ile notunuzu kaydedin. **Export issues** menüsünden JSON veya CSV indirdiğinizde editöre iletebileceğiniz ilk rapor hazır olur.

## Örnek bir kurguyu aktarın

| Yöntem | Hedef video | Kaynak video | Kaynak altyazı |
| --- | --- | --- | --- |
| Ortak ses | [audio-target.mp4](./tests/fixtures/audio-target.mp4) | [audio-source.mp4](./tests/fixtures/audio-source.mp4) | [audio-source.srt](./docs/pilot/audio-source.srt) |
| Ortak görüntü | [review-target.mp4](./tests/fixtures/review-target.mp4) | [review-source.mp4](./tests/fixtures/review-source.mp4) | [review-source.srt](./docs/pilot/review-source.srt) |

1. **Open video** ile hedef kurguyu açın. **Compare** sekmesinde çiftinize göre **Transfer by audio** veya **Transfer by picture** seçin.
2. **Source video** ve **Source subtitles** alanlarını doldurup **Match audio** ya da **Match pictures** ile analizi başlatın.
3. Bulunan bölümlerin zaman kodlarından hedef videoya atlayın. **Other cut cues to review** altında dışarıda kalacak satırları kontrol edin ve çıktı kapsamını onaylayın.
4. **Download SRT** ile yeni zamanları, **Download summary JSON** ile bölüm kaymalarını ve atlanan satırların nedenlerini indirin. Sonucu hedef videonun inceleme izi olarak kullanmak için **Use as revision** seçin.

Mevcut bir revizyonu değiştirirken uygulama onay ister ve önceki SRT’yi indirme seçeneği sunar. **Undo**, önceki revizyonu aktarım özetiyle birlikte geri getirir. İki çiftle de ayrıntılı çalışmak için [editör pilotu görevlerini](./docs/pilot/START-HERE.md) izleyin.

## Kendi dosyalarınızla çalışın

| İş | Kullanılacak bölüm |
| --- | --- |
| Aynı kurguya ait altyazı sürümlerini karşılaştırın | **Compare** içinde **Baseline** ve **Revision** |
| Sabit zaman kaymasını veya zamanla büyüyen farkı düzeltin | **Compare → Sync timing** |
| Hız değişiminde kendi eşleme noktalarınızı verin | **Compare → Manual align** |
| Bağlı incelemeyi başka tarayıcı profiline taşıyın | **Backup → Download review backup**, ardından aynı videoyla **Restore review backup** |

Altyazı girişi UTF-8 **SRT** ve **WebVTT** dosyalarını destekler. Video desteği tarayıcının codec desteğine bağlıdır. Video başına sesle aktarım sınırı **10 dakika ve 96 MiB**, görüntüyle aktarım sınırı **10 dakika**. Hız değişimleri, uzun sessizlikler ve tekrarlanan görüntüler eşleşme kapsamını düşürebilir. **Saved on this device** durumunu gördüğünüzde aynı videoyu yeniden seçerek tarayıcıdaki incelemeye dönebilirsiniz. Tam inceleme yedeği video dosyasını içermez.

## Geliştirme ve doğrulama

CutCue Studio, **React, TypeScript, Webpack ve Babel** ile geliştirilir. Oynatıcı, altyazı karşılaştırması ve analiz modülleri ihtiyaç duyulduğunda yüklenir. Medya eşleme hesapları Web Worker’da çalışır. Uyumlu ses girişlerinde WebCodecs, ses paketlerini kademeli çözer. İncelemeler IndexedDB’de tutulur.

| Komut | Ne çalıştırır |
| --- | --- |
| `npm test` | Aktarım, altyazı, bulgu ve yedekleme birim testleri |
| `npm run test:browser` | Playwright ile inceleme, aktarım ve geri yükleme akışları |
| `npm run test:static` | Üretim derlemesi, üç tarayıcıda statik inceleme ve video için HTTP 206 kontrolü |
| `npm run build` ve `npm run preview` | `dist/` üretim çıktısı ve [yerel statik sunucu](http://127.0.0.1:4175/) |

Tarayıcı testlerinden önce `npx playwright install chromium firefox webkit` çalıştırın. [GitHub Actions iş akışı](../.github/workflows/cutcue-studio-ci.yml)

Ölçülen sentetik 9:59 çiftlerinde parçalı ses çözme, Windows Chromium’da tepe belleği MP4’te **%50,2**, WebM’de **%30,3** düşürdü. Her iki çiftte **28/28** satır aktarıldı ve en büyük zaman hatası **6 ms** kaldı. Editör pilotu ve gerçek iPhone Safari + VoiceOver doğrulaması açık. [Ölçüm yöntemi ve ham sonuçlar](./docs/P2-BROWSER-BENCHMARK.md) · [Ürün planı](./docs/PRODUCT-PLAN.md)

[Lisans](../LICENSE) · [Bağımlılık lisansları](./public/licenses/) · [Açık kaynak referansları](./docs/OPEN-SOURCE-REFERENCES.md)
