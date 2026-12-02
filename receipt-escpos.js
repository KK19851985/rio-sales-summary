/**
 * Build an 80mm ESC/POS sales-summary receipt for RawBT (Font A, 48 chars/line).
 * Works in the browser and in Node.
 */
(function (root) {
  var WIDTH = 48;
  var BLANK = "______________";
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

  function buildSalesSummaryEscPos(data) {
    var out = [];
    data = data || {};

    // ESC @ — initialize
    pushBytes(out, [ESC, 0x40]);

    // Center, bold, double width + double height title
    pushBytes(out, [ESC, 0x61, 0x01]); // ESC a 1  center
    pushBytes(out, [ESC, 0x45, 0x01]); // ESC E 1  bold on
    pushBytes(out, [GS, 0x21, 0x11]);  // GS ! 0x11  2x width, 2x height
    pushLine(out, "DAILY SALES SUMMARY");
    pushBytes(out, [GS, 0x21, 0x00]);  // GS ! 0   normal size
    pushBytes(out, [ESC, 0x45, 0x00]); // ESC E 0  bold off
    pushLine(out, "");

    // Left-aligned rows
    pushBytes(out, [ESC, 0x61, 0x00]); // ESC a 0  left
    pushLine(out, formatRow("DATE", data.date));
    pushLine(out, "");
    pushLine(out, formatRow("GRAB TOTAL SALES", data.grabTotal));
    pushLine(out, formatRow("COMMISSION", data.commission));
    pushLine(out, formatRow("MARKETING", data.marketing));
    pushLine(out, formatRow("GRAB NET TOTAL", data.grabNet));
    pushLine(out, formatRow("QR", data.qr));
    pushLine(out, formatRow("CASH SALES", data.cash));
    pushLine(out, formatRow("EXPENSES", data.expenses));
    pushLine(out, new Array(WIDTH + 1).join("-"));

    // GRAND TOTAL bold
    pushBytes(out, [ESC, 0x45, 0x01]);
    pushLine(out, formatRow("GRAND TOTAL", data.grandTotal));
    pushBytes(out, [ESC, 0x45, 0x00]);
    pushLine(out, "");

    // Feed 4 lines, then partial cut (GS V 1)
    pushBytes(out, [ESC, 0x64, 0x04]); // ESC d 4
    pushBytes(out, [GS, 0x56, 0x01]);  // GS V 1  partial cut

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
