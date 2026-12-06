# Aturan Mathfia

Bahasa Indonesia. English version: [RULES.md](RULES.md)

> **Make 24. Trust no one.**

## Inti permainan

- Ada 4 pemain di meja: kamu dan 3 bot.
- Tiap ronde, 4 kartu dibuka di tengah meja.
- Susun rumus yang hasilnya **24**.
- Kamu boleh berbohong bahwa kamu sudah menemukan jawaban.
- Setelah 13 ronde, pemain dengan **kartu penalti paling sedikit menang**.

---

## Kartu

Game memakai 1 dek berisi 52 kartu, tanpa Joker. Dek dikocok sekali di awal game.
Tiap ronde mengambil 4 kartu, jadi 13 ronde menghabiskan seluruh dek. Tidak ada kartu yang keluar dua kali.

| Kartu | Nilai |
|---|---|
| As (A) | 1 **atau** 11, kamu yang pilih |
| 2 – 10 | Sesuai angkanya |
| J, Q, K | 10 |

Kalau ada lebih dari satu As, nilai tiap As boleh dipilih sendiri-sendiri.

---

## Menyusun rumus

- Keempat kartu wajib dipakai, masing-masing **tepat satu kali**.
- Operator yang boleh: `+` `−` `×` `÷` dan kurung `( )`.
- Hasil di tengah hitungan boleh berupa pecahan. Contoh: `8 ÷ (3 − 8 ÷ 3) = 24`.
- Minus di depan angka tidak boleh. Contoh: `−2 + ...` ditolak.
- Kartu tidak boleh digabung jadi satu angka. Contoh: kartu 2 dan 4 tidak boleh jadi 24.

Ada kartu yang memang **mustahil** jadi 24, misalnya 2-2-2-2. Ini terjadi sekitar 1 dari 5 ronde.

---

## Alur satu ronde

### 1. Fase mengamati

Empat kartu dibuka. Lamanya fase ini sesuai pilihan di menu:

| Pilihan | Waktu |
|---|---|
| Santai | 120 detik |
| Normal (bawaan) | 90 detik |
| Cepat | 45 detik |

Tiap pemain punya saklar:

| Saklar | Arti |
|---|---|
| **Bisa jawab** (ON, lampu menyala) | "Aku sudah nemu" |
| **Belum** (OFF) | "Aku belum nemu" |

- Saklar boleh dinyalakan dan dimatikan sesuka hati selama fase ini.
- Menyalakan saklar tidak harus jujur. Itulah bluffing.
- Saklar terkunci setelah fase mengamati selesai.

### 2. Ronde selesai: ada tudingan

| Keadaan | Siapa yang menuding |
|---|---|
| 3 pemain ON, 1 pemain OFF | Pemain yang masih OFF |
| Keempat pemain ON | Pemain yang paling akhir menyala |

Penuding memilih satu pemain yang ON untuk dituding.

- Kalau kamu yang menuding, kamu punya **15 detik** untuk memilih. Kalau tidak memilih, sistem memilih secara acak.
- Kalau bot yang menuding, bot memilih sendiri.

### 3. Ronde selesai: waktu habis

| Keadaan saat waktu habis | Hasil |
|---|---|
| Tidak ada yang ON | 4 kartu dibuang. Tidak ada penalti. |
| 1 pemain ON, 3 pemain OFF | Tiap pemain OFF dapat 1 kartu. 1 kartu dibuang. |
| 2 pemain ON, 2 pemain OFF | Tiap pemain OFF dapat 2 kartu. |

Pemain yang ON aman.

### 4. Fase membuktikan

Pemain yang dituding punya **30 detik** untuk membuktikan rumusnya.

- **Kamu dituding:** ketuk kartu dan operator untuk menyusun rumus, lalu tekan **Kirim rumus**.
  Rumus yang belum lengkap ditolak, dan kamu boleh mencoba lagi selama waktu masih ada.
- **Bot dituding:** bot menunjukkan rumusnya kalau memang sudah nemu. Kalau tadi cuma bluff, bot gagal.

| Hasil | Siapa ambil 4 kartu penalti |
|---|---|
| Rumus benar (= 24) | **Penuding** |
| Rumus salah (≠ 24) | **Yang dituding** |
| Waktu 30 detik habis | **Yang dituding** |

### 5. Hasil ronde

Hasil ronde tampil selama 8 detik, lalu ronde berikutnya mulai sendiri.
Kalau tidak ada yang berhasil membuktikan, game menunjukkan satu contoh solusi. Kalau kartunya mustahil, game juga memberi tahu.

---

## Tombol Mustahil

Di samping saklar ada tombol **Mustahil**. Tekan kalau kamu yakin keempat kartu tidak bisa jadi 24.

- Mustahil juga menyalakan lampumu. Pemain lain melihat lampu menyala dan tidak tahu bedanya dengan Bisa jawab.
- Mustahil dihitung menyala untuk mengunci ronde dan menentukan penuding.
- Selama fase mengamati, kamu boleh pindah antara Bisa jawab, Mustahil, dan mati kapan saja.
- Setelah ronde selesai, semua orang melihat siapa yang bilang Mustahil.

### Waktu habis

| Kartu | Pilihanmu | Hasil |
|---|---|---|
| Mustahil | Mustahil | Aman |
| Mustahil | Bisa jawab | Aman, tapi hasil ronde menyebutmu pura-pura tahu |
| Mustahil | Mati, dan ada yang bilang Mustahil | Tiap pemain yang masih mati dapat 1 kartu |
| Mustahil | Mati, dan tidak ada yang bilang Mustahil | Pembagian biasa, seperti di atas |
| Ada jawaban | Mustahil (salah) | Dihitung seperti mati dalam pembagian |

### Dituding

Di fase membuktikan, yang dituding boleh menekan **Mustahil** sebagai ganti rumus. Kalau tadi memilih Mustahil lalu waktu habis, tetap dihitung Mustahil.

| Yang dituding bilang | Kartu | Siapa ambil 4 kartu |
|---|---|---|
| Mustahil | Mustahil | **Penuding** |
| Mustahil | Ada jawaban | **Yang dituding** |
| Rumus, atau diam | Mustahil | Tidak ada. 4 kartu dibuang, dan yang dituding disebut pura-pura tahu. |

Lampu yang menyala tanpa jawaban dan tidak ketahuan adalah inti game, jadi tidak dihukum di kartu mustahil.

---

## Akhir permainan

Setelah ronde 13, papan skor menampilkan kartu penalti tiap pemain.

| Posisi | Status |
|---|---|
| Penalti paling sedikit | **Pemenang** |
| Penalti paling banyak | **Kalah** |
| Semua penalti sama | **Seri** |

Kalau beberapa pemain sama-sama paling sedikit, semuanya menang. Kalau sama-sama paling banyak, semuanya kalah.

Di papan skor, sifat tiap bot juga dibuka.

---

## Kontrol keyboard

| Tombol | Fungsi |
|---|---|
| `Spasi` | Nyalakan / matikan saklar (fase mengamati) |
| `+` `-` `*` `x` `/` `(` `)` | Tambah operator (fase membuktikan) |
| `Backspace` | Hapus langkah terakhir |
| `Enter` | Kirim rumus |

Kartu tetap harus diketuk atau diklik.

---

## Menyusun rumus: Gabung atau Ketik

Ada dua cara memasukkan rumus. Aturannya sama.

- **Gabung** (bawaan): ketuk angka, tanda, lalu angka lain. Keduanya jadi satu angka baru. Ulangi sampai tinggal satu angka. Kurung tidak pernah diketik, jadi urutan hitung tidak bisa salah. Kartu As punya dua tombol, 1 dan 11.
- **Ketik**: ketuk kartu, tanda, dan kurung berurutan, seperti kalkulator biasa. Kali dan bagi dihitung lebih dulu daripada tambah dan kurang.

Pindah lewat tombol kecil di kolom rumus. Pilihannya disimpan. Di Classic dengan Gabung, tombol Kirim baru menyala kalau hasilnya 24.

---

## Mode Blitz

Blitz adalah adu cepat. Tidak ada saklar, tudingan, atau tombol Mustahil.

- Semua orang mendapat empat kartu yang sama. Kartunya selalu bisa jadi 24.
- Satu ronde 30, 45, atau 60 detik (bawaan 45). Tiap jawaban benar memotong sebagian sisa waktu: satu bagian dari (jumlah pemain + 1). 2 pemain: sepertiga, 4 pemain: seperlima, 8 pemain: sepersembilan. Potongan ini tidak membuat waktu kurang dari 10 detik, dan di bawah 10 detik tidak dipotong lagi.
- Pemain lain hanya melihat kamu sudah benar, tidak pernah rumusmu.
- Skor: 100 di awal ronde, turun sampai 10 di akhir. Yang pertama benar dapat tambahan 20%.
- Dengan Gabung, hasil 24 langsung terkirim. Dengan Ketik, rumus yang salah membuatmu menunggu 1,5 detik.
- 10, 15, atau 20 ronde. Skor tertinggi menang. Skor sama berarti peringkat sama. Tiga teratas naik podium.
- Solo: melawan 3 bot. Mudah, Normal, dan Sulit mengatur seberapa sering dan seberapa cepat bot menemukan jawaban. Pilih 30, 45, atau 60 detik, atau waktu sendiri dari 20 sampai 180 detik.
- Online: host memilih Blitz di pengaturan room. 2 sampai 8 pemain, paling banyak 7 bot (selalu Normal), 10, 15, atau 20 ronde atau panjang sendiri dari 5 sampai 30, dan waktu siap pakai atau waktu sendiri dari 20 sampai 180 detik. Pemain yang keluar tidak diganti, skornya tetap di papan. Kalau tinggal kurang dari 2 pemain, game selesai.
- Tutorial Blitz 5 langkah ada di Cara main.

---

## Jeda (hanya solo)

Di mode solo, game berhenti selama lembar Pengaturan atau lembar lain terbuka, dan selama tab browser tidak dilihat. Semua jam dan bot ikut berhenti. Kartu dan kalkulator ditutup saat dijeda, jadi menjeda tidak memberi waktu berpikir tambahan. Game online tidak bisa dijeda, karena pemain lain terus main.

---

## Tips

- Lampu bot yang cepat menyala belum tentu jujur.
- Kalau kartunya terlihat sulit, menyala lebih awal bisa membuatmu aman dari tugas menuding.
- Tapi kalau kamu dituding dan tidak bisa membuktikan, kamu yang kena 4 kartu.

---

## Aturan versi online

Aturan di bawah berlaku untuk game online dan sudah berjalan di server. Mode solo di atas tetap sama.

### Cara bermain online
- **Buat room**: kamu jadi tuan rumah (host). Room baru selalu pribadi, kodenya 5 karakter.
- **Cari room**: pilih dari daftar room terbuka. Daftar bisa disaring menurut kecepatan.
- **Pakai kode**: ketik kode dari teman, atau buka link `/r/KODE`.
- Game dimulai hanya kalau host menekan **Mulai**, bukan saat kursi penuh.
- Tiap pemain memilih tokoh. Dua manusia di satu room tidak bisa memakai tokoh yang sama.

### Pengaturan room (hanya host, hanya di lobby)
| Pengaturan | Pilihan |
|---|---|
| Waktu mengamati | 120, 90, 45 detik, atau detik sendiri antara 20 dan 180 |
| Jumlah pemain | 2 (satu lawan satu), 3, atau 4 |
| Bot | 0 sampai 3. Bot paling banyak jumlah kursi dikurangi 1. |
| Panjang game | 1, 2, atau 3 dek (13, 26, 39 ronde) |
| Kalau ada yang keluar | Diganti bot, atau lanjut tanpa dia |
| Room | Pribadi atau Publik (tampil di Cari room) |

Bot di game online selalu bertingkat Normal. Tingkat Mudah, Normal, dan Sulit hanya ada di mode solo.

### Meja
- 2 sampai 4 kursi. Tiap kursi berisi manusia atau bot.
- Bot tidak wajib. Main berdua tanpa bot boleh.

### Lama game
| Dek | Ronde |
|---|---|
| 1 | 13 |
| 2 | 26 |
| 3 | 39 |

Dek dikocok ulang tiap 13 ronde. Penalti terus menumpuk.

### Kapan ronde terkunci
Ronde terkunci begitu **paling banyak 1 pemain aktif yang masih OFF**.

| Pemain | Terkunci saat |
|---|---|
| 2 | 1 ON, 1 OFF |
| 3 | 2 ON, 1 OFF |
| 4 | 3 ON, 1 OFF |

Yang OFF menuding. Kalau semua ON, yang paling akhir menyala menuding.

### Waktu habis
Sama seperti di atas: tiap pemain OFF dapat `floor(4 / jumlah OFF)` kartu, sisanya dibuang.
Dengan 3 pemain: 1 ON, 2 OFF → tiap OFF dapat 2.

### Pemain keluar
- Pemain yang keluar di tengah ronde tetap di kursinya sampai ronde selesai.
  Kalau dia dituding lalu tidak menjawab, waktu habis dan dia ambil 4 kartu.
- Di batas ronde, host sudah memilih salah satu:

| Pilihan host | Yang terjadi |
|---|---|
| Ganti bot | Bot duduk di kursinya. Penaltinya tetap. |
| Lanjut tanpa dia | Kursi ditandai keluar. Penaltinya tetap, dan dia dihitung kalah. |

- Kalau tinggal 1 pemain aktif, game selesai.
- Di online, ronde lanjut sendiri setelah 8 detik. Tidak ada tombol "Lanjut".

### Sambung ulang dan emote (3c)

- Pemain putus ditahan kursinya 90 detik. Keluar lewat tombol berarti langsung pergi.
- Kalau tab sudah ditutup, tab baru menampilkan "Lanjut ke room KODE" di Main online selama kursi masih ditahan.
- Pengganti baru masuk di batas ronde: bot atau mode lanjut (pemain keluar dihitung kalah).
- Game berakhir bila pemain aktif kurang dari 2.

### Kontrol tuan rumah

- **Keluarkan pemain.** Tuan rumah mengetuk tanda x kecil di foto lobi, atau membuka Pengaturan saat main. Ketukan kedua untuk yakin. Saat main, yang dikeluarkan pergi seperti pemain yang keluar (diganti bot di batas ronde, atau keluar dari hitungan). Yang dikeluarkan tidak bisa masuk lagi ke room itu: room memblokir browser yang sama, atau IP yang sama dengan nama yang sama. Ini pagar, bukan larangan sungguhan, karena belum ada akun. Blokir hilang saat room tutup.
- **Gabung saat main** (bawaannya mati). Pemain baru mengambil kursi bot beserta kartu penaltinya (Classic) atau skornya (Blitz), jadi masuk belakangan tidak untung. Dia menonton sampai ronde berikutnya, lalu main. Tanpa kursi bot, tidak ada yang bisa masuk.
- **Daftar room.** Room yang sedang main tetap tampil di Cari room dengan "Ronde 5/13". Tombol Gabung hanya menyala kalau gabung saat main diizinkan dan ada kursi bot.
- Host mengatur waktu, jumlah pemain, bot, dek, dan mode keluar lewat tombol Pengaturan di lobi.
- Emote: 4 pilihan, jeda 3 detik per pemain.
