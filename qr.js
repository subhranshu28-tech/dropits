/*
 * qr.js — tiny QR Code (model 2) encoder that draws straight to a <canvas>.
 *
 * Supports numeric and byte modes, versions 1-10, error-correction levels
 * L / M / Q / H. No external services or libraries required.
 * Implementation follows ISO/IEC 18004 (structure adapted from the public
 * QR algorithms described by Nayuki).
 */
(function (global) {
  "use strict";

  // ---- Galois field GF(256), primitive polynomial 0x11D ----
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  // ---- ECC tables (rows: L, M, Q, H; columns: version 1-10) ----
  var ECC_PER_BLOCK = [
    [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], // L
    [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], // M
    [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], // Q
    [17, 28, 22, 16, 22, 28, 26, 26, 24, 28], // H
  ];
  var NUM_BLOCKS = [
    [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], // L
    [1, 1, 1, 2, 2, 4, 4, 4, 5, 5], // M
    [1, 1, 2, 2, 4, 4, 6, 6, 8, 8], // Q
    [1, 1, 2, 4, 4, 4, 5, 6, 8, 8], // H
  ];
  var EC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  function totalCodewords(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return Math.floor(result / 8);
  }

  function dataCodewords(ver, ecl) {
    var index = { L: 0, M: 1, Q: 2, H: 3 }[ecl];
    if (index === undefined) index = 1; // default to M
    return totalCodewords(ver) - ECC_PER_BLOCK[index][ver - 1] * NUM_BLOCKS[index][ver - 1];
  }

  function charCountBits(ver, mode) {
    var group = ver <= 9 ? 0 : 1; // versions 1-9 / 10-26
    if (mode === "numeric") return [10, 12][group];
    return [8, 16][group];
  }

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  // ---- Reed-Solomon ----
  function rsDivisor(degree) {
    var result = new Uint8Array(degree);
    result[degree - 1] = 1;
    var root = 1;
    for (var i = 0; i < degree; i++) {
      for (var j = 0; j < degree; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 2);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    var result = new Uint8Array(divisor.length);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ result[0];
      result.copyWithin(0, 1);
      result[result.length - 1] = 0;
      for (var j = 0; j < divisor.length; j++) result[j] ^= gfMul(divisor[j], factor);
    }
    return result;
  }

  // ---- Bit buffer ----
  function BitBuffer() {
    this.bits = [];
  }
  BitBuffer.prototype.append = function (val, len) {
    for (var i = len - 1; i >= 0; i--) this.bits.push((val >>> i) & 1);
  };
  BitBuffer.prototype.toBytes = function () {
    var out = [];
    for (var i = 0; i < this.bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | (this.bits[i + j] || 0);
      out.push(b);
    }
    return out;
  };

  function numericBitLength(len) {
    return Math.floor(len / 3) * 10 + [0, 4, 7][len % 3];
  }

  function makeCodewords(text, ver, ecl, mode, bytes) {
    var capacity = dataCodewords(ver, ecl);
    var capacityBits = capacity * 8;
    var bb = new BitBuffer();
    if (mode === "numeric") {
      bb.append(1, 4);
      bb.append(text.length, charCountBits(ver, "numeric"));
      for (var i = 0; i < text.length; i += 3) {
        var n = Math.min(3, text.length - i);
        bb.append(parseInt(text.substr(i, n), 10), [0, 4, 7, 10][n]);
      }
    } else {
      bb.append(4, 4);
      bb.append(bytes.length, charCountBits(ver, "byte"));
      for (var k = 0; k < bytes.length; k++) bb.append(bytes[k], 8);
    }
    bb.append(0, Math.min(4, capacityBits - bb.bits.length));
    while (bb.bits.length % 8 !== 0) bb.append(0, 1);
    var data = bb.toBytes();
    for (var pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);
    return data;
  }

  function addEccAndInterleave(data, ver, ecl) {
    var index = { L: 0, M: 1, Q: 2, H: 3 }[ecl];
    var numBlocks = NUM_BLOCKS[index][ver - 1];
    var eccLen = ECC_PER_BLOCK[index][ver - 1];
    var raw = totalCodewords(ver);
    var numShortBlocks = numBlocks - (raw % numBlocks);
    var shortBlockLen = Math.floor(raw / numBlocks);
    var blocks = [];
    var k = 0;
    for (var i = 0; i < numBlocks; i++) {
      var len = shortBlockLen - eccLen + (i < numShortBlocks ? 0 : 1);
      var dat = data.slice(k, k + len);
      k += len;
      blocks.push({ data: dat, ecc: rsRemainder(dat, rsDivisor(eccLen)) });
    }
    var result = [];
    var maxDataLen = shortBlockLen - eccLen + (numShortBlocks < numBlocks ? 1 : 0);
    for (var c = 0; c < maxDataLen; c++) {
      for (var b = 0; b < numBlocks; b++) {
        if (c < blocks[b].data.length) result.push(blocks[b].data[c]);
      }
    }
    for (var e = 0; e < eccLen; e++) {
      for (var bb = 0; bb < numBlocks; bb++) result.push(blocks[bb].ecc[e]);
    }
    return result;
  }

  // ---- Matrix construction ----
  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var numAlign = Math.floor(ver / 7) + 2;
    var step = ver === 32 ? 26 : Math.floor((ver * 4 + numAlign * 2 + 1) / (numAlign * 2 - 2)) * 2;
    var result = new Array(numAlign);
    result[0] = 6;
    var pos = ver * 4 + 10;
    for (var i = numAlign - 1; i >= 1; i--) {
      result[i] = pos;
      pos -= step;
    }
    return result;
  }

  function newMatrix(size) {
    var modules = [];
    var isFunc = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Uint8Array(size));
      isFunc.push(new Uint8Array(size));
    }
    return { modules: modules, isFunc: isFunc, size: size };
  }

  function setFunctionModule(m, x, y, dark) {
    if (x < 0 || y < 0 || x >= m.size || y >= m.size) return;
    m.modules[y][x] = dark ? 1 : 0;
    m.isFunc[y][x] = 1;
  }

  function drawFinder(m, cx, cy) {
    for (var dy = -4; dy <= 4; dy++) {
      for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (dist !== 2 && dist !== 4) setFunctionModule(m, cx + dx, cy + dy, true);
        else setFunctionModule(m, cx + dx, cy + dy, false);
      }
    }
  }

  function drawAlignment(m, cx, cy) {
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        setFunctionModule(m, cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  // Write the 15 format bits in both standard locations. Coordinates are (x,y).
  function setFormatBits(m, ecl, mask, markFunction) {
    var size = m.size;
    var bits = formatBits(ecl, mask);
    var i;
    function put(x, y, bit) {
      if (markFunction) setFunctionModule(m, x, y, bit);
      else m.modules[y][x] = bit ? 1 : 0;
    }
    // First copy (around the top-left finder)
    for (i = 0; i <= 5; i++) put(8, i, ((bits >>> i) & 1) !== 0);
    put(8, 7, ((bits >>> 6) & 1) !== 0);
    put(8, 8, ((bits >>> 7) & 1) !== 0);
    put(7, 8, ((bits >>> 8) & 1) !== 0);
    for (i = 9; i < 15; i++) put(14 - i, 8, ((bits >>> i) & 1) !== 0);
    // Second copy (right of top finder and below left finder)
    for (i = 0; i < 8; i++) put(size - 1 - i, 8, ((bits >>> i) & 1) !== 0);
    for (i = 8; i < 15; i++) put(8, size - 15 + i, ((bits >>> i) & 1) !== 0);
    // Always-dark module
    put(8, size - 8, true);
  }

  function drawFunctionPatterns(m, ver, ecl) {
    var size = m.size;
    var i;
    // Timing patterns
    for (i = 0; i < size; i++) {
      setFunctionModule(m, 6, i, i % 2 === 0);
      setFunctionModule(m, i, 6, i % 2 === 0);
    }
    // Finder patterns
    drawFinder(m, 3, 3);
    drawFinder(m, size - 4, 3);
    drawFinder(m, 3, size - 4);
    // Alignment patterns
    var pos = alignmentPositions(ver);
    for (var a = 0; a < pos.length; a++) {
      for (var b = 0; b < pos.length; b++) {
        if ((a === 0 && b === 0) || (a === 0 && b === pos.length - 1) || (a === pos.length - 1 && b === 0)) continue;
        drawAlignment(m, pos[a], pos[b]);
      }
    }
    // Dark module
    setFunctionModule(m, 8, size - 8, true);
    // Format info cells (reserve with a placeholder; final bits set after masking)
    setFormatBits(m, ecl, 0, true);
    // Version info (v>=7)
    if (ver >= 7) {
      var vb = versionBits(ver);
      for (i = 0; i < 18; i++) {
        var vbit = ((vb >>> i) & 1) !== 0;
        var a1 = Math.floor(i / 3);
        var b1 = i % 3 + size - 8 - 3;
        setFunctionModule(m, a1, b1, vbit);
        setFunctionModule(m, b1, a1, vbit);
      }
    }
  }

  function formatBits(ecl, mask) {
    var data = (EC_FORMAT_BITS[ecl] << 3) | mask;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    var rem = ver;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    return (ver << 12) | rem;
  }

  function drawCodewords(m, codewords) {
    var size = m.size;
    var i = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!m.isFunc[y][x] && i < codewords.length * 8) {
            m.modules[y][x] = (codewords[i >>> 3] >>> (7 - (i & 7))) & 1;
            i++;
          }
        }
      }
    }
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
    return false;
  }

  function applyMask(m, mask) {
    for (var y = 0; y < m.size; y++) {
      for (var x = 0; x < m.size; x++) {
        if (!m.isFunc[y][x] && maskBit(mask, x, y)) m.modules[y][x] ^= 1;
      }
    }
  }

  function penalty(m) {
    var size = m.size;
    var result = 0;
    var x, y, runColor, runLen, i;
    // N1 + N3: rows and columns
    for (i = 0; i < 2; i++) {
      for (var j = 0; j < size; j++) {
        runColor = 0;
        runLen = 0;
        var history = [0, 0, 0, 0, 0, 0, 0];
        for (var k = 0; k < size; k++) {
          var cell = i === 0 ? m.modules[j][k] : m.modules[k][j];
          if (cell === runColor) {
            runLen++;
            if (runLen === 5) result += 3;
            else if (runLen > 5) result += 1;
          } else {
            runColor = cell;
            runLen = 1;
          }
          // N3 pattern: 10111010000 / 00001011101
          history.shift();
          history.push(cell);
          if (k >= 10) {
            var h = history;
            if (h[0] === 1 && h[1] === 0 && h[2] === 1 && h[3] === 1 && h[4] === 1 && h[5] === 0 && h[6] === 1 && h[7] === 0 && h[8] === 0 && h[9] === 0 && h[10] === 0) result += 40;
            if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 1 && h[5] === 0 && h[6] === 1 && h[7] === 1 && h[8] === 1 && h[9] === 0 && h[10] === 1) result += 40;
          }
        }
      }
    }
    // N2: 2x2 blocks
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var v = m.modules[y][x];
        if (v === m.modules[y][x + 1] && v === m.modules[y + 1][x] && v === m.modules[y + 1][x + 1]) result += 3;
      }
    }
    // N4: dark module ratio
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) dark += m.modules[y][x];
    var total = size * size;
    var k4 = Math.floor(Math.abs(dark * 20 - total * 10) / total);
    result += k4 * 10;
    return result;
  }

  function buildMatrix(text, ecl) {
    var mode = /^[0-9]*$/.test(text) && text.length > 0 ? "numeric" : "byte";
    var bytes = mode === "byte" ? utf8Bytes(text) : null;
    var ver = 0;
    for (var v = 1; v <= 10; v++) {
      var needed = mode === "numeric"
        ? 4 + charCountBits(v, "numeric") + numericBitLength(text.length)
        : 4 + charCountBits(v, "byte") + bytes.length * 8;
      if (needed <= dataCodewords(v, ecl) * 8) {
        ver = v;
        break;
      }
    }
    if (!ver) throw new Error("QR content too large");

    var data = makeCodewords(text, ver, ecl, mode, bytes);
    var all = addEccAndInterleave(data, ver, ecl);
    var m = newMatrix(ver * 4 + 17);
    drawFunctionPatterns(m, ver, ecl);
    drawCodewords(m, all);

    var bestMask = 0;
    var bestPenalty = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      applyMask(m, mask);
      setFormatBits(m, ecl, mask, false);
      var p = penalty(m);
      if (p < bestPenalty) {
        bestPenalty = p;
        bestMask = mask;
      }
      applyMask(m, mask); // undo to try next mask
    }
    // Apply winning mask and its format bits
    applyMask(m, bestMask);
    setFormatBits(m, ecl, bestMask, false);
    return m;
  }

  function render(canvas, text, options) {
    options = options || {};
    var ecl = options.ecLevel || "M";
    var m = buildMatrix(String(text), ecl);
    var quiet = options.quietZone === undefined ? 4 : options.quietZone;
    var modulesTotal = m.size + quiet * 2;
    var size = options.size || 180;
    var moduleSize = Math.max(1, Math.floor(size / modulesTotal));
    var pixelSize = moduleSize * modulesTotal;
    var dpr = options.scale === false ? 1 : (global.devicePixelRatio || 1);
    canvas.width = pixelSize * dpr;
    canvas.height = pixelSize * dpr;
    canvas.style.width = pixelSize + "px";
    canvas.style.height = pixelSize + "px";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = options.light || "#ffffff";
    ctx.fillRect(0, 0, pixelSize, pixelSize);
    ctx.fillStyle = options.dark || "#0f172a";
    for (var y = 0; y < m.size; y++) {
      for (var x = 0; x < m.size; x++) {
        if (m.modules[y][x]) ctx.fillRect((x + quiet) * moduleSize, (y + quiet) * moduleSize, moduleSize, moduleSize);
      }
    }
    return m;
  }

  global.QRCode = { render: render, buildMatrix: buildMatrix };
})(typeof window !== "undefined" ? window : globalThis);
