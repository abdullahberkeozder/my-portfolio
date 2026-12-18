# CutCue Studio · Editör pilotu

İki kaynak kurgunun altyazısını hedef kurgulara taşıyın, ardından aktarılmış bir satırı inceleyip bulgu olarak teslim edin. Yaklaşık 15 dakika ayırın. Klipler bu çalışma için oluşturulmuş sentetik örneklerdir.

## Hazırlık

1. ZIP’i çıkarın. Node.js 20.19 veya üzeri bulunan bilgisayarda, çıkarılan klasörden `node serve-dist.cjs` komutunu çalıştırın.
2. Terminal açıkken tarayıcıda `http://127.0.0.1:4175/` adresini açın. Oturumu temiz tutmak için yeni bir tarayıcı profili kullanın. Pilot yürütücüsü bir bağlantı verdiyse doğrudan o bağlantıyı açabilirsiniz.
3. Çıktılar için yerel bir klasör seçin. Geri bildirim için [kısa formu](./FEEDBACK.md) açın.

Depodan çalışıyorsanız proje dizininde `npm ci`, `npm run build` ve `npm run preview` komutlarını kullanın. Dört MP4 dosyası [tests/fixtures](../../tests/fixtures/) dizininde. Altyazılar [audio-source.srt](./audio-source.srt) ve [review-source.srt](./review-source.srt) olarak burada bulunur.

## A · Ortak sesle aktarım

1. **Open video** ile `01-ses/audio-target.mp4` hedef kurgusunu açın. **Compare → Transfer by audio** bölümüne gidin.
2. **Source video** için `audio-source.mp4`, **Source subtitles** için `audio-source.srt` seçin. **Match audio** ile analizi başlatın. Analizi başlattığınız anı ve sonucun göründüğü anı not edin.
3. Kesinti sonrası bölümün zaman kodunu seçip altyazıyı hedef videoda önizleyin. **Other cut cues to review** listesini açıp taşınamayan satırı inceleyin. Çıktı kapsamına karar verin.
4. **Download SRT** ve **Download summary JSON** ile iki çıktı alın. **Use as revision** ile sonucu kaydedin. **Saved on this device** göründüğünde A görevinin süresini not edin.

## B · Görüntüyle aktarım ve kalite incelemesi

1. **Open video** ile `02-goruntu/review-target.mp4` hedef kurgusunu açın. **Compare → Transfer by picture** bölümünde `review-source.mp4` ve `review-source.srt` dosyalarını seçin. **Match pictures** çalıştırın ve analiz süresini not edin.
2. Kesinti sonrasındaki altyazıyı önizleyin. İncelemeye bırakılan satıra bakın. SRT ve özet JSON’u indirin, ardından **Use as revision** ile kaydedin.
3. **Subtitles** listesinden kesinti sonrası satıra atlayın. Oynatıcıdaki altyazı ile zaman çizelgesindeki konumu karşılaştırın. **Checks** bölümünü açtığınızda kalite incelemesi için süreyi başlatın.
4. **Checks** içindeki okuma hızı bulgusunu **Report issue** ile kaydedin. **Export issues → Download JSON** ile bulgu raporunu indirin. **Saved on this device** göründüğünde sayfayı yenileyin ve aynı hedef videoyu yeniden açın. **Issues** listesinden kaydettiğiniz bulguya gidin.

Pilot yürütücüsüne A ve B için ikişer çıktı, B’nin bulgu JSON’u ve doldurduğunuz formu iletin. Takıldığınız yerde ekrandaki mesajı ve attığınız son adımı yazabilirsiniz.
