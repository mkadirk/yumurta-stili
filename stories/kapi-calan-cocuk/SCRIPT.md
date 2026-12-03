# Her Gece Kapısı Çalan Çocuk: metin, sesler, sahneler

Kurgu bir korku hikâyesi; doğrulanacak bir olgu yok. 1080×1920, 30 fps, 70 sn.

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

`tools/seslendir.py` ile ElevenLabs (`eleven_multilingual_v2`) kullanılarak üretildi. Kelime saatleri API'nin harf zaman damgalarından geliyor.

| Konuşan | Ses (ElevenLabs kütüphanesi) | Not |
|---|---|---|
| Anlatıcı | Ozan Karaca (`5nr6ATQepuidiLb6OT3B`) | Sakin, sıcak yetişkin erkek |
| Anne | Gözde Arıkan (`aEJD8mYP0nuof1XHShVY`) | |
| Anne (fısıltı) | Gözde Arıkan | Daha yavaş, daha alçak |
| Çocuk | Teddy Twinkle (`XjGYkUkzth8BPs29fmcV`) | |
| Kapının arkasındaki ses | Annenin ya da çocuğun sesi | Boğuk, yankılı, altında alçak tonlu ikinci bir kopya |

**Lisans:** Ticari kullanım (YouTube geliri) için ElevenLabs'te ücretli bir plan gerekir. Ücretsiz plan hem ticari kullanıma izin vermez hem de kütüphane seslerini API'den kullandırmaz.

Anahtar `xi-api-key` başlığıyla gönderilir: `ELEVENLABS_API_KEY` ortam değişkenini ayarlayın. Anahtarın Text to Speech ve Voices → Read izinleri açık olmalı.

`seslendir.py` başka arka uçları da destekliyor:
- **EMA Lightning** (`"engine": "ema"`): Apache-2.0, ücretsiz, tek bir kadın sesi.
- **MBROLA:** Çevrimdışı, robotik.
- **XTTS-v2** (`"engine": "xtts"`): Lisansı (CPML) ticari kullanıma izin vermiyor.

Önceki sürümlerin videoları `out/mbrola/` ve `out/ema/` altında.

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
python tools/seslendir.py stories/kapi-calan-cocuk/voice/lines.json stories/kapi-calan-cocuk/voice/voice.wav stories/kapi-calan-cocuk/voice/words.json
python tools/zarf.py stories/kapi-calan-cocuk/voice/voice.wav stories/kapi-calan-cocuk/voice/env.json
cd engine
node faces.mjs kapi-calan-cocuk --zoom
node render.mjs kapi-calan-cocuk --stills=7,13,29.6,35.5,51,68,76.4 --scale=0.5
node render.mjs kapi-calan-cocuk --cues
python ../stories/kapi-calan-cocuk/audio/mix_korku.py ../stories/kapi-calan-cocuk
node render.mjs kapi-calan-cocuk
```

GPU'suz bir makinede render yavaş (kare başına birkaç saniye). Parçalara bölüp (`--from` / `--to` / `--name`) paralel render alıp ffmpeg ile birleştirmek süreyi kısaltır.
