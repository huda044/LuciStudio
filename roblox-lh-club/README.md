# LH CLUB — Beach Party Concert Map (Roblox)

Map pesta pantai malam untuk game **party, hangout, dan santai outdoor**: panggung konser Grand Arch bergaya klasik dengan patung kolosal, dance floor LED, VIP lounge, tiki bar, chill garden, pagar emas, dekorasi lantern, pantai, dan laut berbintang.

Semua dibangun dari **part bawaan Roblox** lewat generator kode — tanpa asset pihak ketiga, tanpa mesh/model upload, tanpa audio eksternal.

## File utama

| File | Isi |
| --- | --- |
| `LHClub_BeachParty.rbxlx` | Place Roblox format XML (paling aman dibuka di semua versi Studio) |
| `LHClub_BeachParty.rbxl` | Place yang sama dengan ekstensi `.rbxl` (isi XML place; Studio mengenali format dari header file) |
| `peta-layout.svg` | Peta layout top-down 2D: zona, legenda, jalur, simbol pagar/barrier/api, dan spesifikasi cepat |
| `tools/build-map.cjs` | Generator lengkap map Roblox (Node.js, tanpa dependensi) |
| `tools/rbx-xml.cjs` | Penulis XML place Roblox (Instance, Part, CFrame, SurfaceGui, Ref) |
| `tools/build-layout-svg.cjs` | Generator peta layout SVG |

> Catatan `.rbxl`: file `.rbxl` di paket ini berisi format XML place yang sama dengan `.rbxlx` (bukan biner). Roblox Studio membukanya sebagai place. Kalau ingin format biner untuk menghemat ukuran, buka di Studio lalu **File → Save to File As… → Roblox Place (`*.rbxl`)**.

## Cara membuka di Roblox Studio

1. Buka **Roblox Studio** di PC/Mac.
2. Pilih **File → Open from File…** (atau **Open from File** di layar Home).
3. Pilih `LHClub_BeachParty.rbxlx` (atau `LHClub_BeachParty.rbxl`).
4. Tunggu beberapa detik sampai seluruh part selesai dimuat (file ±10 MB, 8.766 part).
5. Tekan **Play** (F5). Karakter akan spawn di lingkaran **SPAWN** pada promenade menghadap panggung.
6. Gunakan scroll/zoom kamera (jarak zoom sudah dinaikkan sampai 260 stud) untuk melihat keseluruhan venue.
7. Untuk publish: **Home → Publish to Roblox**, buat experience baru, lalu atur jumlah pemain sesuai kebutuhan.

## Isi map

Ukuran area berpagar ±512 × 358 stud; pulau pasir ±760 × 660 stud; total 8.766 part, 26 model, 76 PointLight, 7 SpotLight, 23 Fire, 14 sign SurfaceGui, dan 1 script server.

| Zona | Detail |
| --- | --- |
| **1. Grand Stage LH** | Dek 300 × 88 stud, tinggi 9 stud. Arch emas semi-lingkaran 28 segmen dengan trim neon, layar LED arch berisi pita nebula dan emblem **LH / CLUB** besar, 2 patung marmer kolosal di atas pedestal emas, 4 kolom marmer + 2 kolom arch, layar arch sayap dengan efek petir, cornice, mahkota & medali **LH CLUB**, keystone, dan dinding backdrop. |
| **2. DJ Booth** | Podium bundar bergaya, booth DJ tiga facet dengan lambang **X** menyala, turntable, mixer, laptop LED, dan siluet DJ mengangkat tangan dengan headphone menyala. |
| **3. Runway / Thrust** | Catwalk tengah 22 stud dengan garis emas & ungu, panggung bundar di ujungnya, tangga LED di ujung runway, plus dua tangga besar di kiri-kanan panggung. |
| **4. Dance Floor LED** | Grid 8 × 8 tile (64 tile) dengan bingkai emas, edge neon, dan medali lantai di tengah. Warna tile dianimasikan otomatis oleh script. |
| **5. Panggung, Truss & Audio** | Menara truss kisi setinggi 160 stud di kedua sayap, truss atap selebar 344 stud, truss sayap, 2 line array menggantung, 2 down-fill, 6 subwoofer di depan panggung, 2 delay tower, 9 moving-head di truss, 7 Spotlight, dan 9 rig laser dengan 20 sinar yang bergoyang. |
| **6. Api & Piroteknik** | 23 Fire: brazier besar di sudut panggung, mangkuk api di tepi dek, obor tangga & runway, fire bowl VIP, bonfire chill garden, dan obor pantai belakang. Ukuran api berkedip otomatis. |
| **7. VIP Lounge (kiri & kanan)** | Dua teras VIP 88 × 144 stud: 12 sofa, 6 meja sampanye dengan lantern, 6 cabana beratap kain dengan tirai dan lantern, 6 fire bowl, velvet rope dengan 2 pintu masuk, papan **VIP**, dan railing depan. |
| **8. Tiki Bar** | Dek kayu 92 × 86 stud, bar U-shape dengan top marmer & LED, atap jerami bertingkat, rak 21 botol menyala di depan cermin, 5 bar stool, tap bir, gelas menggantung, keranjang sampanye, tong & peti, festoon bulb, dan sign **LH BAR — COCKTAILS • SUNSETS**. |
| **9. Chill Garden** | Halaman rumput 90 × 86 stud dengan bonfire batu, 4 daybed besar menghadap api, lilin, lantern, jalur batu, papan **CHILL GARDEN — BONFIRE LOUNGE**, dan bunga. |
| **10. Entrance Gate & Check-in** | Gerbang marquee **LH CLUB / BEACH PARTY** dua sisi (luar & dalam), 2 kolom marmer, mahkota & medali LH, 2 kios **CHECK-IN**, barrier antrean, karpet, dan globe emas. |
| **11. Promenade & Taman** | Promenade 40 × 150 stud dengan inlay emas & ungu, 5 baris string lights (65 bohlam), 10 lantern, 8 planter, 9 bed bunga besar, stepping stone, dan deretan palm. |
| **12. Perimeter Fence** | Pagar besi-emas keliling venue dengan 46+ pilar batu bergaya, lantern di puncak pilar, bar vertikal, rail emas, dan collider invisible agar pemain tidak menembus pagar. Barrier penonton logam-emas mengelilingi dance floor, runway, dan panggung dengan celah masuk yang jelas. |
| **13. Pantai, Laut & Bulan** | Pulau pasir dengan bukit tipis, laut 4 sisi, garis busa pantai, batu karang, 30 palm, pulau jauh, bulan besar dengan halo & mare, serta kilau cahaya bulan di laut. |
| **14. Backstage** | Dua tenda produksi hitam dengan work light, road case, cable drum, par can, dan flight case di belakang sayap panggung. |
| **15. FOH** | Booth kontrol suara di belakang plaza dengan mixer, fader, layar menyala, monitor, dan kanopi LED. |

## Script `AtmosphereController`

Script server ada di `ServerScriptService.AtmosphereController` dan hanya menyentuh objek dekorasi (semua part anchored):

- **Dance floor** — 64 tile `DanceTile_*` berubah warna mengikuti gelombang hue & chase.
- **Neon pulse** — semua part bernama `FX_Pulse_*` (garis lantai, arch, emblem, lantern, lampu panggung, dll.) berdenyut halus.
- **Laser rigs** — 9 model `LaserRig_*` berputar perlahan di titik sumber sinar.
- **Api** — 23 `Fire` berkedip ukuran & panasnya.
- **Color lights** — 9 PointLight `FX_ColorLight_*` berganti warna (emblem utama, rig laser, moving head).

Script berjalan otomatis saat **Play** dan berhenti aman jika dimatikan. Tidak ada data pemain, leaderboard, atau sistem game lain yang diubah.

## Mengubah & membangun ulang

Butuh Node.js 20+ (tanpa `npm install`):

```bash
node tools/build-map.cjs                 # menulis LHClub_BeachParty.rbxlx + .rbxl ke folder generated/
node tools/build-layout-svg.cjs          # menulis ulang peta-layout.svg
```

- Semua koordinat, warna, ukuran panggung, jumlah patung, pagar, laser, dan teks sign ada di `tools/build-map.cjs`.
- Teks sign diubah lewat label `LH CLUB`, `LH BAR`, `VIP`, `CHECK-IN`, `CHILL GARDEN`, dan `FOH` di file yang sama.
- Mengganti nama file place: ubah konstanta `PLACE_NAME` di `tools/build-map.cjs`.
- Script FX berada di konstanta `FX_SCRIPT` di `tools/build-map.cjs`.

## Catatan pengujian

- File dihasilkan dan divalidasi sebagai XML place yang well-formed (semua tag, properti, Ref, dan CDATA script diperiksa; tidak ada nilai `NaN`/`Infinity`).
- Map belum dapat dibuka langsung di dalam Roblox Studio dari aplikasi ini. Jika Studio menampilkan peringatan properti versi baru, properti tersebut dapat diabaikan atau disimpan ulang lewat **File → Save to File As**.
- Tidak ada audio/musik yang disertakan. Untuk menambah musik, masukkan `Sound`/`SoundId` milikmu sendiri di Studio dan hubungkan ke speaker atau `SoundService`.

Dibuat untuk LH Club • v1.0
