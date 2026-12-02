/**
 * Build an 80mm ESC/POS sales-summary receipt for RawBT (Font A, 48 chars/line).
 * Works in the browser and in Node.
 */
(function (root) {
  var WIDTH = 40; // Font A 12 dots + 2 dots letter spacing = 14 dots, 576/14 = 41
  var BLANK = "______________________";
  var ESC = 0x1b;
  var GS = 0x1d;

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
  var MODE_NORMAL = 0x00;
  var MODE_ROW = 0x18;    // bold + double height (same 48-char width, taller text)
  var MODE_TITLE = 0x38;  // bold + double height + double width (24 chars)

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

    var rows = [
      ["GRAB TOTAL SALES", data.grabTotal],
      ["COMMISSION", data.commission],
      ["MARKETING", data.marketing],
      ["GRAB NET TOTAL", data.grabNet],
      ["QR", data.qr],
      ["CASH SALES", data.cash],
      ["EXPENSE 1", data.expense1],
      ["EXPENSE 2", data.expense2],
      ["EXPENSE 3", data.expense3],
      ["EXPENSE 4", data.expense4],
      ["EXPENSE 5", data.expense5]
    ];
    for (var r = 0; r < rows.length; r++) {
      mode(out, MODE_ROW);
      pushLine(out, formatRow(rows[r][0], rows[r][1]));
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

  var api = {
    WIDTH: WIDTH,
    BLANK: BLANK,
    formatRow: formatRow,
    buildSalesSummaryEscPos: buildSalesSummaryEscPos,
    bytesToBase64: bytesToBase64,
    decodeEscPosText: decodeEscPosText
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RioReceipt = api;
})(typeof window !== "undefined" ? window : globalThis);
