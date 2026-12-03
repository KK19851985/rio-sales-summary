/**
 * Build an 80mm sales-summary receipt for RawBT.
 * Text ESC/POS (ASCII) is kept for checks and as a fallback.
 * The live RawBT path renders a 576-dot 1-bit raster so Korean labels
 * print on printers with no Korean code page.
 */
(function (root) {
  var WIDTH = 40; // Font A 12 dots + 2 dots letter spacing = 14 dots, 576/14 = 41
  var BLANK = "______________________";
  var ESC = 0x1b;
  var GS = 0x1d;

  var RASTER_WIDTH = 576; // 80mm @ 203dpi, 72 bytes per row
  var RASTER_WIDTH_BYTES = RASTER_WIDTH / 8;
  var RASTER_CHUNK_MIN = 24;
  var RASTER_CHUNK_MAX = 255;
  var RASTER_CHUNK_HEIGHT = 128;
  var FONT_STACK = '"Noto Sans KR","Noto Sans CJK KR","Malgun Gothic","Apple SD Gothic Neo","Noto Sans",Arial,sans-serif';

  var SLIP_ROWS = [
    { key: "grabTotal", ko: "그랩 총매출", en: "GRAB TOTAL SALES", subtracted: false, emphasis: false },
    { key: "commission", ko: "수수료", en: "COMMISSION", subtracted: true, emphasis: false },
    { key: "marketing", ko: "마케팅", en: "MARKETING", subtracted: true, emphasis: false },
    { key: "grabNet", ko: "그랩 순매출", en: "GRAB NET TOTAL", subtracted: false, emphasis: true },
    { key: "qr", ko: "QR", en: "QR", subtracted: false, emphasis: true },
    { key: "cash", ko: "현금 매출", en: "CASH SALES", subtracted: false, emphasis: true },
    { key: "expense1", ko: "지출 1", en: "EXPENSE 1", subtracted: true, emphasis: false },
    { key: "expense2", ko: "지출 2", en: "EXPENSE 2", subtracted: true, emphasis: false },
    { key: "expense3", ko: "지출 3", en: "EXPENSE 3", subtracted: true, emphasis: false },
    { key: "expense4", ko: "지출 4", en: "EXPENSE 4", subtracted: true, emphasis: false },
    { key: "expense5", ko: "지출 5", en: "EXPENSE 5", subtracted: true, emphasis: false }
  ];

  function pushBytes(out, bytes) {
    for (var i = 0; i < bytes.length; i++) out.push(bytes[i] & 0xff);
  }

  function pushText(out, str) {
    var s = String(str);
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      out.push(code < 128 ? code : 0x3f); // ASCII only; replace others with ?
    }
  }

  function pushLine(out, str) {
    pushText(out, str);
    out.push(0x0a);
  }

  function formatRow(label, value) {
    var val = value == null ? "" : String(value).trim();
    if (!val) val = BLANK;
    else val = val.replace(/^-\s+/, "-"); // minus must sit on the digits, never padded
    var room = WIDTH - label.length - val.length;
    if (room < 1) {
      var maxVal = Math.max(1, WIDTH - label.length - 1);
      if (val.length > maxVal) val = val.slice(0, maxVal);
      room = Math.max(1, WIDTH - label.length - val.length);
    }
    var row = label + new Array(room + 1).join(" ") + val;
    if (row.length > WIDTH) row = row.slice(0, WIDTH);
    return row;
  }

  // Print modes via ESC ! n (most widely supported size/bold command)
  // Regular rows use double height only; Grab Net / QR / Cash Sales add bold
  // so they stand out. Double width is reserved for the title and grand total
  // (it would halve the 40-character width).
  var MODE_NORMAL = 0x00;
  var MODE_ROW = 0x10;       // double height (regular weight, same 40-char width)
  var MODE_EMPHASIS = 0x18;  // bold + double height (Grab Net, QR, Cash Sales)
  var MODE_TITLE = 0x38;     // bold + double height + double width (24 chars)

  // Prefix a filled amount with "-" without double-negating. Blank stays blank
  // so formatRow still uses BLANK (underline, no minus).
  function negativeAmount(value) {
    var val = value == null ? "" : String(value).trim();
    if (!val || /^_+$/.test(val)) return "";
    val = val.replace(/^-+/, "").replace(/^\s+/, "");
    if (!val) return "";
    return "-" + val;
  }

  function displayRowValue(row, data) {
    var raw = data ? data[row.key] : "";
    if (row.subtracted) return negativeAmount(raw);
    return raw == null ? "" : String(raw).trim();
  }

  function mode(out, n) { pushBytes(out, [ESC, 0x21, n]); }
  function feed(out, n) { pushBytes(out, [ESC, 0x64, n]); } // ESC d n

  function buildSalesSummaryEscPos(data) {
    var out = [];
    data = data || {};

    pushBytes(out, [ESC, 0x40]);        // ESC @ initialize
    pushBytes(out, [ESC, 0x33, 0x50]);  // ESC 3 80  wider line spacing
    pushBytes(out, [ESC, 0x20, 0x02]);  // ESC SP 2  extra space between letters

    // Centered big title
    pushBytes(out, [ESC, 0x61, 0x01]);  // ESC a 1 center
    mode(out, MODE_TITLE);
    pushText(out, "DAILY SALES"); out.push(0x0a);
    pushText(out, "SUMMARY"); out.push(0x0a);
    mode(out, MODE_NORMAL);
    feed(out, 1);

    pushBytes(out, [ESC, 0x61, 0x00]);  // ESC a 0 left
    mode(out, MODE_ROW);
    pushLine(out, formatRow("DATE", data.date));
    mode(out, MODE_NORMAL);
    pushLine(out, new Array(WIDTH + 1).join("="));
    feed(out, 1);

    for (var r = 0; r < SLIP_ROWS.length; r++) {
      var row = SLIP_ROWS[r];
      mode(out, row.emphasis ? MODE_EMPHASIS : MODE_ROW);
      pushLine(out, formatRow(row.en, displayRowValue(row, data)));
      mode(out, MODE_NORMAL);
      feed(out, 1);
    }

    pushLine(out, new Array(WIDTH + 1).join("-"));
    feed(out, 1);
    mode(out, MODE_TITLE);
    // GRAND TOTAL in double width: 24 chars per line
    var gt = data.grandTotal == null ? "" : String(data.grandTotal).trim();
    pushLine(out, "GRAND TOTAL");
    pushBytes(out, [ESC, 0x61, 0x02]);  // right align value
    pushLine(out, gt || "____________________");
    pushBytes(out, [ESC, 0x61, 0x00]);
    mode(out, MODE_NORMAL);

    feed(out, 5);
    pushBytes(out, [GS, 0x56, 0x01]);   // GS V 1 partial cut
    return new Uint8Array(out);
  }

  function bytesToBase64(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var s = "";
    var chunk = 0x8000;
    for (var i = 0; i < arr.length; i += chunk) {
      s += String.fromCharCode.apply(null, arr.subarray(i, i + chunk));
    }
    if (typeof btoa === "function") return btoa(s);
    return Buffer.from(arr).toString("base64");
  }

  function skipGsRaster(arr, i) {
    // GS v m xL xH yL yH data  (m is usually 0)
    if (i + 7 >= arr.length) return i + 2;
    var widthBytes = arr[i + 3] + arr[i + 4] * 256;
    var height = arr[i + 5] + arr[i + 6] * 256;
    return i + 7 + widthBytes * height;
  }

  function decodeEscPosText(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var lines = [];
    var current = "";
    var i = 0;
    while (i < arr.length) {
      var b = arr[i];
      if (b === ESC && i + 1 < arr.length) {
        var cmd = arr[i + 1];
        if (cmd === 0x40) { i += 2; continue; }                 // ESC @
        if ((cmd === 0x21 || cmd === 0x33 || cmd === 0x20) && i + 2 < arr.length) { i += 3; continue; } // ESC ! n, ESC 3 n
        if (cmd === 0x61 && i + 2 < arr.length) { i += 3; continue; } // ESC a n
        if (cmd === 0x45 && i + 2 < arr.length) { i += 3; continue; } // ESC E n
        if (cmd === 0x64 && i + 2 < arr.length) { i += 3; continue; } // ESC d n
        i += 2;
        continue;
      }
      if (b === GS && i + 1 < arr.length) {
        var gcmd = arr[i + 1];
        if (gcmd === 0x76) { i = skipGsRaster(arr, i); continue; } // GS v raster
        if (gcmd === 0x21 && i + 2 < arr.length) { i += 3; continue; } // GS ! n
        if (gcmd === 0x56 && i + 2 < arr.length) { i += 3; continue; } // GS V m
        i += 2;
        continue;
      }
      if (b === 0x0a) {
        lines.push(current);
        current = "";
        i += 1;
        continue;
      }
      if (b >= 32 && b < 127) current += String.fromCharCode(b);
      i += 1;
    }
    if (current) lines.push(current);
    return lines;
  }

  // --- 1-bit raster (GS v 0) for bilingual Korean + English slips ---

  function imageDataToMono(imageData, threshold) {
    var w = imageData.width;
    var h = imageData.height;
    var px = imageData.data;
    var cut = threshold == null ? 160 : threshold; // antialiased edges become black
    var widthBytes = Math.ceil(w / 8);
    var data = new Uint8Array(widthBytes * h);
    var y, x, i, lum, byteIndex, bit;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = (y * w + x) * 4;
        if (px[i + 3] < 128) continue; // transparent = white
        lum = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
        if (lum < cut) {
          byteIndex = y * widthBytes + (x >> 3);
          bit = 0x80 >> (x & 7);
          data[byteIndex] = data[byteIndex] | bit;
        }
      }
    }
    return { width: w, widthBytes: widthBytes, height: h, data: data };
  }

  function monoBytesToEscPos(mono, chunkHeight) {
    var out = [];
    var widthBytes = mono.widthBytes;
    var height = mono.height;
    var data = mono.data;
    var chunk = chunkHeight || RASTER_CHUNK_HEIGHT;
    if (chunk < RASTER_CHUNK_MIN) chunk = RASTER_CHUNK_MIN;
    if (chunk > RASTER_CHUNK_MAX) chunk = RASTER_CHUNK_MAX;

    pushBytes(out, [ESC, 0x40]); // ESC @ initialize

    var offset = 0;
    while (offset < height) {
      var remaining = height - offset;
      var h = remaining > chunk ? chunk : remaining;
      // Keep the last chunk in the 24–255 row window the printer buffer likes.
      if (h < RASTER_CHUNK_MIN) h = RASTER_CHUNK_MIN;
      if (offset + h > height) {
        // Pad the bitmap with white rows so the last chunk is tall enough.
        var padded = new Uint8Array(widthBytes * (offset + h));
        padded.set(data);
        data = padded;
        height = offset + h;
        mono = { widthBytes: widthBytes, height: height, data: data };
      }
      if (h > RASTER_CHUNK_MAX) h = RASTER_CHUNK_MAX;

      pushBytes(out, [GS, 0x76, 0x30, 0x00]); // GS v 0  (m = 0, normal scale)
      out.push(widthBytes & 0xff, (widthBytes >> 8) & 0xff);
      out.push(h & 0xff, (h >> 8) & 0xff);
      var start = offset * widthBytes;
      var end = start + h * widthBytes;
      for (var i = start; i < end; i++) out.push(data[i] & 0xff);
      offset += h;
    }

    feed(out, 5);
    pushBytes(out, [GS, 0x56, 0x01]); // partial cut
    return new Uint8Array(out);
  }

  function inspectRasterEscPos(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var info = { inited: false, cut: false, chunks: [], ok: true, errors: [] };
    var i = 0;
    if (arr.length >= 2 && arr[0] === ESC && arr[1] === 0x40) {
      info.inited = true;
      i = 2;
    } else {
      info.ok = false;
      info.errors.push("missing ESC @");
    }
    while (i < arr.length) {
      if (arr[i] === GS && i + 1 < arr.length && arr[i + 1] === 0x76) {
        if (i + 7 >= arr.length) {
          info.ok = false;
          info.errors.push("truncated GS v header at " + i);
          break;
        }
        if (arr[i + 2] !== 0x30) {
          info.ok = false;
          info.errors.push("expected GS v 0 at " + i);
        }
        var m = arr[i + 3];
        var widthBytes = arr[i + 4] + arr[i + 5] * 256;
        var height = arr[i + 6] + arr[i + 7] * 256;
        var dataLen = widthBytes * height;
        if (i + 8 + dataLen > arr.length) {
          info.ok = false;
          info.errors.push("truncated GS v data at " + i);
          break;
        }
        if (widthBytes !== RASTER_WIDTH_BYTES) {
          info.ok = false;
          info.errors.push("widthBytes " + widthBytes + " != " + RASTER_WIDTH_BYTES);
        }
        if (height < RASTER_CHUNK_MIN || height > RASTER_CHUNK_MAX) {
          info.ok = false;
          info.errors.push("chunk height " + height + " outside 24–255");
        }
        info.chunks.push({ m: m, widthBytes: widthBytes, height: height, dataLen: dataLen, offset: i });
        i += 8 + dataLen;
        continue;
      }
      if (arr[i] === ESC && i + 2 < arr.length && arr[i + 1] === 0x64) { i += 3; continue; }
      if (arr[i] === GS && i + 2 < arr.length && arr[i + 1] === 0x56) { info.cut = true; i += 3; continue; }
      info.ok = false;
      info.errors.push("unexpected byte 0x" + arr[i].toString(16) + " at " + i);
      i += 1;
    }
    if (!info.chunks.length) {
      info.ok = false;
      info.errors.push("no GS v 0 chunks");
    }
    return info;
  }

  function cssFont(weight, sizePx) {
    return String(weight) + " " + sizePx + "px " + FONT_STACK;
  }

  function waitForSlipFonts() {
    if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
    var loads = [document.fonts.ready];
    try {
      loads.push(document.fonts.load('800 44px "Noto Sans KR"'));
      loads.push(document.fonts.load('500 34px "Noto Sans KR"'));
      loads.push(document.fonts.load("800 44px sans-serif"));
    } catch (e) {}
    return Promise.all(loads).then(function () {}, function () {});
  }

  function renderSalesSummaryToCanvas(canvas, data) {
    data = data || {};
    var w = RASTER_WIDTH;
    var padX = 16;
    var right = w - padX;
    var contentW = right - padX;

    var SIZE = {
      titleKo: 44,
      titleEn: 40,
      rowKo: 30,
      rowEn: 36,
      grandKo: 42,
      grandEn: 40,
      grandVal: 44
    };

    // Fixed leading so the slip stays predictable at 203 dpi.
    var y = 0;
    y += 24;
    var titleKoY = y + SIZE.titleKo;
    y = titleKoY + 10;
    var titleEn1Y = y + SIZE.titleEn;
    y = titleEn1Y + 6;
    var titleEn2Y = y + SIZE.titleEn;
    y = titleEn2Y + 28;
    var dateKoY = y + SIZE.rowKo;
    y = dateKoY + 6;
    var dateEnY = y + SIZE.rowEn;
    y = dateEnY + 14;
    var rule1Y = y;
    y += 22;

    var rowPos = [];
    for (var r = 0; r < SLIP_ROWS.length; r++) {
      var koY = y + SIZE.rowKo;
      y = koY + 6;
      var enY = y + SIZE.rowEn;
      y = enY + 22;
      rowPos.push({ koY: koY, enY: enY, emphasis: SLIP_ROWS[r].emphasis });
    }

    y += 4;
    var rule2Y = y;
    y += 22;
    var grandKoY = y + SIZE.grandKo;
    y = grandKoY + 8;
    var grandEnY = y + SIZE.grandEn;
    y = grandEnY + 10;
    var grandValY = y + SIZE.grandVal;
    y = grandValY + 28;
    var height = y;

    canvas.width = w;
    canvas.height = height;
    var ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, height);
    ctx.fillStyle = "#000000";
    ctx.strokeStyle = "#000000";
    ctx.textBaseline = "alphabetic";

    function text(str, x, baseline, align, weight, size) {
      ctx.font = cssFont(weight, size);
      ctx.textAlign = align;
      ctx.fillText(str, x, baseline);
    }

    function rule(y0, thickness) {
      ctx.fillRect(padX, y0, contentW, thickness);
    }

    function underlineAt(baseline, size) {
      var lineY = baseline + 6;
      var lineW = Math.min(260, contentW * 0.48);
      ctx.fillRect(right - lineW, lineY, lineW, 3);
    }

    // Title
    text("일일 매출 요약", w / 2, titleKoY, "center", 800, SIZE.titleKo);
    text("DAILY SALES", w / 2, titleEn1Y, "center", 800, SIZE.titleEn);
    text("SUMMARY", w / 2, titleEn2Y, "center", 800, SIZE.titleEn);

    // Date
    text("날짜", padX, dateKoY, "left", 500, SIZE.rowKo);
    text("DATE", padX, dateEnY, "left", 500, SIZE.rowEn);
    var dateVal = data.date == null ? "" : String(data.date).trim();
    if (dateVal) text(dateVal, right, dateEnY, "right", 500, SIZE.rowEn);
    else underlineAt(dateEnY, SIZE.rowEn);
    rule(rule1Y, 4);

    for (r = 0; r < SLIP_ROWS.length; r++) {
      var spec = SLIP_ROWS[r];
      var pos = rowPos[r];
      var weight = spec.emphasis ? 800 : 500;
      text(spec.ko, padX, pos.koY, "left", weight, SIZE.rowKo);
      text(spec.en, padX, pos.enY, "left", weight, SIZE.rowEn);
      var val = displayRowValue(spec, data);
      if (val) text(val, right, pos.enY, "right", weight, SIZE.rowEn);
      else underlineAt(pos.enY, SIZE.rowEn);
    }

    rule(rule2Y, 3);

    text("총합계", w / 2, grandKoY, "center", 800, SIZE.grandKo);
    text("GRAND TOTAL", w / 2, grandEnY, "center", 800, SIZE.grandEn);
    var gt = data.grandTotal == null ? "" : String(data.grandTotal).trim();
    if (gt) text(gt, right, grandValY, "right", 800, SIZE.grandVal);
    else underlineAt(grandValY, SIZE.grandVal);

    return canvas;
  }

  function buildSalesSummaryRasterEscPos(data) {
    return waitForSlipFonts().then(function () {
      if (typeof document === "undefined") {
        throw new Error("Raster receipt requires a browser canvas");
      }
      var canvas = document.createElement("canvas");
      renderSalesSummaryToCanvas(canvas, data);
      var ctx = canvas.getContext("2d");
      var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var mono = imageDataToMono(imageData);
      return monoBytesToEscPos(mono);
    });
  }

  var api = {
    WIDTH: WIDTH,
    BLANK: BLANK,
    MODE_ROW: MODE_ROW,
    MODE_EMPHASIS: MODE_EMPHASIS,
    RASTER_WIDTH: RASTER_WIDTH,
    RASTER_WIDTH_BYTES: RASTER_WIDTH_BYTES,
    RASTER_CHUNK_MIN: RASTER_CHUNK_MIN,
    RASTER_CHUNK_MAX: RASTER_CHUNK_MAX,
    RASTER_CHUNK_HEIGHT: RASTER_CHUNK_HEIGHT,
    FONT_STACK: FONT_STACK,
    SLIP_ROWS: SLIP_ROWS,
    negativeAmount: negativeAmount,
    formatRow: formatRow,
    displayRowValue: displayRowValue,
    buildSalesSummaryEscPos: buildSalesSummaryEscPos,
    imageDataToMono: imageDataToMono,
    monoBytesToEscPos: monoBytesToEscPos,
    inspectRasterEscPos: inspectRasterEscPos,
    renderSalesSummaryToCanvas: renderSalesSummaryToCanvas,
    buildSalesSummaryRasterEscPos: buildSalesSummaryRasterEscPos,
    bytesToBase64: bytesToBase64,
    decodeEscPosText: decodeEscPosText
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RioReceipt = api;
})(typeof window !== "undefined" ? window : globalThis);
