# Renk Blokları · Color Blocks

![Renk Blokları](assets/cover.webp)

[Türkçe](#türkçe) · [English](#english) · Oyuncu tanıtımı: [ABOUT.tr.md](ABOUT.tr.md) · [ABOUT.en.md](ABOUT.en.md)

## Türkçe

**Renk Blokları**, [game.cayadev.com](https://game.cayadev.com) için yapılmış, renk karıştırmaya dayanan bir zincir bulmacası. Tarayıcıda çalışır, kurulum ya da derleme istemez.

### Nasıl oynanır

- Yan yana iki bloğu birbirine **sürükle** ya da sırayla **dokun**. Ortak ana rengi olmayan iki blok karışır ve ikisi de yeni renge döner:
  - Kırmızı + Sarı = **Turuncu**, Sarı + Mavi = **Yeşil**, Kırmızı + Mavi = **Mor**
  - Ara renk + eksik ana renk = **Beyaz** (Turuncu + Mavi, Yeşil + Kırmızı, Mor + Sarı). Beyaz jokerdir, dokunduğu her renk grubuna katılır.
- Aynı renkten **4 ya da daha çok** bitişik blok patlar. Düşen bloklar yeni grup kurarsa **zincir** başlar, puan katlanır.
- Büyük gruplar özel blok bırakır: 5'li grup **çizgi** (sıra ya da sütun), 6'lı grup **bomba**, 7 ve üstü **prizma** (bir bloğa sürükleyince o rengin hepsi gider; iki prizma tahtayı temizler).
- Engeller: **buz** (yanında patlama olunca çözülür, kalın buz iki kez ister), **taş** (yanındaki patlamalarla kırılır, perçinli taş iki vuruş ister), **kristal** (en alt sıraya indirince toplanır).

### Kipler

| Kip | Açıklama |
| --- | --- |
| Kampanya | 5 bölüm, 40 seviye: Atölye, Buzul, Taş Ocağı, Kristal Mağarası, Prizma Kulesi. Kalan her hamle bonus puan olur, 3 yıldıza kadar. |
| Sonsuz | Büyük gruplar ve zincirler ek hamle verir, belli aralıklarla tahtaya taş düşer. |
| Günlük bulmaca | Her gün herkes aynı tahtada 20 hamle oynar (UTC tarihine göre). |
| Düello | Aynı cihazda iki kişi aynı tahtada sırayla, her biri 15 hamle. |
| Çevrimiçi yarış | 2-4 oyuncu aynı tahtayla aynı anda başlar; zincirler rakibe taş gönderir. 20 hamlenin sonunda en çok puan kazanır. |

Skor tabloları (sonsuz, günlük, yıldız, yarış galibiyeti), 18 başarım ve bulut kaydı CaYaGame SDK ile çalışır.

### Erişilebilirlik

- **Renk körlüğü için şekiller:** Kırmızı daire, Sarı üçgen, Mavi kare; ara renkler kendi iki ana renginin şeklini birlikte taşır, Beyaz üçünü.
- Sistemdeki *azaltılmış hareket* ayarına uyar; ayarlardan elle de seçilebilir.
- Klavye: ok tuşları imleç, Boşluk/Enter seçim, seçiliyken ok tuşu o yöndeki komşuyla karıştırır, H ipucu, Esc duraklatma.
- Türkçe ve İngilizce; desteklenmeyen dillerde İngilizce açılır.

### Yerelde çalıştırma

```bash
python3 -m http.server 8080
# http://localhost:8080 adresini aç
```

Oyun önce game.cayadev.com'daki SDK'yı (`/sdk/v1/cayagame.js`) dener, bulamazsa depodaki `vendor/cayagame.js` kopyasını yükler; SDK o zaman kendi deneme kipine geçer (misafir oyuncu, yerel kayıt, aynı tarayıcının sekmeleri arasında çalışan oda). İkisi de yüklenemezse `js/cg-lite.js` yedeği devreye girer. `?sdk=lite` ile doğrudan yedek, `?lang=en` ile İngilizce açılır. Çevrimiçi yarışı denemek için oyunu iki sekmede açıp aynı oda koduyla katıl.

### Testler

```bash
npm test
```

Bağımlılık yok, Node 18 ve üstü yeter. Testler oyun mantığını, 40 seviyenin bilgisayar oyuncusuyla bitirilebildiğini, çevirileri ve küçük bir sahte tarayıcıda bütün ekranları ve iki sekmeli çevrimiçi yarışı dener. `CAYAGAME_SYSTEM` ortam değişkeni GameCaYaDev-System deposunu gösterirse `cayagame.json` sitenin kendi denetleyicisiyle de doğrulanır.

### Dosyalar

| Yol | İçerik |
| --- | --- |
| `js/core.js` | Oyun mantığı (karıştırma, gruplar, zincirler, özel bloklar, engeller, kipler) |
| `js/levels.js`, `js/levels-cal.js` | Seviyeler ve ayarlanmış hamle/yıldız değerleri |
| `js/render.js` | Tuval çizimi, canlandırmalar, parçacıklar |
| `js/audio.js` | WebAudio ile üretilen ses efektleri ve müzik |
| `js/net.js` | Çevrimiçi yarış (oda sahibi yetkili) |
| `js/app.js` | Arayüz, ekranlar, SDK bağlantısı |
| `tools/calibrate.js` | Seviyeleri bilgisayara oynatıp hamle ve yıldız eşiklerini hesaplar |
| `tools/make_art.py` | Simge, kapak ve ekran görüntülerini üretir (Pillow) |

Görseller ve sesler oyunun kendi kodunda üretilir; dış varlık kullanılmaz.

### Lisans

MIT, bkz. [LICENSE](LICENSE). `vendor/cayagame.js`, game.cayadev.com'un CaYaGame SDK'sının kopyasıdır.

---

## English

**Color Blocks** is a chain puzzle built on mixing colors, made for [game.cayadev.com](https://game.cayadev.com). It runs in the browser with no install or build step.

### How to play

- **Drag** one block into its neighbour, or **tap** one and then the other. Two blocks that share no primary color mix, and both turn into the new color:
  - Red + Yellow = **Orange**, Yellow + Blue = **Green**, Red + Blue = **Purple**
  - Secondary + its missing primary = **White** (Orange + Blue, Green + Red, Purple + Yellow). White is a joker and joins every color group it touches.
- **Four or more** touching blocks of one color burst. If falling blocks form a new group, a **chain** starts and the points multiply.
- Big groups leave a special block: a group of 5 leaves a **line** (row or column), 6 a **bomb**, 7 or more a **prism** (drag it into a block and that whole color goes; two prisms clear the board).
- Obstacles: **ice** (thaws when a burst happens next to it; thick ice needs two), **stone** (breaks from bursts next to it; riveted stone needs two hits), **crystal** (collected when it reaches the bottom row).

### Modes

| Mode | Description |
| --- | --- |
| Campaign | 5 chapters, 40 levels: Atelier, Glacier, Quarry, Crystal Cavern, Prism Tower. Every move left becomes bonus points, up to 3 stars. |
| Endless | Big groups and chains give extra moves; stones drop onto the board now and then. |
| Daily puzzle | Every day everyone plays the same board for 20 moves (by UTC date). |
| Duel | Two people take turns on the same board on one device, 15 moves each. |
| Online race | 2 to 4 players start on the same board at once; chains send stones to rivals. After 20 moves the highest score wins. |

Leaderboards (endless, daily, stars, race wins), 18 achievements and cloud saves work through the CaYaGame SDK.

### Accessibility

- **Shapes for color blindness:** Red circle, Yellow triangle, Blue square; secondary colors carry the shapes of both their primaries, White all three.
- Follows the system *reduced motion* setting; it can also be set by hand.
- Keyboard: arrow keys move the cursor, Space/Enter picks, an arrow key while a block is picked mixes it with that neighbour, H for a hint, Esc to pause.
- Turkish and English; other languages open in English.

### Running locally

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

The game first tries the SDK on game.cayadev.com (`/sdk/v1/cayagame.js`), then the copy in `vendor/cayagame.js`, where the SDK switches to its standalone mode (guest player, local saves, a room that works between tabs of the same browser). If neither loads, the `js/cg-lite.js` fallback takes over. `?sdk=lite` forces the fallback, `?lang=en` opens in English. To try the online race, open the game in two tabs and join the same room code.

### Tests

```bash
npm test
```

No dependencies; Node 18 or newer is enough. The tests cover the game logic, check that a computer player can finish all 40 levels, check the translations, and run every screen plus a two-tab online race in a small fake browser. If the `CAYAGAME_SYSTEM` environment variable points at the GameCaYaDev-System repository, `cayagame.json` is also checked with the site's own validator.

### Files

| Path | Contents |
| --- | --- |
| `js/core.js` | Game logic (mixing, groups, chains, special blocks, obstacles, modes) |
| `js/levels.js`, `js/levels-cal.js` | Levels and their calibrated move/star values |
| `js/render.js` | Canvas drawing, animations, particles |
| `js/audio.js` | Sound effects and music generated with WebAudio |
| `js/net.js` | Online race (host-authoritative) |
| `js/app.js` | UI, screens, SDK wiring |
| `tools/calibrate.js` | Plays the levels with a computer player to set moves and star thresholds |
| `tools/make_art.py` | Renders the first version's icon, cover and screenshots (Pillow) |

All graphics and sounds are generated by the game's own code; the only outside asset is the Geist typeface (`assets/fonts`, SIL Open Font License).

### License

MIT, see [LICENSE](LICENSE). `vendor/cayagame.js` is a copy of game.cayadev.com's CaYaGame SDK.
