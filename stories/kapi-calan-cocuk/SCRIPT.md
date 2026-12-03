# Her Gece Kapısı Çalan Çocuk: metin, sesler, sahneler

Kurgu bir korku hikâyesi; doğrulanacak bir olgu yok. 1080×1920, 30 fps, 70,4 sn.

## Metin ve konuşmacılar (`voice/lines.json`)

| # | Konuşan | Satır |
|---|---|---|
| 0 | Anlatıcı | Küçük çocuk, annesiyle birlikte eski bir evde yaşıyordu. |
| 1 | Anlatıcı | Ancak annesinin ona her gece söylediği, çok önemli bir kural vardı. |
| 2 | Anne | Oğlum, gece saat üçte kapı çalarsa, sakın açma. |
| 3 | Çocuk | Neden anne? |
| 4 | Anne | Sadece söz ver. |
| 5 | Anlatıcı | O gece, saat tam üçte, çocuk yatağında uyandı. |
| 6 | Anlatıcı | Ev zifiri karanlıktı. |
| | *(kapı: TAK… TAK… TAK…)* | |
| 7 | Anlatıcı | Çocuk korkuyla yataktan kalktı. |
| 8 | Kapıdaki ses | Oğlum, kapıyı aç. Ben geldim. |
| 9 | Anlatıcı | Çocuk arkasına döndü. |
| 10 | Anlatıcı | Annesi, kendi yatağında uyuyordu. |
| 11 | Anlatıcı | Peki kapıdaki kimdi? |
| | *(kapı tekrar çalar)* | |
| 12 | Kapıdaki ses | Oğlum, ne olur kapıyı aç. Dışarıda çok üşüyorum. |
| 13 | Anlatıcı | Çocuk yavaşça annesinin yanına gitti ve onu uyandırdı. |
| 14 | Anne (fısıltı) | Ben sana, kapıyı açma demedim… |
| 15 | Çocuk | Ama anne? |
| 16 | Anne (fısıltı) | Ben sana, benim sesimi duyarsan, sakın cevap verme dedim. |
| | *(kapının altından bir gölge uzanır)* | |
| 17 | Kapıdaki ses (çocuğun sesi) | Anne… Kapıyı açabilir miyim? |
| | *(ekran kararır; üç kez kapı vurulur)* | |

Altyazı renkleri: anlatıcı beyaz, anne krem, çocuk açık mavi, kapının arkasındaki ses kırmızımsı.

## Seslendirme

`tools/seslendir.py` ile [EMA Lightning](https://huggingface.co/canberkkkkkk/ema-lightning) kullanılarak üretildi. EMA Lightning Türkçe bir TTS modeli, Apache-2.0 lisanslı (ticari kullanım ve YouTube geliri serbest), GPU'suz da çalışıyor. Her kelimenin zamanını kendisi veriyor, bu yüzden Whisper gerekmiyor.

Modelde tek bir kadın sesi var. Karakterler bu sesten ffmpeg ile türetiliyor:

| Konuşan | Ayar |
|---|---|
| Anlatıcı | `formant .8`, `pitch .55` (derin, olgun bir ses), yavaş (`speed .84`), oda yankısı |
| Anne | Sesin kendisi |
| Anne (fısıltı) | Daha yavaş ve alçak |
| Çocuk | `formant 1.2`, `pitch 1.32` |
| Kapının arkasındaki ses | Annenin ya da çocuğun sesi; boğuk (alçak geçiren filtre), yankılı, altında alçak tonlu ikinci bir kopya |

`formant`, sesin tınısını ve perdesini birlikte kaydırır (`asetrate`). `pitch` toplam perde oranıdır; kalanını `rubberband` tınıyı koruyarak kaydırır.

Kurulum:

```bash
pip install ema-lightning
```

Model huggingface.co'dan indirilir. Ağ kısıtlıysa `huggingface.co`, `us.aws.cdn.hf.co` ve `cas-server.xethub.hf.co` adreslerine izin verin; gerekirse `HF_HUB_DISABLE_XET=1` ayarlayın.

`seslendir.py` hâlâ çevrimdışı MBROLA'yı (`"v": "mb-tr1"`) ve XTTS-v2'yi (`"engine": "xtts"`) de destekliyor. Uyarı: XTTS-v2'nin lisansı (CPML) ticari kullanıma izin vermiyor.

## Setler ve ışık

- **Dışarısı (x ≈ 0):** Ay ışığı altında eski, tahta bir ev. Ay soğuk ana ışık ve gölge düşürüyor. Annenin mumunun yandığı tek pencere yere sıcak bir ışık havuzu bırakıyor. Ön planda çıplak bir ağaç, yerde sis.
- **Oda (x ≈ 196–202,5):** Çocuğun yatağı, komodin üstünde mum ve duvar saati, annenin yatağı, sağ duvarda sokak kapısı.
  - Yatma saati: mum ana ışık (sıcak, duvara gölge düşürüyor), pencereden giren ay ışığı soğuk dolgu.
  - Saat 3: mum sönmüş. Pencereden giren ay ışığı ana ışık. İlk vuruşla birlikte kapının altından soğuk bir ışık şeridi giriyor. Sonda o şeridin üstünden içeri uzun parmaklı bir gölge sürünüyor.

## Ses (`audio/mix_korku.py`)

Hepsi numpy ile sentezleniyor, hazır ses örneği yok:
- müzik kutusundan bir ninni (mum sönerken yavaşlıyor),
- saat 3'ten itibaren alçak bir drone (tritonlu, giderek büyüyen),
- saat tıkırtısı ve üç vuruşluk çan,
- kapı vuruşları, kalp atışı, döşeme gıcırtıları,
- gerilim vuruşları ve gölge için yükselen bir sürtünme sesi.

Kararmadan sonra müzik kesiliyor, yalnızca üç vuruş kalıyor.

## Üretim

```bash
HF_HUB_DISABLE_XET=1 python tools/seslendir.py stories/kapi-calan-cocuk/voice/lines.json stories/kapi-calan-cocuk/voice/voice.wav stories/kapi-calan-cocuk/voice/words.json
python tools/zarf.py stories/kapi-calan-cocuk/voice/voice.wav stories/kapi-calan-cocuk/voice/env.json
cd engine
node faces.mjs kapi-calan-cocuk --zoom
node render.mjs kapi-calan-cocuk --stills=7,13,29.6,35.5,51,68,76.4 --scale=0.5
node render.mjs kapi-calan-cocuk --cues
python ../stories/kapi-calan-cocuk/audio/mix_korku.py ../stories/kapi-calan-cocuk
node render.mjs kapi-calan-cocuk
```

GPU'suz bir makinede render yavaş (kare başına birkaç saniye). Parçalara bölüp (`--from` / `--to` / `--name`) paralel render alıp ffmpeg ile birleştirmek süreyi kısaltır.
