# Rio Daily Sales Summary

Installable PWA for Rio's Android tablet. Fill in the daily sales figures, let the app calculate the totals, and print an 80 mm thermal slip.

## Use on the tablet

1. Open the live HTTPS URL in **Chrome** (not a stock WebView or another browser).
2. Tap the Chrome menu (three dots) and choose **Add to Home screen** / **Install app**.
3. Open the new **Sales Summary** icon. It runs full screen (standalone).
4. Enter the day's figures. **Grab Net Total** and **Grand Total** fill in automatically, but you can override either one.
5. Tap **Print (RawBT)** to send a plain-text ESC/POS receipt to the thermal printer through the RawBT app (Network mode, IP `192.168.1.149`, port `9100`). If Android asks “Open with RawBT?”, tap **Open** (or **Always**).
6. **Print (browser)** is a fallback only. It opens the system print dialog; if you use it, pick a print service and 80 mm paper. Backgrounds are forced white so the slip should not print as a dark block.
7. **Clear** wipes the figures for the date currently shown (it asks first).

Entries are saved on the tablet (localStorage) by date, so you can switch days and come back to them. They are not synced to other devices.

After an app update, close Sales Summary completely and open it again so the new service worker can load. The first reopen may refresh itself once.

## Totals

- Grab Net Total = Grab Total Sales − Commission − Marketing
- Grand Total = Grab Net Total + QR + Cash Sales − (Expense 1 + Expense 2 + Expense 3 + Expense 4 + Expense 5)

## Print layout

**Print (RawBT)** builds a 48-character Font A receipt (576 dots / 80 mm): centered double-size title, left-aligned labels with right-aligned values, a dashed line, then a bold Grand Total. Blank values print as `______________`. The app sends ESC/POS bytes (init, emphasis, alignment, feed, partial cut) as `rawbt:base64,…` / a Chrome `intent:` URI for package `ru.a402d.rawbtprinter`.

**Print (browser)** still matches the 80 mm sheet: underlined blank values, no input boxes, a double underline on Grand Total, and only the summary (no buttons) on the printed page. Print CSS forces a white background.

```css
@page { size: 80mm auto; margin: 0; }
```

Printable width is about 72 mm.

## Hosting

This app must be served over HTTPS for Chrome to install it and for the service worker (offline use) to register.

Preferred host: GitHub Pages at `https://KK19851985.github.io/rio-sales-summary/`

To publish from the packaged zip (`rio-sales-summary-pwa.zip`):

1. Create a new public repository `KK19851985/rio-sales-summary`.
2. Upload the files from the zip to the repository root (`index.html`, `manifest.json`, `sw.js`, icons).
3. In the repo: Settings → Pages → Deploy from a branch → `main` / `/ (root)` → Save.
4. Wait a minute, then open `https://KK19851985.github.io/rio-sales-summary/`.

## Files

- `app/index.html` — form, print CSS, calculations, localStorage, RawBT print button
- `app/receipt-escpos.js` — 80 mm ESC/POS receipt builder (also used for Node checks)
- `app/manifest.json` — standalone PWA, short name "Sales Summary"
- `app/sw.js` — offline app-shell cache (`rio-sales-summary-v6`)
- `app/icon-192.png`, `app/icon-512.png`, `app/apple-touch-icon.png`
- `app/form.png` — on-screen form preview
- `app/print_preview.png` — 80 mm print preview
