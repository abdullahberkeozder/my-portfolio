# CutCue Studio kullanım kılavuzu

İlk kurulum ve kısa aktarım örneği için [proje README’sine](../README.md) bakın. Bu kılavuzdaki düğme adları uygulamadaki İngilizce etiketleri izler.

## Klavye kısayolları

Çalışma alanı içinde odak varken (form ve düğme etkileşimlerini bozmadan):

| Tuş | İşlev |
| --- | --- |
| `K` / `Space` | Oynat veya duraklat |
| `J` / `L` | 5 saniye geri / ileri atla |
| `[` / `]` | Önceki / sonraki altyazı satırına git |
| `I` | O anki zaman kodunda yeni bulgu ekle |

## Tarayıcı desteği

- **Masaüstü (birincil):** Güncel Chrome/Chromium, Firefox ve Safari sürümleri tam inceleme, ses/görüntü aktarımı ve yedekleme akışları için hedeflenir.
- **Mobil:** 375 px ve üzeri ekranlarda tek sütunlu inceleme, oynatma ve bulgu okuma desteklenir; yüksek bellek gerektiren uzun ses/görüntü aktarımı masaüstü tarayıcılar için önerilir.

## Örnek inceleme

1. Stillwater örneğinde oynat düğmesine basın veya listeden bir altyazı seçin. **Subtitles** şeridi her altyazının video üzerindeki aralığını gösterir.
2. **Checks** bölümünde örneğin son satırındaki okuma hızı ve çakışma uyarılarını açın. **Limits** ile eşikleri değiştirin, zaman koduna tıklayıp sorunu videoda görün.
3. **Report issue** bir uyarıyı düzenlenebilir bulgu taslağına dönüştürür. **Add issue** ile oynatma anından manuel bulgu da oluşturabilirsiniz. **Issues** sekmesinde bulguları durum/kategoriye göre filtreleyebilir, düzenleyebilir veya silebilir (1 adım **Undo delete** ile geri alabilirsiniz). **Issues** şeridindeki bayrak ilgili zamanı ve bulguyu açar.
4. **Export issues** ile inceleme raporunu sürümlü JSON ya da iz bilgisini (`track`) içeren CSV olarak indirin. Alıcı editör aynı raporu **Issues → Import JSON** ile mevcut altyazısını ezmeden kendi oturumuna birleştirebilir.

Kendi içeriğiniz için **Open video** ile bir dosya açın, ardından **Import subtitles** ile UTF-8 SRT veya WebVTT altyazısını yükleyin. Video desteği tarayıcının codec desteğine bağlıdır.

## Altyazı sürümlerini karşılaştırma

1. Örnek incelemede **Compare** sekmesini açın. Stillwater’ın iki sürümü hazır gelir. Kendi incelemenizde **Baseline** ve **Revision** alanlarına birer UTF-8 SRT veya WebVTT dosyası yükleyin.
2. Metin değişikliklerini, başlangıç ve bitiş farklarını, eklenen veya kaldırılan satırları ve bölünmüş ya da birleşmiş altyazıları inceleyin. **Timing tolerance**, varsayılan 100 ms içindeki zaman farklarını değişiklik saymaz.
3. İki taraftan birinin zaman koduna basın. Video o konuma gider ve o sürümün altyazısını gösterir. **Report difference** ile düzenlenebilir bir bulgu oluşturun. JSON raporu iki sürümün dosya adlarını ve ilgili altyazı aralıklarını taşır.

Eşleştirme aynı video kurgusunun iki altyazı sürümü için tasarlandı. Metin değişmişse ve aralıklar da çakışmıyorsa satırlar eklenen ve kaldırılan olarak görünebilir.

İki iz yüklüyse **Review track** seçimi altyazı listesi, zaman çizgisi, **Checks** ve yeni bulgular için kullanılır. **Compare** içindeki **Video captions** bunu değiştirmeden geçici önizleme yapar. **Use as revision** sonucu kaydeder ve inceleme izi olarak seçer. Yalnızca revizyonu olan videolar yeniden açıldığında doğrudan o izle başlar.

Mevcut bir revizyonu içe aktarma veya zaman düzeltme sonucuyla değiştirmek için **Replace revision** ile onay verin. Onay ekranındaki **Download previous SRT**, güncel revizyonu düz metin SRT olarak indirir. İndirme ve iptal, incelemedeki revizyonu korur. Revizyonu değiştirdikten sonra **Compare** üstündeki **Undo**, önceki revizyonu ve varsa aktarım özetini tek adımda geri getirir. Önceki revizyon ve özeti aynı videoyu yeniden açtığınızda da kullanılabilir ve tam inceleme yedeğine dahil edilir.

## Altyazı zamanını otomatik düzeltme

1. **Compare → Sync timing** bölümünü açın. Stillwater örneği, başlangıçtan kaydırılmış ve zamanla farkı büyüyen bir altyazıyla gelir.
2. **Baseline subtitles** ile iyi zamanlanmış bir altyazıyı referans alın ya da **Video speech** ile videodaki konuşma aralıklarını kullanın. **Analyze timing** önerilen kaymayı ve zaman ölçeğini gösterir.
3. Önceki ve düzeltilmiş zaman düğmeleriyle iki sonucu videoda karşılaştırın. **Download SRT** düzeltilmiş zamanları ve düz metni indirir. **Use as revision** sonucu incelemeye revizyon olarak kaydeder.

Referans altyazı yolu eşleşen metinlerden sabit kaymayı ve zamanla büyüyen farkı ölçebilir. Video sesi analizi ±60 saniye içinde sabit kayma arar. Bu yol tarayıcının sesi çözebildiği, en çok 20 dakika ve 96 MiB boyutundaki klipleri destekler. Düşük uyumda ya da klip boyunca belirgin biçimde değişen kaymalarda ek doğrulama gerekir.

## Farklı kurgular arasında altyazı hizalama

1. İzlediğiniz videoya senkron altyazıyı **Baseline**, başka kurguya ait aynı dildeki altyazıyı **Revision** olarak yükleyin. **Compare → Sync timing → Baseline · different cut** seçin. Stillwater ile denemek için **Different cut sample** seçmeniz yeterli.
2. **Analyze timing** ile her bölümün zaman kaymasını ve olası kesintinin her iki kurgudaki aralığını görün. Stillwater örneği, hedef kurgunun bir noktada 4,2 saniye kısaldığını ve ileride 2,5 saniye uzadığını gösterir. Bölümün zaman kodu düzeltilen altyazıyı videoda açar.
3. **Other cut cues to review** otomatik yerleştirilemeyen satırları gösterir. Başka kurgudaki bu satırları çıktıdan çıkarmayı onayladıktan sonra **Download SRT** veya **Use as revision** kullanın. Yalnızca temel altyazıda görünen satırlar ayrı listelenir ve düzeltilmiş dosyaya otomatik eklenmez.

Bölümler, her iki dosyada aynı sırayla bulunan benzersiz altyazı metinlerinden çıkarılır. Her kesinti için iki tarafta da en az ikişer uyumlu satır ve en az 700 ms kalıcı kayma farkı gerekir. Zaman aralıkları olası kesinti konumunu daraltır. Kesin kareyi bulmak veya yalnızca iki video dosyasıyla çalışmak için medya tabanlı eşleşme gerekir.

## İki video arasında sesle altyazı aktarma

1. **Open video** ile hedef kurguyu açın. **Compare → Transfer by audio** bölümüne gidin.
2. **Source video** ile diğer kurguyu, **Source subtitles** ile ona senkron UTF-8 SRT veya WebVTT dosyasını seçin. **Match audio** ortak sesi tarar ve bölüm başına kaymayı gösterir.
3. Bölümün zaman koduna basarak hedef videoda sonucu kontrol edin. Yerleştirilemeyen satırlar **Other cut cues to review** altında görünür. Çıktının kapsamını onayladıktan sonra SRT indirin veya revizyonu kaydedin.

Eşleme, iki videonun tarayıcıda çözülebilen ve ortak ses içeren izlerine dayanır. Uyumlu yerel dosyalarda ses paketleri kademeli çözülür ve 8 saniyelik bloklarda yeniden örneklenir. Video başına sınır 10 dakika ve 96 MiB’dir. Her eşleşen bölüme sabit kayma uygulanır. Dublaj, tempo değişimi, uzun sessizlikler veya tekrarlanan sesler eşleşme kapsamını azaltabilir. Altyazı metni ve satır süreleri korunur.

Ses ve görüntü aktarımının sonuçları, analizde kullanılan kaynak ve hedef video dosyalarının adlarını gösterir. **Download summary JSON**, aktarım yöntemini, kaynak/hedef dosya adlarını, bölüm kaymalarını ve atlanan satır nedenlerini sürümlü JSON (`transfer-summary`) olarak indirir; revizyon kaydedildiğinde bu özet de korunur. İptal ettiğinizde veya güvenilir eşleşme bulunamadığında mevcut revizyonla incelemeye devam edebilirsiniz.

## İki video arasında görüntüyle altyazı aktarma

1. **Open video** ile hedef kurguyu açın. **Compare → Transfer by picture** bölümünde kaynak videoyu ve ona senkron UTF-8 SRT veya WebVTT dosyasını seçin.
2. **Match pictures** iki videodaki ortak görüntü dizilerini arar. Sonuçta kaynak ve hedef aralıkları, örnek sayısı ve her bölümün zaman kayması görünür. Zaman koduna basarak hizalanmış altyazıyı hedef videoda kontrol edin.
3. Kesinti sınırındaki veya eşleşmeyen satırları **Other cut cues to review** altında inceleyin. Aktarılabilen satırları SRT ve özet JSON olarak indirin veya revizyon olarak kaydedin.

Görüntü analizi tarayıcıda kare örnekleriyle çalışır ve ses izi gerektirmez. Video başına süre sınırı **10 dakika**. İki dakikaya kadar her iki video 250 ms aralıkla örneklenir. Daha uzun videolarda kaba tarama kaynağı 1.000 ms, hedefi 250 ms aralıkla okur. Ardından bölüm sınırları ve kayma ince örneklemeyle iyileştirilir. Uzun sabit planlar, tekrarlanan görüntüler, büyük kadraj farkları ve hız değişimleri aktarım kapsamını azaltabilir.

## Elle eşleme noktaları (Manual align)

Hız değişimli kurgularda (ör. PAL/NTSC sapması) veya otomatik eşleşmeyen videolarda **Compare → Manual align** bölümünü kullanın. Yüklü izden ya da yeni bir `.srt`/`.vtt` dosyasından 1 nokta ile sabit kayma, 2+ nokta ile parçalı doğrusal hız/kesinti hizalaması yapabilir; oynatıcının o anki konumunu tek tıkla hedef zamana alabilir, sonucu SRT ve `method: 'manual'` özet JSON olarak indirebilirsiniz.

## İncelemeye geri dönme ve tam yedekleme

**Saved on this device**, temel altyazı, revizyon, aktarım özeti, bulgular ve kontrol sınırlarının tarayıcıda kaydedildiğini gösterir. Sayfayı yeniledikten sonra örnek inceleme kendiliğinden, yerel inceleme ise aynı video dosyası yeniden seçilince yüklenir. Video dosyasının içeriği SHA-256 ile eşleştirilir. Tarayıcı depolaması dolduğunda (`QuotaExceededError`) veya silindiğinde yerel kayıt korunamaz; çalışmayı başka bir tarayıcı profiline taşımak için **Backup → Download review backup** ile sürümlü tam inceleme yedeği (`review-backup`) indirip aynı videoyla **Restore review backup** üzerinden geri yükleyebilirsiniz. Yanlış video dosyası reddedilir, dolu inceleme üzerine yazılırken onay istenir.

Video aynı içeriğe sahipse farklı bir dosya adıyla açıldığında da yedek geri yüklenebilir. Başka bir videoya ait yedek denendiğinde açık incelemenin kayıtları korunur.
Seçilen inceleme izi de saklanır. Yeni bulgular, oluşturuldukları izin adını ve o andaki altyazı metnini taşır. İz adı bulgu ekranında, JSON ve CSV raporlarında görünür.

İki sekmede aynı inceleme açıksa, eski sekmenin yazması engellenir. Bu durumda o sekmedeki bulguları JSON veya CSV olarak dışa aktarabilir ve ardından incelemeyi yeniden açabilirsiniz.

## Örnek medya

`public/media/stillwater.webp` yerleşik ImageGen ile üretilen özgün kapak görselidir. `public/media/stillwater.mp4`, bu görselden oluşturulmuş yavaş yakınlaşma ve sentetik İngilizce anlatım içeren 36 saniyelik bir inceleme klibidir. Örnek altyazıda metin, zamanlama, okuma hızı ve çakışma incelemesi için kasıtlı farklar bulunur.

Kullanılan ImageGen istemi

> Create one ultra-wide 16:9 cinematic documentary still for a video subtitle review demo titled Stillwater. Overhead drone photograph looking diagonally along a rugged Atlantic coast, dark volcanic rocks and wet charcoal sand rising from the left, saturated dark petrol-blue ocean on the right, one broad curling band of luminous sea foam cutting across the middle, subtle late-afternoon warm light touching bronze textured rock. High angle, immediate visual impact, authentic natural materials, restrained cinematic color grade, fine photographic detail, strong contrast but no crushed detail. Full bleed edge to edge, visually quiet dark lower section for captions added separately. No people, no buildings, no text, no logos, no UI, no borders. Photorealistic frame from an artful short nature documentary.
