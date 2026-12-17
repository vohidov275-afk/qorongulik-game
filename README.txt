QORONG'ULIK — MULTIPLAYER SERVER

Muhim: do'st bilan internet orqali o'ynash uchun HTML faylning o'zi yetmaydi.
Ikkala o'yinchi ham bitta internetga ochiq Node.js serverdagi SAYT MANZILINI
(HTTPS domenini) ochishi kerak. HTML faylni telefonda yuklab ochish yoki
file:// orqali ishga tushirish multiplayer bermaydi.

LOCAL TEST (kompyuterda):
1. Node.js 18+ o'rnating.
2. Shu papkada terminal oching.
3. npm start buyrug'ini bajaring.
4. Kompyuterda http://localhost:3000 ni oching.
5. Bir Wi-Fi dagi telefonlarda http://KOMPYUTER_IP:3000 ni oching.
   Ikkala o'yinchi ham aynan shu manzilni ishlatsin.

PUBLIC INTERNET DEPLOY:
1. Butun qorongulik-server papkasini Node.js hostingga joylang (masalan Render).
2. Build command: npm install (qo'shimcha paket talab qilinmaydi).
3. Start command: npm start
4. Node.js web service uchun HTTPS domen yoqing.
5. Hisoblar saqlanishi uchun hostingda doimiy disk yarating va DATA_DIR
   muhit o'zgaruvchisini disk papkasiga, masalan /var/data qilib belgilang.
6. Berilgan HTTPS manzilni siz ham, do'stingiz ham oching.
7. Har ikkala akkauntga kiring, do'st bo'lib qo'shiling. Bir kishi
   Do'stlar bilan > Xona yaratish qiladi va 4 harfli kodni yuboradi.
   Ikkinchi kishi Do'stlar bilan > Xonaga kirish orqali kodni yozadi.

TEKSHIRISH:
- https://SIZNING-DOMENINGIZ/api/health manzili {"ok":true,...} qaytarishi kerak.
- Xona server xotirasida saqlanadi; server qayta ishga tushsa xona yopiladi.
- Akkauntlar DATA_DIR/db.json faylida saqlanadi. Persistent diskni o'chirmang.
- Mikrofon uchun HTTPS va brauzer ruxsati kerak. Ovozli aloqa ayrim NAT/firewall
  tarmoqlarida TURN server talab qilishi mumkin; matnli o'yin sinxronizatsiyasi
  esa server polling orqali ishlaydi.

MUHIM: Server hali hostingga joylanmagan bo'lsa, tashqi internetdagi do'stingiz
ulanolmaydi. Bu paket serverni ishga tushirish va deploy qilish uchun tayyor.
