# FrameCheck

**Altyazıyı yeni kurguya taşıyın, sonucu videoda doğrulayın ve bulguları editöre teslim edin.**

Bir filmin yeni kurgusu geldiğinde mevcut altyazı bazı sahnelerde erken, bazılarında geç kalabilir. FrameCheck iki videodaki ortak ses veya görüntüden bölüm kaymalarını bulur. Önerileri zaman çizelgesinde kontrol edebilir, satırları düzenleyebilir ve sonucu altyazı ya da kurgu programı işaretçileri olarak dışa aktarabilirsiniz. Video ve altyazılar tarayıcıda işlenir.

[Hızlı başlangıç](#hızlı-başlangıç) · [Örnek aktarım](#örnek-kurgu-aktarımı) · [Ölçümler](#ölçümler) · [Kullanım rehberi](./docs/USER-GUIDE.md)

![FrameCheck’te Sintel örneği, altyazılar ve bulguların yer aldığı zaman çizelgesi](./docs/workspace-preview.png)

## Hızlı başlangıç

Node.js **20.19 veya üzeri** gerekir. Depo zaten bilgisayarınızdaysa `framecheck/` dizininde son iki komutu çalıştırın.

~~~sh
git clone https://github.com/abdullahberkeozder/my-portfolio.git
cd my-portfolio/framecheck
npm ci
npm run dev
~~~

[Çalışma alanını](http://127.0.0.1:4173/) açın. **Sintel** örneğinde bir altyazı satırına tıklayın, **Checks** sekmesinde bir uyarı seçin ve **Report issue** ile ilk bulgunuzu kaydedin. **Export issues** menüsünden rapor alabilirsiniz.

## Üç çalışma modu

| Mod | Ne yapabilirsiniz? |
| --- | --- |
| **Review** | Videoyu, altyazıyı ve ses dalga formunu birlikte inceleyin. Zaman çizelgesinde satırların kenarlarını sürükleyin, metni düzenleyin ve zaman kodlu bulgu kaydedin. |
| **Conform** | İki video arasında ortak ses veya görüntüyle altyazı aktarın. Zaman kaymasını düzeltin, elle eşleme noktaları verin veya kayıtlı kesinti haritasını diğer dillere uygulayın. |
| **Diff** | Altyazı sürümlerindeki metin, zamanlama, ekleme ve silmeleri karşılaştırın. Bir farkı bulguya dönüştürmeden önce her iki sürümü videoda önizleyin. |

## Örnek kurgu aktarımı

| Yöntem | Hedef video | Kaynak video | Kaynak altyazı |
| --- | --- | --- | --- |
| Ortak ses | [audio-target.mp4](./tests/fixtures/audio-target.mp4) | [audio-source.mp4](./tests/fixtures/audio-source.mp4) | [audio-source.srt](./docs/pilot/audio-source.srt) |
| Ortak görüntü | [review-target.mp4](./tests/fixtures/review-target.mp4) | [review-source.mp4](./tests/fixtures/review-source.mp4) | [review-source.srt](./docs/pilot/review-source.srt) |

1. **Open video** ile hedef kurguyu açın. **Conform** modunda **Transfer by audio** veya **Transfer by picture** seçin.
2. Kaynak video ve SRT’yi yükleyin. **Match audio** veya **Match pictures** ile analizi başlatın.
3. Bulunan bölümlere tıklayıp hedef videoda altyazıyı kontrol edin. **Other cut cues to review** altında atlanan satırları inceleyin. **Download SRT** ve **Download summary JSON** ile çıktı alın ya da **Use as revision** ile kaydedin.

## Çıktı ve geri dönüş

- **Kurgu teslimi.** Proje kare hızını seçin ve bulguları Premiere Pro Marker CSV, DaVinci Resolve Marker EDL, JSON veya CSV olarak dışa aktarın.
- **Çok dilli teslim.** **Batch apply to other languages** ile kayıtlı kesinti haritasını birden fazla SRT veya WebVTT dosyasına uygulayın. Dilleri tek tek SRT veya özet içeren tek bir ZIP olarak indirin.
- **İncelemeye geri dönüş.** Revizyon değişmeden önce önceki SRT’yi indirebilirsiniz. **Undo** önceki revizyonu ve aktarım özetini geri getirir. Başka bir tarayıcı profiline taşınmak için **Project menu → Backup** altında tam inceleme yedeği alın ve geri yüklerken aynı videoyu açın.

UTF-8 SRT ve WebVTT içe aktarılabilir. Video desteği tarayıcıya ve codec’e bağlıdır. Uyumlu WebCodecs yolunda sesle aktarımın üst sınırı video başına **60 dakika ve 2 GiB**, görüntüyle aktarımın üst sınırı **60 dakika**. Oynatıcı üzerinden görüntü örneklemesinde **10 dakika**, klasik ses çözmede **10 dakika ve 96 MiB** sınırı geçerlidir.

## Ölçümler

Açık film görüntülerinden hazırlanan iki 9:59 kurgu çiftinde ses ve görüntü yöntemlerinin her biri beklenen **94/94 satırı** aktardı. *Sintel*’deki karartma sınırında kalan satır 0 ms hatayla geri kazanıldı. Çıkarılan satırlar dışarıda kaldı. Ölçümler Windows Chromium’da, kurgu noktaları ve beklenen SRT zamanları önceden bilinen çiftlerle yapıldı. [Film çiftleri, yöntem ve ham sonuçlar](./docs/P2-EDITOR-BENCHMARK.md) · [Sentetik ölçümler](./docs/P2-BROWSER-BENCHMARK.md)

## Geliştirme

**React, TypeScript, Webpack, WebCodecs, Web Workers ve IndexedDB.**

| Komut | Doğruladığı |
| --- | --- |
| `npm test` | Altyazı, kesinti eşleme, rapor, yedek ve ZIP işlevleri |
| `npm run test:browser` | Playwright ile inceleme, aktarım, dışa aktarım ve geri yükleme |
| `npm run test:static` | Chromium, Firefox ve WebKit’te statik üretim çıktısı ve HTTP 206 |
| `npm run build` | `dist/` altında statik üretim çıktısı |

Tarayıcı testlerinden önce `npx playwright install chromium firefox webkit` çalıştırın. Pilot editör teslimleri ve gerçek iPhone Safari + VoiceOver doğrulaması açık. [CI iş akışı](../.github/workflows/framecheck-ci.yml) · [Ürün planı](./docs/PRODUCT-PLAN.md)

Sintel kesiti ve kapak karesi © Blender Foundation, CC BY 3.0. Altyazı sürümleri inceleme için kasıtlı farklılıklar içerir. [Örnek medya atfı](./public/licenses/sintel-CC-BY-3.0.txt) · [Proje lisansı](../LICENSE)
