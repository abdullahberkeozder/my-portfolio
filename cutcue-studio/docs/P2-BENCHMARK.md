# CutCue Studio P2 aktarım ölçüm raporu

Bu rapor, [PRODUCT-PLAN.md](./PRODUCT-PLAN.md) içindeki **P2 · Uzun kurgu ve elle eşleme** adımı için `10 dk` (görüntü, 2 dk üzerinde 1000 ms kaba → 250 ms ince örnekleme) ve `10 dk / 96 MiB` (ses) sınırlarında aktarım algoritmalarının (`transferByAudio` ve `transferByImage`) kontrollü çekirdek ölçümlerini kaydeder. Üretim sürümünde video çözme, kare örnekleme ve indirilmiş SRT üzerinden doğruluk ölçümü [tarayıcı benchmark raporunda](./P2-BROWSER-BENCHMARK.md) yer alır.

Tablodaki RSS, ortak Node sürecinde senaryo sonunda alınan anlık değerdir. Tarayıcıdaki örneklenmiş tepe çalışma kümesi ayrı raporlanır.

Bu çekirdek sonuçları, kaynak ve hedefin aynı aralıklarla örneklendiği ilk sürümü kaydeder. Hedefi 250 ms aralıkla tarayan güncel sürüm için [görüntü kaba taramasının yeniden ölçümüne](./P2-BROWSER-BENCHMARK.md#görüntü-kaba-taramasının-yeniden-ölçümü) bakın.

Ölçüm komutu:

```bash
npm run benchmark
```

Kaynak betik: [benchmark-transfer.ts](../scripts/benchmark-transfer.ts)

## Ölçüm sonuçları

| Yöntem | Senaryo | Süre | Sonuç | Bölüm | Aktarılan | Atlanan nedenleri | Ortanca hata | En büyük hata | Analiz süresi | RSS |
| --- | --- | ---: | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| audio | 30s · 2 kesinti | 24s | eşleşti ✓ | 2 | 2/2 | `outside-matched-sections:1` | 0 ms | 0 ms | 106 ms | 93.5 MiB |
| audio | 2 dk · 4 kesinti + kazanç/gürültü | 102s | eşleşti ✓ | 4 | 4/4 | `outside-matched-sections:3` | 4 ms | 8 ms | 406 ms | 135.4 MiB |
| audio | 5 dk · 6 kesinti | 261s | eşleşti ✓ | 6 | 6/6 | `outside-matched-sections:5` | 4 ms | 8 ms | 1476 ms | 202.5 MiB |
| audio | 10 dk · 8 kesinti (mevcut sınır) | 530s | eşleşti ✓ | 8 | 8/8 | `outside-matched-sections:7` | 0 ms | 0 ms | 2704 ms | 295.8 MiB |
| audio | 30s · sessizlik + kesinti | 24s | eşleşti ✓ | 2 | 2/2 | `outside-matched-sections:1` | 0 ms | 0 ms | 67 ms | 302.9 MiB |
| audio | 30s · +%0.5 hız değişimi | 30s | reddedildi (`few-anchors`) ✗ | 0 | 0/2 | — | — | — | 83 ms | 309.0 MiB |
| audio | 20s · tekrar eden bölüm (ret) | 20s | reddedildi (`few-anchors`) ✓ | 0 | 0/0 | — | — | — | 39 ms | 314.6 MiB |
| image | 30s · 2 kesinti + parlaklık | 26s | eşleşti ✓ | 2 | 2/2 | `outside-matched-sections:1` | 0 ms | 0 ms | 7 ms | 187.3 MiB |
| image | 2 dk · 4 kesinti + gürültü | 106s | eşleşti ✓ | 4 | 4/4 | `outside-matched-sections:3` | 0 ms | 0 ms | 81 ms | 191.6 MiB |
| image | 5 dk · 6 kesinti (doğrudan 250 ms, 1200 kare) | 266s | eşleşti ✓ | 6 | 6/6 | `outside-matched-sections:5` | 0 ms | 0 ms | 513 ms | 323.5 MiB |
| image | 5 dk · 6 kesinti (kaba→ince + uyarlamalı kenar) | 266s | eşleşti ✓ | 6 | 6/6 | `outside-matched-sections:5` | 0 ms | 0 ms | 37 ms | 325.5 MiB |
| image | 10 dk · 8 kesinti (kaba→ince + uyarlamalı kenar) | 532s | eşleşti ✓ | 6 | 6/8 | `outside-matched-sections:9` | 0 ms | 0 ms | 130 ms | 120.6 MiB |
| image | 22s · sabit kare + kesinti | 19s | eşleşti ✓ | 2 | 2/2 | `outside-matched-sections:1` | 0 ms | 0 ms | 3 ms | 202.8 MiB |
| image | 12s · tekrar eden kare (ret) | 12s | reddedildi (`few-anchors`) ✓ | 0 | 0/0 | — | — | — | 1 ms | 202.9 MiB |

## Çıkarımlar ve sınır değerlendirmesi

1. **Ses aktarımı (10 dk sınırı):**
   - Çekirdek eşleştirme 10 dakikada ~2.7 sn sürüyor ve kazanç/gürültü değişimi altında dahi en fazla 8 ms zaman hatası veriyor.
   - Sessizlik aralıkları ve tekrar eden bölümler beklenen biçimde yönetiliyor (yanlış eşleşme yok).
   - **Darboğaz 1 (tarayıcı belleği):** `decodeAudioData` tüm sesi belleğe açtığı için 10 dk / 96 MiB sınırı tek parça çözmede anlamlı; 20–60 dk kurgulara çıkmak için parçalı/akışlı ses çözme gerekir.
   - **Darboğaz 2 (hız değişimi):** +%0.5 hız değişiminde (ör. PAL/NTSC veya saat sapması) sabit kayma varsayımı nedeniyle eşleşme reddediliyor. Hız değişimli kurgular için ya doğrusal ölçekli eşleştirme ya da kullanıcı destekli hizalama noktaları gerekir.
2. **Görüntü aktarımı (kaba→ince + uyarlamalı kenar genişletme ile 10 dk sınırı):**
   - 2 dakikaya kadar doğrudan `250 ms` örnekleme korunur.
   - 2–10 dakika arası videolarda kaynak ve hedef için tek bir yeniden kullanılabilir `<video>` örnekleyiciyle `1000 ms` kaba tarama, bölüm ortasında `250 ms` ince kayma iyileştirmesi ve ardından ilk uyumsuzluğa kadar uyarlamalı (`1000 ms` → `250 ms`) kenar genişletmesi uygulanır (`src/visual-transfer.ts`).
   - 5 dakikada çekirdek analiz süresi `513 ms` → `37 ms` (~14× hızlanma) olurken **6/6 tam satır kapsamı** ve 0 ms hata korundu; 10 dakikada eşleşen tüm bölümler (`6/6` bölüm, `6/8` satır) `130 ms`’de 0 ms hata ile aktarıldı.
3. **Elle eşleme noktaları kararı:**
   - Mevcut sınırlarda kesinti/sessizlik/sabit kare vakaları temiz ayrılıyor; ancak **hız değişimi** veya **yetersiz kanıtlı uzun boşluklar** için atlanan satırların elle yerleştirilmesi veya 2+ hizalama noktasıyla bölüm tanımlama, pilot ölçümleriyle önceliklendirilebilir.
