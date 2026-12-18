# CutCue Studio · P1 editör pilotu yürütme rehberi

Katılımcıya [pilot görevlerini](./START-HERE.md) ve örnek medya dosyalarını iletin. Bu rehberdeki beklenen değerleri görevler öncesinde paylaşmayın. Pilotu üç editörle başlatın. Bir katılımcı sesle, diğeri görüntüyle başlasın. Üçüncü katılımcının sırasını kayda alın. Yardım gerekiyorsa ilk takılma noktasını önce gözlem notuna yazın.

## Medya ve beklenen çıktılar

| Görev | Düzenleme | Beklenen sonuç |
| --- | --- | --- |
| A · Ortak ses | Kaynaktaki 5–9 saniye bölgesi hedefte farklı, üç saniyelik bir ses bölümüyle değiştirildi. Hedefte ayrıca 16 kHz’de 93 örnek başlangıç boşluğu var. Görüntü tek renktir. | `method: audio`, iki bölüm, iki taşınmış satır. `Removed audio.` atlanır ve özette `outside-matched-sections` görünür. `After the audio cut.` yaklaşık **00:00:09.306** zamanına gelir. Örnek kabul aralığı **±32 ms**. İlk bölüm yaklaşık sıfır kaymalı, ikinci bölüm yaklaşık **−1.000 ms** kaymalı. |
| B · Sessiz görüntü | Kaynaktaki 4–6 saniye arası hedef kurgudan çıkarıldı. İki dosyada da ses izi yoktur. | `method: image`, iki bölüm, iki taşınmış satır ve bölüm kaymaları **0 ms**, **−2.000 ms**. `Removed scene.` SRT’ye girmez, JSON’da `outside-matched-sections` görünür. Hızlı satır hedefte **00:00:05.500–00:00:05.900** aralığına gelir ve varsayılan eşiklerde okuma hızı bulgusu üretir. |

Klipler, eşlemenin doğru bölümü bulduğunu ve editörün kararı inceleyebildiğini ayrı ayrı kontrol etmek için sentetik olarak hazırlandı. Gerçek diyalog ve karmaşık kurgulardaki performans ayrı pilot materyali gerektirir.

## Başarı ölçütleri

| Ölçüt | Geçiş koşulu |
| --- | --- |
| Çıktı doğruluğu | Her çiftin SRT dosyası iki doğru satırı ve yöntem için yukarıdaki zamanlamayı taşır. Çıkarılan satır çıktı dışında kalır. Sürüm 1 aktarım JSON’u doğru kaynak ve hedefi, kaymaları ve atlama nedenini taşır. Yanlış satırın sessizce aktarılması kritik hatadır. |
| Kararın anlaşılması | Editör çıktıyı kabul etmeden önce atlanan satırı bulur ve neden incelemeye kaldığını kendi sözleriyle açıklayabilir. Yardım aldıysa bunu ayrı kaydedin. |
| İnceleme ve teslim | Editör B’de altyazıya atlar, okuma hızı bulgusunu kaydeder ve bulgu JSON’unu indirir. Raporda **5.500 ms**, aktarılmış revizyonun adı ve doğru satır bulunur. Videoyu yeniden açınca aynı bulgu doğru zamana götürür. |
| İlk kullanım süresi | B’de **Checks** açılışından ilk bulgunun kaydına kadar hedef **60 saniye**. Yardımsız süre medyanını ve takılmaları kaydedin. Oturumun tamamı için yaklaşık **15 dakika** ayırın. |

Üç katılımcıyla her görevin yardımsız tamamlanma sayısını ayrı kaydedin. Pilot hedefi her görevde **3/3** yardımsız tamamlanma ve **sıfır kritik doğruluk hatası**. Analiz sürelerini gözlem olarak tutun. Uzun video performansı için ayrı süre ölçütleri belirleyin.

## Oturum kaydı

| Kod | Sıra | Tarayıcı ve işletim sistemi | A/B yardımsız mı? | İlk bulgu (sn) | Sapma veya takılma | Çıktı doğruluğu |
| --- | --- | --- | --- | --- | --- | --- |
| P01 | A → B | | | | | |
| P02 | B → A | | | | | |
| P03 | | | | | | |

Katılımcılardan [geri bildirim formunu](./FEEDBACK.md) isteyin. Aynı engel birden çok editörde görülürse hangi adımda ortaya çıktığını ve görev sonucunu kaydedin. Gerçek iPhone Safari ve VoiceOver doğrulaması cihaz erişimine kadar açık kalır.
