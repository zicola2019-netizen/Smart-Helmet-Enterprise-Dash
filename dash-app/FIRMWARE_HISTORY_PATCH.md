# History without an open tab: 10 lines for the sketch

Right now the dashboard archives a reading a minute while it is open, and anything that
pings `/api/archive` does the same while it runs. If you want history to fill up all day
with no browser open, the board can ask the server to archive itself once a minute.

Nothing about `helmet_data` changes. The board keeps publishing exactly what it publishes
now; this only adds one extra HTTP GET per minute.

## بالعربي

الفكرة بسيطة: البورد بيبعت قراءاته زي ما هو. بنزود بس مؤقت كل 60 ثانية بيبعت طلب واحد
للسيرفر، والسيرفر هو اللي بيقرأ آخر قراءة ويخزنها في الهيستوري. مفيش أي تغيير في شكل
البيانات اللي بتتبعت لفايربيز.

## The patch / التعديل

Add near the top of the sketch / ضيف في أول السكتش:

```cpp
// ==== history archive / أرشفة القراءات ====
const char* ARCHIVE_URL =
    "https://smart-helmet-enterprise-dash.vercel.app/api/archive";
unsigned long lastArchive = 0;
const unsigned long ARCHIVE_EVERY_MS = 60000UL;   // مرة كل دقيقة
```

Inside `loop()`, after the Firebase PUT / جوه اللوب بعد ما تبعت القراءة:

```cpp
  if (millis() - lastArchive >= ARCHIVE_EVERY_MS) {
    lastArchive = millis();
    HTTPClient http;
    http.begin(ARCHIVE_URL);          // نفس WiFi اللي شغال بيه Firebase
    http.setTimeout(5000);
    int code = http.GET();            // السيرفر بيقرأ آخر قراءة ويخزنها
    Serial.printf("[history] archive %d\n", code);
    http.end();
  }
```

That is the whole change. Two things worth knowing:

- The server refuses a row when `uptime_ms` has not moved since the last archived row, so a
  board that stopped sending cannot leave a flat line of fake history behind it.
- The row is tagged with whoever has a session open at that moment, and with `unassigned`
  when nobody does. So start the session before the person puts the helmet on.

If you would rather not touch the sketch, point any free scheduler at
`https://smart-helmet-enterprise-dash.vercel.app/api/archive` once a minute and it does the
same thing from outside the board.
