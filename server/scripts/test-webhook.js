/*
 * Kirim satu masukan contoh ke webhook Discord, untuk memastikan alamatnya benar sebelum deploy.
 *   cd server
 *   npm run test-webhook
 * Alamat dibaca dari FEEDBACK_WEBHOOK_URL (file server/.env atau env sistem). Alamatnya tidak pernah dicetak.
 */
'use strict';
var Feedback = require('../feedback');

var url = process.env.FEEDBACK_WEBHOOK_URL || '';
if (!url) {
  console.log('FEEDBACK_WEBHOOK_URL belum diatur. Buat server/.env berisi:');
  console.log('  FEEDBACK_WEBHOOK_URL=https://discord.com/api/webhooks/...');
  process.exit(1);
}
if (!/^https:\/\/(?:[a-z]+\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/i.test(url)) {
  console.log('Peringatan: bentuk alamat tidak seperti webhook Discord. Tetap dicoba.');
}

var v = Feedback.validate({
  rating: 5, dev: 'no', conn: 'smooth', bug: 'Ini pesan uji dari "npm run test-webhook". Boleh dihapus.',
  meta: { mode: 'solo', device: 'desktop', lang: 'id', version: 'webhook-test', ts: new Date().toISOString() }
});
if (!v.ok) { console.log('Masukan contoh ditolak validasi: ' + v.error); process.exit(1); }

Feedback.postWebhook(url, Feedback.toDiscord(v.fb, new Date().toISOString()), function (err) {
  if (!err) {
    console.log('Berhasil. Cek channel Discord: harus ada satu kartu "Masukan baru" berbintang 5.');
    process.exit(0);
  }
  var m = /webhook (\d+)/.exec(err.message);
  var hint = m && m[1] === '404' ? 'Webhook tidak ditemukan. Mungkin sudah dihapus atau alamatnya salah.' :
    m && (m[1] === '401' || m[1] === '403') ? 'Alamat ditolak Discord. Buat webhook baru dan salin lagi.' :
    m && m[1] === '429' ? 'Terlalu sering. Tunggu sebentar lalu coba lagi.' : 'Tidak bisa menghubungi Discord (cek internet).';
  console.log('Gagal: ' + err.message + '. ' + hint);
  process.exit(1);
});
