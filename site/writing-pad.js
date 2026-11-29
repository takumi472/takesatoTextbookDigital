/* =====================================================
   Full-Screen / Large Writing Pad Modal + Client-Side
   True KanjiVG Stroke-Order & Character Evaluator
   (writing-pad.js)
   ===================================================== */

(function () {
  // ==================== STROKE COUNTS FALLBACK (HIRAGANA & KATAKANA) ====================
  const BASE_STROKES = {
    "あ":3,"い":2,"う":2,"え":2,"お":3,
    "か":3,"き":4,"く":1,"け":3,"こ":2,
    "さ":3,"し":1,"す":2,"せ":3,"そ":1,
    "た":4,"ち":2,"つ":1,"て":1,"と":2,
    "な":4,"に":3,"ぬ":2,"ね":2,"の":1,
    "は":3,"ひ":1,"ふ":4,"へ":1,"ほ":4,
    "ま":3,"み":2,"む":3,"め":2,"も":3,
    "や":3,"ゆ":2,"よ":2,
    "ら":2,"り":2,"る":1,"れ":2,"ろ":1,
    "わ":2,"を":3,"ん":1,
    "ゃ":3,"ゅ":2,"ょ":2,"っ":1,"ぁ":3,"ぃ":2,"ぅ":2,"ぇ":2,"ぉ":3,
    "ア":2,"イ":2,"ウ":3,"エ":3,"オ":3,
    "カ":2,"キ":3,"ク":2,"ケ":3,"コ":2,
    "サ":3,"シ":3,"ス":2,"セ":2,"ソ":2,
    "タ":3,"チ":3,"ツ":3,"テ":3,"ト":2,
    "ナ":2,"ニ":2,"ヌ":2,"ネ":4,"ノ":1,
    "ハ":2,"ヒ":2,"フ":1,"ヘ":1,"ホ":4,
    "マ":2,"ミ":3,"ム":2,"メ":2,"モ":3,
    "ヤ":2,"ユ":2,"ヨ":3,
    "ラ":2,"リ":2,"ル":2,"レ":1,"ロ":3,
    "ワ":2,"ヲ":3,"ン":2,"ー":1,
    "ャ":2,"ュ":2,"ョ":3,"ッ":3,"ァ":2,"ィ":2,"ゥ":3,"ェ":3,"ォ":3,
  };

  const DAKUTEN_MAP = {
    "が":"か","ぎ":"き","ぐ":"く","げ":"け","ご":"こ",
    "ざ":"さ","じ":"し","ず":"す","ぜ":"せ","ぞ":"そ",
    "だ":"た","ぢ":"ち","づ":"つ","で":"て","ど":"と",
    "ば":"は","び":"ひ","ぶ":"ふ","べ":"へ","ぼ":"ほ",
    "ガ":"カ","ギ":"キ","グ":"ク","ゲ":"ケ","ゴ":"コ",
    "ザ":"サ","ジ":"シ","ズ":"ス","ゼ":"セ","ゾ":"ソ",
    "ダ":"タ","ヂ":"チ","ヅ":"ツ","デ":"テ","ド":"ト",
    "バ":"ハ","ビ":"ヒ","ブ":"フ","ベ":"ヘ","ボ":"ホ","ヴ":"ウ"
  };

  const HANDAKUTEN_MAP = {
    "ぱ":"は","ぴ":"ひ","ぷ":"ふ","ぺ":"へ","ぽ":"ほ",
    "パ":"ハ","ピ":"ヒ","プ":"フ","ペ":"ヘ","ポ":"ホ"
  };

  // ==================== KANJIVG STROKE-ORDER DATA LOADER ====================
  let strokeOrderChars = null;
  let strokeOrderPromise = null;

  function loadStrokeOrderData() {
    if (strokeOrderChars) return Promise.resolve(strokeOrderChars);
    if (strokeOrderPromise) return strokeOrderPromise;
    if (typeof fetch !== "function") return Promise.resolve(null);
    strokeOrderPromise = fetch("data/stroke-order.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        strokeOrderChars = data && data.chars ? data.chars : null;
        return strokeOrderChars;
      })
      .catch(() => null);
    return strokeOrderPromise;
  }

  // Preload in browser so data is ready immediately when user clicks check
  if (typeof window !== "undefined" && typeof fetch === "function") {
    loadStrokeOrderData();
  }

  function getRefStrokes(char, overrideChars) {
    const db = overrideChars || strokeOrderChars;
    if (!db || !char) return null;
    const arr = Array.from(char);
    if (arr.length !== 1) return null;
    return db[arr[0]] || null;
  }

  function getExpectedStrokes(text) {
    if (!text) return null;
    const ref = getRefStrokes(text);
    if (ref) return ref.length;
    let total = 0;
    for (const ch of Array.from(text)) {
      if (BASE_STROKES[ch] != null) {
        total += BASE_STROKES[ch];
      } else if (DAKUTEN_MAP[ch]) {
        total += (BASE_STROKES[DAKUTEN_MAP[ch]] || 0) + 2;
      } else if (HANDAKUTEN_MAP[ch]) {
        total += (BASE_STROKES[HANDAKUTEN_MAP[ch]] || 0) + 1;
      } else {
        return null;
      }
    }
    return total > 0 ? total : null;
  }

  // ==================== GEOMETRIC STROKE-ORDER ENGINE ====================
  const RESAMPLE_N = 12;

  function ptDist(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  function strokeLength(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += ptDist(pts[i - 1], pts[i]);
    }
    return len;
  }

  function resampleStroke(pts, n = RESAMPLE_N) {
    if (!pts || pts.length === 0) return [];
    if (pts.length === 1) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + ptDist(pts[i - 1], pts[i]));
    }
    const total = cum[cum.length - 1];
    if (total < 1e-4) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);
    const out = [];
    let j = 0;
    for (let k = 0; k < n; k++) {
      const target = (total * k) / (n - 1);
      while (j < cum.length - 2 && cum[j + 1] < target) j++;
      const seg = cum[j + 1] - cum[j];
      const t = seg < 1e-6 ? 0 : (target - cum[j]) / seg;
      out.push([
        pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t,
        pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t,
      ]);
    }
    return out;
  }

  function strokesBounds(strokeList) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let count = 0;
    for (const st of strokeList) {
      for (const p of st) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
        count++;
      }
    }
    if (count === 0) return null;
    const w = maxX - minX;
    const h = maxY - minY;
    return { minX, minY, maxX, maxY, w, h, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  function pairMetrics(uPts, rPts) {
    const n = uPts.length;
    let sumFwd = 0;
    let sumRev = 0;
    let maxFwd = 0;
    let maxRev = 0;
    for (let k = 0; k < n; k++) {
      const df = ptDist(uPts[k], rPts[k]);
      const dr = ptDist(uPts[k], rPts[n - 1 - k]);
      sumFwd += df;
      sumRev += dr;
      if (df > maxFwd) maxFwd = df;
      if (dr > maxRev) maxRev = dr;
    }
    const avgFwd = sumFwd / n;
    const avgRev = sumRev / n;

    // Length compatibility penalty (prevents a tiny dot from matching a long stroke,
    // while tolerating natural handwritten length variation)
    const uLen = strokeLength(uPts);
    const rLen = strokeLength(rPts);
    const lenRatio = Math.max(uLen, rLen) / Math.max(Math.min(uLen, rLen), 75);
    const lenPenalty = lenRatio > 2.15 ? (lenRatio - 2.15) * 48 : 0;

    // Direction cosine check for non-trivial chords
    const uDx = uPts[n - 1][0] - uPts[0][0];
    const uDy = uPts[n - 1][1] - uPts[0][1];
    const rDx = rPts[n - 1][0] - rPts[0][0];
    const rDy = rPts[n - 1][1] - rPts[0][1];
    const uChord = Math.hypot(uDx, uDy);
    const rChord = Math.hypot(rDx, rDy);
    let cosDir = 1;
    if (uChord >= 70 && rChord >= 70) {
      cosDir = (uDx * rDx + uDy * rDy) / (uChord * rChord);
    }

    return {
      avgFwd,
      avgRev,
      maxFwd,
      maxRev,
      costFwd: avgFwd + lenPenalty,
      costRev: avgRev + lenPenalty,
      uLen,
      rLen,
      cosDir,
    };
  }

  /**
   * Align user strokes to reference coordinate space (0..1000) via a single
   * bounded uniform scale + translation so relative positions and proportions
   * between all strokes are preserved.
   */
  function normalizeUserStrokesToRef(rawStrokes, canvasW, canvasH, refStrokes) {
    // Convert canvas px -> 0..1000 space
    const scaled = rawStrokes
      .filter((st) => st && st.length > 0)
      .map((st) =>
        st.map((p) => {
          const x = Array.isArray(p) ? p[0] : p.x;
          const y = Array.isArray(p) ? p[1] : p.y;
          return [(x / canvasW) * 1000, (y / canvasH) * 1000];
        })
      );
    if (scaled.length === 0) return { aligned: [], tooSmall: false, scaleUsed: 1 };

    const uB = strokesBounds(scaled);
    const rB = strokesBounds(refStrokes);
    const uSpan = Math.max(uB.w, uB.h);
    const rSpan = Math.max(rB.w, rB.h, 240);

    // Reject microscopic scribbles
    if (uSpan < 85) {
      return { aligned: scaled.map((s) => resampleStroke(s)), tooSmall: true, scaleUsed: 1 };
    }

    // Clamp uniform scale so user cannot shrink/inflate absurdly
    const rawScale = rSpan / Math.max(uSpan, 140);
    const scale = Math.min(1.65, Math.max(0.6, rawScale));

    // Blend center alignment with slight penalty if drawn completely off-canvas edge
    const aligned = scaled.map((st) => {
      const shifted = st.map(([x, y]) => [
        rB.cx + (x - uB.cx) * scale,
        rB.cy + (y - uB.cy) * scale,
      ]);
      return resampleStroke(shifted, RESAMPLE_N);
    });

    return { aligned, tooSmall: false, scaleUsed: scale };
  }

  /**
   * Greedy optimal 1-to-1 matching between user strokes and reference strokes
   * using shape-only cost min(costFwd, costRev) to detect out-of-order strokes.
   */
  function matchStrokesOneToOne(matrix) {
    const m = matrix.length;
    const n = m > 0 ? matrix[0].length : 0;
    const pairs = [];
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < n; j++) {
        const cell = matrix[i][j];
        const minCost = Math.min(cell.costFwd, cell.costRev);
        // Tiny tie-breaker favoring diagonal (correct order) when two strokes are identical
        const tieBreak = i === j ? -6 : 0;
        pairs.push({ i, j, cost: minCost + tieBreak, rawCost: minCost });
      }
    }
    pairs.sort((a, b) => a.cost - b.cost);

    const assignedRef = new Array(m).fill(-1);
    const usedRef = new Set();
    for (const p of pairs) {
      if (assignedRef[p.i] !== -1 || usedRef.has(p.j)) continue;
      assignedRef[p.i] = p.j;
      usedRef.add(p.j);
    }
    return assignedRef;
  }

  /**
   * True stroke-order & character verification using KanjiVG reference strokes.
   * Returns rich per-stroke diagnostics, status badges, and hints.
   */
  function evaluateStrokeOrder(rawStrokes, targetChar, canvasW, canvasH, options = {}) {
    const refStrokes = getRefStrokes(targetChar, options.strokeDb);
    if (!refStrokes || refStrokes.length === 0) return null;

    const validRaw = (rawStrokes || []).filter((st) => st && st.length > 0);
    const expectedCount = refStrokes.length;
    const drawnCount = validRaw.length;

    if (drawnCount === 0) {
      return {
        status: "empty",
        score: 0,
        passed: false,
        charOk: false,
        countOk: false,
        orderOk: false,
        strokeResults: [],
        hints: [],
        message: "まだ書かれていません。書いてから判定しましょう！",
      };
    }

    const { aligned, tooSmall } = normalizeUserStrokesToRef(validRaw, canvasW, canvasH, refStrokes);
    if (tooSmall) {
      return {
        status: "retry",
        score: 15,
        passed: false,
        charOk: false,
        countOk: drawnCount === expectedCount,
        orderOk: false,
        strokeResults: validRaw.map((_, i) => ({ index: i, status: "wrong_shape", expectedRef: i })),
        hints: ["マスいっぱいに、もう少し大きく書きましょう。"],
        message: "💪 もう少し大きく書いてから判定しましょう！",
      };
    }

    // Resample reference strokes to RESAMPLE_N (already 12, ensure exact)
    const refResampled = refStrokes.map((st) => (st.length === RESAMPLE_N ? st : resampleStroke(st, RESAMPLE_N)));

    // Build full m x N metrics matrix
    const matrix = aligned.map((uSt) => refResampled.map((rSt) => pairMetrics(uSt, rSt)));
    const assignedRef = matchStrokesOneToOne(matrix);

    // Thresholds in 0..1000 normalized space (forgiving for natural handwriting shape,
    // while keeping stroke count, order, and direction checks strict)
    const SHAPE_OK_COST = 188;        // Max average error for a valid stroke
    const SHAPE_MAX_PT = 345;         // Max single-point deviation
    const ORDER_SWAP_MARGIN = 45;     // How much better another stroke must be to flag wrong order
    const REV_MIN_LEN = 115;          // Minimum stroke length to judge reversal reliably
    const REV_MARGIN = 45;            // How much better reversed must be than forward

    const strokeResults = [];
    let okCount = 0;
    let shapeMatchedCount = 0;
    let wrongOrderList = [];
    let reversedList = [];
    let wrongShapeList = [];
    let shapeScoreSum = 0;

    for (let i = 0; i < drawnCount; i++) {
      const assignedJ = assignedRef[i];
      const hasDiag = i < expectedCount;
      const diagM = hasDiag ? matrix[i][i] : null;
      const bestM = assignedJ >= 0 ? matrix[i][assignedJ] : null;

      // Case A: Drawn stroke matches expected stroke i cleanly
      if (hasDiag) {
        const diagShapeGood = diagM.costFwd <= SHAPE_OK_COST && diagM.maxFwd <= SHAPE_MAX_PT;
        const diagRevGood =
          diagM.rLen >= REV_MIN_LEN &&
          diagM.costRev <= SHAPE_OK_COST &&
          diagM.maxRev <= SHAPE_MAX_PT &&
          (diagM.costRev + REV_MARGIN < diagM.costFwd || (diagM.cosDir < -0.35 && diagM.costRev < diagM.costFwd));

        // Check if assigned to a DIFFERENT stroke j that fits much better
        const assignedElsewhereBetter =
          assignedJ >= 0 &&
          assignedJ !== i &&
          Math.min(bestM.costFwd, bestM.costRev) <= SHAPE_OK_COST &&
          Math.min(bestM.costFwd, bestM.costRev) + ORDER_SWAP_MARGIN < Math.min(diagM.costFwd, diagM.costRev);

        if (assignedElsewhereBetter) {
          shapeMatchedCount++;
          const bestMin = Math.min(bestM.costFwd, bestM.costRev);
          shapeScoreSum += Math.max(0, 1 - bestMin / 320);
          const isAlsoRev = bestM.rLen >= REV_MIN_LEN && bestM.costRev + REV_MARGIN < bestM.costFwd;
          strokeResults.push({
            index: i,
            status: "wrong_order",
            expectedRef: i,
            matchedRef: assignedJ,
            reversed: isAlsoRev,
          });
          wrongOrderList.push({ drawn: i + 1, matched: assignedJ + 1, reversed: isAlsoRev });
          continue;
        }

        if (diagRevGood) {
          shapeMatchedCount++;
          shapeScoreSum += Math.max(0, 1 - diagM.costRev / 320);
          strokeResults.push({
            index: i,
            status: "reversed",
            expectedRef: i,
            matchedRef: i,
            reversed: true,
          });
          reversedList.push(i + 1);
          continue;
        }

        if (diagShapeGood) {
          okCount++;
          shapeMatchedCount++;
          shapeScoreSum += Math.max(0, 1 - diagM.costFwd / 400);
          strokeResults.push({
            index: i,
            status: "ok",
            expectedRef: i,
            matchedRef: i,
          });
          continue;
        }
      }

      // Case B: Extra stroke (i >= expectedCount) or didn't match expected stroke i
      if (assignedJ >= 0 && assignedJ !== i && Math.min(bestM.costFwd, bestM.costRev) <= SHAPE_OK_COST) {
        shapeMatchedCount++;
        const bestMin = Math.min(bestM.costFwd, bestM.costRev);
        shapeScoreSum += Math.max(0, 1 - bestMin / 400);
        strokeResults.push({
          index: i,
          status: "wrong_order",
          expectedRef: hasDiag ? i : -1,
          matchedRef: assignedJ,
        });
        wrongOrderList.push({ drawn: i + 1, matched: assignedJ + 1, reversed: false });
      } else {
        const refCost = bestM ? Math.min(bestM.costFwd, bestM.costRev) : 440;
        shapeScoreSum += Math.max(0, 1 - refCost / 420) * 0.5;
        strokeResults.push({
          index: i,
          status: "wrong_shape",
          expectedRef: hasDiag ? i : -1,
          matchedRef: -1,
        });
        wrongShapeList.push(i + 1);
      }
    }

    // Aspect ratio sanity check between user character and reference character
    const uB = strokesBounds(validRaw.map((st) => st.map((p) => (Array.isArray(p) ? p : [p.x, p.y]))));
    const rB = strokesBounds(refResampled);
    const uAsp = (uB.w + 90) / (uB.h + 90);
    const rAsp = (rB.w + 130) / (rB.h + 130);
    const aspRatio = Math.max(uAsp / rAsp, rAsp / uAsp);
    const aspPenalty = aspRatio > 2.05 ? Math.max(0.65, 2.05 / aspRatio) : 1.0;

    const denom = Math.max(expectedCount, drawnCount);
    const shapeScore = Math.round(Math.min(100, (shapeScoreSum / denom) * 100 * aspPenalty));
    const countOk = drawnCount === expectedCount;
    const orderOk = countOk && wrongOrderList.length === 0 && reversedList.length === 0 && wrongShapeList.length === 0;
    const charOk = shapeMatchedCount === expectedCount && wrongShapeList.length === 0 && shapeScore >= 52;

    // Build human-friendly Japanese hints
    const hints = [];
    if (!countOk) {
      if (drawnCount < expectedCount) {
        hints.push(`画数が足りません（${drawnCount}/${expectedCount}画）`);
      } else {
        hints.push(`画数が多いです（${drawnCount}/${expectedCount}画）`);
      }
    }

    // Group clean 2-stroke swaps like "1画目と2画目の書き順が逆です"
    if (wrongOrderList.length > 0) {
      const shown = new Set();
      for (const item of wrongOrderList) {
        if (shown.has(item.drawn)) continue;
        const partner = wrongOrderList.find(
          (other) => other.drawn === item.matched && other.matched === item.drawn
        );
        if (partner) {
          shown.add(item.drawn);
          shown.add(partner.drawn);
          const a = Math.min(item.drawn, partner.drawn);
          const b = Math.max(item.drawn, partner.drawn);
          hints.push(`${a}画目と${b}画目の書き順が逆です`);
        } else {
          shown.add(item.drawn);
          hints.push(`${item.drawn}画目の書き順が違います（本来は${item.matched}画目）`);
        }
      }
    }

    if (reversedList.length > 0) {
      const nums = reversedList.slice(0, 3).map((n) => `${n}画目`).join("・");
      hints.push(`${nums}の書く向きが逆です（左→右・上→下に書きましょう）`);
    }

    if (wrongShapeList.length > 0) {
      const nums = wrongShapeList.slice(0, 3).map((n) => `${n}画目`).join("・");
      hints.push(`${nums}の形や位置をお手本と見比べましょう`);
    }

    // Combine overall score (penalize order/count/shape errors so score reflects accuracy)
    const orderFactor =
      countOk && wrongOrderList.length === 0 && reversedList.length === 0
        ? 1.0
        : Math.max(0.55, 1 - (wrongOrderList.length * 0.14 + reversedList.length * 0.12));
    const countFactor = countOk ? 1.0 : Math.max(0.5, Math.min(drawnCount, expectedCount) / denom);
    const finalScore = Math.min(100, Math.max(0, Math.round(shapeScore * orderFactor * countFactor)));

    // Verdict
    if (countOk && wrongOrderList.length === 0 && reversedList.length === 0 && wrongShapeList.length === 0 && shapeScore >= 52) {
      return {
        status: "ok",
        score: Math.max(finalScore, 80),
        passed: true,
        charOk: true,
        countOk: true,
        orderOk: true,
        expectedCount,
        drawnCount,
        strokeResults,
        hints: [],
        message: `🎉 せいかい！文字も書き順もバッチリです（一致度 ${Math.max(finalScore, 80)}%）`,
      };
    }

    // Character shape & stroke count are good, ONLY stroke order / direction is wrong
    if (countOk && wrongShapeList.length === 0 && (wrongOrderList.length > 0 || reversedList.length > 0)) {
      return {
        status: "close",
        score: finalScore,
        passed: false,
        charOk: true,
        countOk: true,
        orderOk: false,
        expectedCount,
        drawnCount,
        strokeResults,
        hints,
        message: `⚠️ 文字は合っていますが、書き順・向きを確認しましょう！`,
      };
    }

    if (finalScore >= 52 && shapeMatchedCount >= Math.ceil(expectedCount * 0.6)) {
      return {
        status: "close",
        score: finalScore,
        passed: false,
        charOk,
        countOk,
        orderOk: false,
        expectedCount,
        drawnCount,
        strokeResults,
        hints,
        message: `👍 おしい！もうすこしです（一致度 ${finalScore}%）`,
      };
    }

    return {
      status: "retry",
      score: finalScore,
      passed: false,
      charOk: false,
      countOk,
      orderOk: false,
      expectedCount,
      drawnCount,
      strokeResults,
      hints,
      message: `💪 もういちど！お手本と書き順を確認しましょう（一致度 ${finalScore}%）`,
    };
  }

  // ==================== PIXEL FALLBACK EVALUATOR (MULTI-CHAR WORDS) ====================
  function checkStrokeDirections(strokeList) {
    let reversedCount = 0;
    for (const st of strokeList) {
      if (st.length < 4) continue;
      const start = st[0];
      const end = st[st.length - 1];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 45) continue;
      if (Math.abs(dx) > Math.abs(dy) * 2.4 && dx < -45) reversedCount++;
      if (Math.abs(dy) > Math.abs(dx) * 2.4 && dy < -45) reversedCount++;
    }
    return reversedCount;
  }

  function getInkBounds(data, w, h) {
    let minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = data[(y * w + x) * 4 + 3];
        if (a > 40) {
          count++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return count === 0 ? null : { minX, minY, maxX, maxY, count };
  }

  function renderNormalizedMask(srcCanvas, gridW, gridH) {
    const sw = srcCanvas.width;
    const sh = srcCanvas.height;
    const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
    const sdata = sctx.getImageData(0, 0, sw, sh).data;
    const b = getInkBounds(sdata, sw, sh);
    if (!b) return null;

    const bw = Math.max(1, b.maxX - b.minX + 1);
    const bh = Math.max(1, b.maxY - b.minY + 1);

    const pad = 6;
    const availW = gridW - pad * 2;
    const availH = gridH - pad * 2;
    const scale = Math.min(availW / bw, availH / bh);
    const dw = bw * scale;
    const dh = bh * scale;
    const dx = (gridW - dw) / 2;
    const dy = (gridH - dh) / 2;

    const norm = document.createElement("canvas");
    norm.width = gridW;
    norm.height = gridH;
    const nctx = norm.getContext("2d", { willReadFrequently: true });
    nctx.drawImage(srcCanvas, b.minX, b.minY, bw, bh, dx, dy, dw, dh);

    const ndata = nctx.getImageData(0, 0, gridW, gridH).data;
    const mask = new Uint8Array(gridW * gridH);
    let ink = 0;
    for (let i = 0; i < mask.length; i++) {
      if (ndata[i * 4 + 3] > 35) {
        mask[i] = 1;
        ink++;
      }
    }
    return { mask, ink, aspect: bw / bh };
  }

  function renderReferenceCanvas(text, isWide) {
    const c = document.createElement("canvas");
    c.width = isWide ? 600 : 300;
    c.height = isWide ? 240 : 300;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let fontSize = isWide ? 140 : 210;
    if (text.length > 1) {
      fontSize = Math.min(fontSize, Math.floor((c.width * 0.86) / text.length));
    }
    ctx.font = `600 ${fontSize}px "Klee One", "Hiragino Maru Gothic ProN", "Noto Sans JP", sans-serif`;
    ctx.fillText(text, c.width / 2, c.height / 2);
    return c;
  }

  function dilateMask(mask, w, h, radius) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      for (let x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(w - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) {
          const row = yy * w;
          for (let xx = x0; xx <= x1; xx++) {
            out[row + xx] = 1;
          }
        }
      }
    }
    return out;
  }

  function evaluateHandwritingCanvas(userCanvas, targetText, isWide, options = {}) {
    // Use true KanjiVG stroke-order engine whenever single-char stroke data + user strokes are available!
    if (!isWide && options.strokeList && getRefStrokes(targetText, options.strokeDb)) {
      const strokeRes = evaluateStrokeOrder(
        options.strokeList,
        targetText,
        userCanvas.width,
        userCanvas.height,
        options
      );
      if (strokeRes) return strokeRes;
    }

    const gridW = isWide ? 112 : 64;
    const gridH = 64;
    const userNorm = renderNormalizedMask(userCanvas, gridW, gridH);
    if (!userNorm || userNorm.ink < 14) {
      return {
        status: "empty",
        score: 0,
        passed: false,
        message: "まだ書かれていません。書いてから判定しましょう！",
      };
    }

    const refCanvas = renderReferenceCanvas(targetText, isWide);
    const refNorm = renderNormalizedMask(refCanvas, gridW, gridH);
    if (!refNorm || refNorm.ink === 0) {
      return { status: "close", score: 70, passed: false, message: "お手本と見比べて確認しましょう！" };
    }

    const radius = 4;
    const refDilated = dilateMask(refNorm.mask, gridW, gridH, radius);
    const userDilated = dilateMask(userNorm.mask, gridW, gridH, radius);

    let refHit = 0;
    let userHit = 0;
    for (let i = 0; i < refNorm.mask.length; i++) {
      if (refNorm.mask[i] && userDilated[i]) refHit++;
      if (userNorm.mask[i] && refDilated[i]) userHit++;
    }

    const coverage = refHit / refNorm.ink;
    const precision = userHit / userNorm.ink;
    let f1 = coverage + precision > 0 ? (2 * coverage * precision) / (coverage + precision) : 0;

    const ratioDiff = Math.max(userNorm.aspect / refNorm.aspect, refNorm.aspect / userNorm.aspect);
    if (ratioDiff > 1.8) {
      f1 *= Math.max(0.55, 1.8 / ratioDiff);
    }

    const score = Math.min(100, Math.max(0, Math.round(f1 * 100)));
    const passThreshold = isWide ? 68 : 72;

    const notes = [];
    let strokePenalty = false;
    if (options.expectedStrokes && typeof options.drawnStrokes === "number") {
      const diff = options.drawnStrokes - options.expectedStrokes;
      if (diff === 0) {
        notes.push(`画数OK(${options.expectedStrokes}画)`);
      } else if (diff < 0) {
        notes.push(`画数が少なめ(${options.drawnStrokes}/${options.expectedStrokes}画)`);
        strokePenalty = true;
      } else {
        notes.push(`画数が多め(${options.drawnStrokes}/${options.expectedStrokes}画)`);
        strokePenalty = true;
      }
    }
    if (options.strokeList && options.strokeList.length > 0) {
      const rev = checkStrokeDirections(options.strokeList);
      if (rev > 0) {
        notes.push("書き順方向(左→右・上→下)に注意");
        strokePenalty = true;
      }
    }
    const noteText = notes.length ? ` ／ ${notes.join("・")}` : "";

    if (score >= passThreshold && !strokePenalty) {
      return {
        status: "ok",
        score,
        passed: true,
        message: `🎉 せいかい！（一致度 ${score}%${noteText}）`,
      };
    }
    if (score >= 52) {
      return {
        status: "close",
        score,
        passed: false,
        message: `👍 おしい！（一致度 ${score}%${noteText}）`,
      };
    }
    return {
      status: "retry",
      score,
      passed: false,
      message: `💪 もういちど！（一致度 ${score}%${noteText}）`,
    };
  }

  // Export for Node.js tests & browser globals
  if (typeof window !== "undefined") {
    window.getExpectedStrokes = getExpectedStrokes;
    window.evaluateHandwritingCanvas = evaluateHandwritingCanvas;
    window.evaluateStrokeOrder = evaluateStrokeOrder;
    window.loadStrokeOrderData = loadStrokeOrderData;
    window.getRefStrokes = getRefStrokes;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { evaluateStrokeOrder, getExpectedStrokes, getRefStrokes };
  }

  if (typeof document === "undefined") return;

  // ==================== WRITING PAD MODAL ====================
  let modalEl = null;
  let items = [];
  let idx = 0;
  let showGuide = true;
  let showStrokeNums = true;
  let answerRevealed = false;
  let strokes = [];
  let lastEvalResult = null;
  let currentStroke = null;
  let drawing = false;
  let speakCallback = null;
  let onPassCallback = null;
  let animFrameId = null;
  let isAnimating = false;

  function stopAnimation() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    isAnimating = false;
    if (modalEl) {
      const btn = modalEl.querySelector('[data-wp="animate"]');
      if (btn) btn.classList.remove("playing");
    }
  }

  function ensureModal() {
    if (modalEl) return;
    modalEl = document.createElement("div");
    modalEl.id = "writing-pad-modal";
    modalEl.className = "wp-modal hidden";
    modalEl.setAttribute("role", "dialog");
    modalEl.setAttribute("aria-modal", "true");
    modalEl.innerHTML = `
      <div class="wp-shell">
        <header class="wp-topbar">
          <button type="button" class="wp-top-btn" data-wp="close">← 戻る</button>
          <div class="wp-top-center">
            <span class="wp-counter" data-wp="counter">1 / 1</span>
            <span class="wp-top-title" data-wp="title"></span>
            <span class="wp-stroke-pill" data-wp="stroke-pill">0画</span>
          </div>
          <button type="button" class="wp-top-btn wp-guide-btn active" data-wp="guide">お手本 ON</button>
        </header>

        <div class="wp-banner">
          <div class="wp-banner-main">
            <span class="wp-banner-char" data-wp="banner-char"></span>
            <div class="wp-banner-info">
              <div class="wp-banner-sub" data-wp="banner-sub"></div>
              <div class="wp-banner-extra" data-wp="banner-extra"></div>
            </div>
          </div>
          <button type="button" class="wp-speak-btn" data-wp="speak" title="発音を聞く">🔊 きく</button>
        </div>

        <div class="wp-stage">
          <div class="wp-pad-wrap" data-wp="pad-wrap">
            <span class="wp-guide-char" data-wp="guide-char"></span>
            <canvas class="wp-guide-canvas" data-wp="guide-canvas" width="600" height="600"></canvas>
            <canvas class="wp-canvas" data-wp="canvas" width="600" height="600"></canvas>
          </div>
        </div>

        <div class="wp-result hidden" data-wp="result"></div>

        <footer class="wp-controls">
          <div class="wp-edit-row">
            <button type="button" class="wp-ctrl-btn anim" data-wp="animate" title="正しい書き順をアニメーションで見る">▶ 書き順</button>
            <button type="button" class="wp-ctrl-btn" data-wp="undo">↶ 戻す</button>
            <button type="button" class="wp-ctrl-btn danger" data-wp="clear">🗑️ けす</button>
            <button type="button" class="wp-ctrl-btn check" data-wp="check">✓ 答え合わせ</button>
          </div>
          <div class="wp-nav-row">
            <button type="button" class="wp-nav-btn" data-wp="prev">← 前へ</button>
            <button type="button" class="wp-nav-btn primary" data-wp="next">次へ →</button>
          </div>
        </footer>
      </div>
    `;
    document.body.appendChild(modalEl);

    const canvas = modalEl.querySelector('[data-wp="canvas"]');
    bindCanvas(canvas);

    modalEl.querySelector('[data-wp="close"]').addEventListener("click", closePad);
    modalEl.querySelector('[data-wp="guide"]').addEventListener("click", () => {
      stopAnimation();
      const it = items[idx];
      if (it && it.testMode) {
        answerRevealed = !answerRevealed;
        updateTestAnswerUI();
      } else {
        showGuide = !showGuide;
        updateGuideUI();
      }
    });
    modalEl.querySelector('[data-wp="speak"]').addEventListener("click", () => {
      const it = items[idx];
      if (it && speakCallback) speakCallback(it.speak || it.char);
    });
    modalEl.querySelector('[data-wp="animate"]').addEventListener("click", playStrokeOrderAnimation);
    modalEl.querySelector('[data-wp="undo"]').addEventListener("click", () => {
      stopAnimation();
      strokes.pop();
      lastEvalResult = null;
      hideResult();
      updateStrokePill();
      drawGuideOverlay();
      redrawCanvas(true);
    });
    modalEl.querySelector('[data-wp="clear"]').addEventListener("click", () => {
      stopAnimation();
      strokes = [];
      lastEvalResult = null;
      hideResult();
      updateStrokePill();
      drawGuideOverlay();
      redrawCanvas(true);
    });
    modalEl.querySelector('[data-wp="check"]').addEventListener("click", runPadCheck);
    modalEl.querySelector('[data-wp="prev"]').addEventListener("click", () => {
      if (idx > 0) {
        stopAnimation();
        idx--;
        strokes = [];
        lastEvalResult = null;
        answerRevealed = false;
        hideResult();
        renderCurrent();
      }
    });
    modalEl.querySelector('[data-wp="next"]').addEventListener("click", () => {
      if (idx < items.length - 1) {
        stopAnimation();
        idx++;
        strokes = [];
        lastEvalResult = null;
        answerRevealed = false;
        hideResult();
        renderCurrent();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (!modalEl || modalEl.classList.contains("hidden")) return;
      if (e.key === "Escape") closePad();
    });
  }

  function getItemExpectedStrokes(it) {
    if (!it) return null;
    const ref = !it.wide ? getRefStrokes(it.char) : null;
    if (ref) return ref.length;
    if (typeof it.strokes === "number" && it.strokes > 0) return it.strokes;
    return getExpectedStrokes(it.char);
  }

  function updateStrokePill() {
    if (!modalEl) return;
    const it = items[idx];
    const pill = modalEl.querySelector('[data-wp="stroke-pill"]');
    const expected = getItemExpectedStrokes(it);
    if (expected) {
      pill.textContent = `${strokes.length}/${expected}画`;
      pill.classList.toggle("exact", strokes.length === expected);
    } else {
      pill.textContent = `${strokes.length}画`;
      pill.classList.remove("exact");
    }
  }

  function hideResult() {
    if (!modalEl) return;
    const resEl = modalEl.querySelector('[data-wp="result"]');
    resEl.classList.add("hidden");
    resEl.className = "wp-result hidden";
    resEl.innerHTML = "";
    const guideEl = modalEl.querySelector('[data-wp="guide-char"]');
    guideEl.classList.remove("compare-ok", "compare-ng");
  }

  // ==================== KANJIVG GUIDE OVERLAY & ANIMATION ====================
  function traceSmoothCurve(ctx, pts, sx = 1, sy = 1) {
    if (!pts || pts.length === 0) return;
    const gx = (p) => (Array.isArray(p) ? p[0] : p.x) * sx;
    const gy = (p) => (Array.isArray(p) ? p[1] : p.y) * sy;
    ctx.beginPath();
    ctx.moveTo(gx(pts[0]), gy(pts[0]));
    if (pts.length === 2) {
      ctx.lineTo(gx(pts[1]), gy(pts[1]));
      return;
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (gx(pts[i]) + gx(pts[i + 1])) / 2;
      const yc = (gy(pts[i]) + gy(pts[i + 1])) / 2;
      ctx.quadraticCurveTo(gx(pts[i]), gy(pts[i]), xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(gx(last), gy(last));
  }

  function fitRefToCanvas(ref, w, h) {
    const rB = strokesBounds(ref);
    const span = Math.max(rB.w, rB.h, 350);
    // Fill ~85% of the writing square, centered nicely
    const fitScale = Math.min(1.42, 850 / span);
    const sx = w / 1000;
    const sy = h / 1000;
    return ref.map((st) =>
      st.map(([x, y]) => [
        (500 + (x - rB.cx) * fitScale) * sx,
        (500 + (y - rB.cy) * fitScale) * sy,
      ])
    );
  }

  function drawGuideOverlay(forceVisible = false, highlightWrong = false) {
    if (!modalEl) return;
    const guideCanvas = modalEl.querySelector('[data-wp="guide-canvas"]');
    const ctx = guideCanvas.getContext("2d");
    ctx.clearRect(0, 0, guideCanvas.width, guideCanvas.height);

    const it = items[idx];
    if (!it || it.wide) return;
    const ref = getRefStrokes(it.char);
    if (!ref) return;

    const visible = forceVisible || (it.testMode ? answerRevealed : showGuide);
    if (!visible) return;

    const w = guideCanvas.width;
    const h = guideCanvas.height;
    const scaledRef = fitRefToCanvas(ref, w, h);

    // Draw faint stroke guide lines
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const nextIdx = strokes.length < ref.length ? strokes.length : -1;

    scaledRef.forEach((st, i) => {
      traceSmoothCurve(ctx, st, 1, 1);

      if (highlightWrong) {
        ctx.strokeStyle = "rgba(37, 99, 235, 0.36)";
        ctx.lineWidth = 16;
        ctx.setLineDash([12, 8]);
      } else if (i === nextIdx && !lastEvalResult) {
        // Gently highlight the NEXT stroke to write!
        ctx.strokeStyle = "rgba(245, 158, 11, 0.48)";
        ctx.lineWidth = 22;
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.38)";
        ctx.lineWidth = 19;
        ctx.setLineDash([]);
      }
      ctx.stroke();

      // Draw direction arrowhead at end of next stroke
      if (!highlightWrong && i === nextIdx && !lastEvalResult && st.length >= 2) {
        const p1 = st[st.length - 2];
        const p2 = st[st.length - 1];
        const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
        const ax = p2[0];
        const ay = p2[1];
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(217, 119, 6, 0.82)";
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax - 19 * Math.cos(ang - 0.5), ay - 19 * Math.sin(ang - 0.5));
        ctx.lineTo(ax - 19 * Math.cos(ang + 0.5), ay - 19 * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    });

    // Draw stroke-order start numbers (1, 2, 3...) in light blue/amber
    ctx.setLineDash([]);
    ctx.font = 'bold 19px "Noto Sans JP", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    scaledRef.forEach((st, i) => {
      if (!st.length) return;
      const x = st[0][0];
      const y = st[0][1];
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      if (highlightWrong) {
        ctx.fillStyle = "rgba(37, 99, 235, 0.82)";
      } else if (i === nextIdx && !lastEvalResult) {
        ctx.fillStyle = "rgba(217, 119, 6, 0.94)";
      } else {
        ctx.fillStyle = "rgba(100, 116, 139, 0.58)";
      }
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(String(i + 1), x, y + 0.5);
    });
    ctx.restore();
  }

  function playStrokeOrderAnimation() {
    const it = items[idx];
    if (!it || it.wide) return;
    const ref = getRefStrokes(it.char);
    if (!ref || ref.length === 0) return;

    if (isAnimating) {
      stopAnimation();
      drawGuideOverlay();
      return;
    }

    stopAnimation();
    isAnimating = true;
    const animBtn = modalEl.querySelector('[data-wp="animate"]');
    if (animBtn) animBtn.classList.add("playing");

    const guideCanvas = modalEl.querySelector('[data-wp="guide-canvas"]');
    const ctx = guideCanvas.getContext("2d");
    const w = guideCanvas.width;
    const h = guideCanvas.height;
    const scaledRef = fitRefToCanvas(ref, w, h);

    const msPerStroke = 650;
    const pauseMs = 180;
    const slotMs = msPerStroke + pauseMs;
    const totalMs = scaledRef.length * slotMs;
    const startTime = performance.now();

    const step = (now) => {
      if (!isAnimating) return;
      const elapsed = now - startTime;
      const currentIdx = Math.min(scaledRef.length - 1, Math.floor(elapsed / slotMs));
      const inSlot = elapsed - currentIdx * slotMs;
      const progress = Math.min(1, inSlot / msPerStroke);

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Faint full template
      scaledRef.forEach((st) => {
        traceSmoothCurve(ctx, st, 1, 1);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
        ctx.lineWidth = 18;
        ctx.stroke();
      });

      // Completed strokes
      for (let i = 0; i < currentIdx; i++) {
        traceSmoothCurve(ctx, scaledRef[i], 1, 1);
        ctx.strokeStyle = "#1d5b79";
        ctx.lineWidth = 20;
        ctx.stroke();
      }

      // Active animating stroke
      const activeSt = scaledRef[currentIdx];
      const exactPos = progress * (activeSt.length - 1);
      const maxSeg = Math.floor(exactPos);
      const frac = exactPos - maxSeg;
      ctx.beginPath();
      ctx.moveTo(activeSt[0][0], activeSt[0][1]);
      for (let k = 1; k <= maxSeg; k++) {
        ctx.lineTo(activeSt[k][0], activeSt[k][1]);
      }
      let tipX = activeSt[maxSeg][0];
      let tipY = activeSt[maxSeg][1];
      if (maxSeg < activeSt.length - 1) {
        tipX = activeSt[maxSeg][0] + (activeSt[maxSeg + 1][0] - activeSt[maxSeg][0]) * frac;
        tipY = activeSt[maxSeg][1] + (activeSt[maxSeg + 1][1] - activeSt[maxSeg][1]) * frac;
        ctx.lineTo(tipX, tipY);
      }
      ctx.strokeStyle = "#e11d48";
      ctx.lineWidth = 22;
      ctx.stroke();

      // Moving brush dot
      ctx.beginPath();
      ctx.arc(tipX, tipY, 12, 0, Math.PI * 2);
      ctx.fillStyle = "#e11d48";
      ctx.fill();

      // Numbers for drawn strokes up to current
      ctx.font = 'bold 19px "Noto Sans JP", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i <= currentIdx; i++) {
        const p = scaledRef[i][0];
        ctx.beginPath();
        ctx.arc(p[0], p[1], 14, 0, Math.PI * 2);
        ctx.fillStyle = i === currentIdx ? "#e11d48" : "#1d5b79";
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillText(String(i + 1), p[0], p[1] + 0.5);
      }
      ctx.restore();

      if (elapsed < totalMs + 500) {
        animFrameId = requestAnimationFrame(step);
      } else {
        stopAnimation();
        drawGuideOverlay();
      }
    };

    animFrameId = requestAnimationFrame(step);
  }

  // ==================== CHECK & RESULT RENDERING ====================
  function renderResultBox(resEl, res) {
    resEl.className = `wp-result is-${res.status}`;
    if (res.status === "empty" || typeof res.orderOk !== "boolean") {
      resEl.textContent = res.message;
      return;
    }

    const badges = [
      `<span class="wp-badge ${res.charOk ? "ok" : "ng"}">${res.charOk ? "⭕" : "❌"} 文字の形</span>`,
      `<span class="wp-badge ${res.countOk ? "ok" : "ng"}">${res.countOk ? "⭕" : "❌"} 画数 ${res.drawnCount}/${res.expectedCount}画</span>`,
      `<span class="wp-badge ${res.orderOk ? "ok" : "ng"}">${res.orderOk ? "⭕" : "❌"} 書き順・向き</span>`,
    ].join("");

    const hintsHtml =
      res.hints && res.hints.length > 0
        ? `<div class="wp-result-hints">${res.hints.map((h) => `<span>・${h}</span>`).join("")}</div>`
        : "";

    resEl.innerHTML = `
      <div class="wp-result-title">${res.message}</div>
      <div class="wp-result-badges">${badges}</div>
      ${hintsHtml}
    `;
  }

  async function runPadCheck() {
    stopAnimation();
    const it = items[idx];
    if (!it) return;

    // Ensure KanjiVG stroke data is loaded before checking
    await loadStrokeOrderData();

    const canvas = modalEl.querySelector('[data-wp="canvas"]');
    redrawCanvas(false, null);
    const expected = getItemExpectedStrokes(it);
    const res = evaluateHandwritingCanvas(canvas, it.char, Boolean(it.wide), {
      expectedStrokes: it.wide ? null : expected,
      drawnStrokes: strokes.length,
      strokeList: strokes,
    });
    lastEvalResult = res;
    redrawCanvas(true, res);

    const resEl = modalEl.querySelector('[data-wp="result"]');
    const guideEl = modalEl.querySelector('[data-wp="guide-char"]');
    renderResultBox(resEl, res);

    if (res.status !== "empty") {
      if (it.testMode) {
        answerRevealed = true;
        updateTestAnswerUI();
      }
      // Show reference guide overlay when not passed so user immediately sees exact stroke order
      const hasRef = !it.wide && Boolean(getRefStrokes(it.char));
      if (hasRef) {
        guideEl.classList.add("hidden");
        drawGuideOverlay(true, !res.passed);
      } else {
        guideEl.classList.remove("hidden");
        guideEl.classList.toggle("compare-ok", Boolean(res.passed));
        guideEl.classList.toggle("compare-ng", !res.passed);
      }

      if (res.passed) {
        if (speakCallback) speakCallback(it.speak || it.char);
        if (onPassCallback) onPassCallback(idx, res.score);
      }
    }
  }

  function bindCanvas(canvas) {
    const getPt = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height,
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      stopAnimation();
      if (lastEvalResult) {
        lastEvalResult = null;
        hideResult();
      }
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      currentStroke = [getPt(e)];
      strokes.push(currentStroke);
      updateStrokePill();
      redrawCanvas(true, null);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing || !currentStroke) return;
      e.preventDefault();
      currentStroke.push(getPt(e));
      redrawCanvas(true, null);
    });

    const end = () => {
      if (!drawing) return;
      drawing = false;
      currentStroke = null;
      drawGuideOverlay();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  function strokeColorForEval(evalRes, i) {
    if (!evalRes || !evalRes.strokeResults || !evalRes.strokeResults[i]) {
      return { stroke: "#111827", badge: "rgba(29, 91, 121, 0.88)" };
    }
    const st = evalRes.strokeResults[i].status;
    if (st === "ok") return { stroke: "#15803d", badge: "#16a34a" };
    if (st === "wrong_order" || st === "reversed") return { stroke: "#b45309", badge: "#d97706" };
    return { stroke: "#b91c1c", badge: "#dc2626" };
  }

  function redrawCanvas(withNumbers = true, evalRes = lastEvalResult) {
    if (!modalEl) return;
    const canvas = modalEl.querySelector('[data-wp="canvas"]');
    const ctx = canvas.getContext("2d");
    const it = items[idx];
    const lineW = it && it.wide ? 13 : 18;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = lineW;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    strokes.forEach((stroke, i) => {
      if (stroke.length === 0) return;
      const palette = strokeColorForEval(evalRes, i);
      ctx.strokeStyle = palette.stroke;
      ctx.fillStyle = palette.stroke;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, lineW / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        traceSmoothCurve(ctx, stroke, 1, 1);
        ctx.stroke();
      }
    });

    if (withNumbers && showStrokeNums && !(it && it.wide)) {
      ctx.save();
      ctx.font = 'bold 20px "Noto Sans JP", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      strokes.forEach((st, i) => {
        if (!st.length) return;
        const p = st[0];
        const palette = strokeColorForEval(evalRes, i);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
        ctx.fillStyle = palette.badge;
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillText(String(i + 1), p.x, p.y + 1);
      });
      ctx.restore();
    }
  }

  function updateGuideUI() {
    const it = items[idx];
    const btn = modalEl.querySelector('[data-wp="guide"]');
    const guideChar = modalEl.querySelector('[data-wp="guide-char"]');
    btn.classList.toggle("active", showGuide);
    btn.textContent = showGuide ? "お手本 ON" : "お手本 OFF";

    const hasRef = it && !it.wide && Boolean(getRefStrokes(it.char));
    if (hasRef) {
      // Use crisp KanjiVG stroke-order guide canvas instead of flat font char
      guideChar.classList.add("hidden");
      drawGuideOverlay();
    } else {
      guideChar.classList.toggle("hidden", !showGuide);
      drawGuideOverlay();
    }
  }

  function updateTestAnswerUI() {
    const it = items[idx];
    const btn = modalEl.querySelector('[data-wp="guide"]');
    const guideChar = modalEl.querySelector('[data-wp="guide-char"]');
    const extraEl = modalEl.querySelector('[data-wp="banner-extra"]');
    btn.classList.toggle("active", answerRevealed);
    btn.textContent = answerRevealed ? "答えを隠す" : "答えを見る";
    const hasRef = it && !it.wide && Boolean(getRefStrokes(it.char));
    if (hasRef) {
      guideChar.classList.add("hidden");
      drawGuideOverlay();
    } else {
      guideChar.classList.toggle("hidden", !answerRevealed);
    }
    extraEl.textContent = answerRevealed
      ? `答え：${it.char}（${Array.from(it.char).length}もじ）`
      : `音声をきいて手で書いてみましょう（${Array.from(it.char).length}もじ）`;
  }

  function renderCurrent() {
    const it = items[idx];
    if (!it) return;
    const padWrap = modalEl.querySelector('[data-wp="pad-wrap"]');
    const canvas = modalEl.querySelector('[data-wp="canvas"]');
    const guideCanvas = modalEl.querySelector('[data-wp="guide-canvas"]');
    const animBtn = modalEl.querySelector('[data-wp="animate"]');
    const isWide = Boolean(it.wide);

    padWrap.classList.toggle("wide-pad", isWide);
    const targetW = isWide ? 900 : 600;
    const targetH = isWide ? 480 : 600;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      guideCanvas.width = targetW;
      guideCanvas.height = targetH;
    }

    const hasRef = !isWide && Boolean(getRefStrokes(it.char));
    if (animBtn) {
      animBtn.classList.toggle("hidden", !hasRef || Boolean(it.testMode));
    }

    modalEl.querySelector('[data-wp="counter"]').textContent = `${idx + 1} / ${items.length}`;
    modalEl.querySelector('[data-wp="title"]').textContent = it.testMode ? "聞き取りテスト" : `${it.char} の練習`;
    modalEl.querySelector('[data-wp="banner-char"]').textContent = it.testMode ? (it.icon || "🎧") : it.char;
    modalEl.querySelector('[data-wp="banner-sub"]').textContent = it.sub || "";
    modalEl.querySelector('[data-wp="banner-extra"]').textContent = it.extra || "";

    const guideEl = modalEl.querySelector('[data-wp="guide-char"]');
    guideEl.textContent = it.char;
    guideEl.classList.toggle("yoon", Boolean(it.isYoon || (!isWide && it.char.length > 1)));
    guideEl.classList.toggle("word-guide", isWide);

    modalEl.querySelector('[data-wp="prev"]').disabled = idx === 0;
    modalEl.querySelector('[data-wp="next"]').disabled = idx === items.length - 1;

    updateStrokePill();
    if (it.testMode) {
      updateTestAnswerUI();
    } else {
      updateGuideUI();
    }
    redrawCanvas(true, null);
  }

  function closePad() {
    stopAnimation();
    if (!modalEl) return;
    modalEl.classList.add("hidden");
    document.body.style.overflow = "";
  }

  window.openWritingPad = function (charItems, startIndex, speakFn, onPassFn) {
    if (!charItems || !charItems.length) return;
    ensureModal();
    items = charItems;
    idx = Math.min(Math.max(0, startIndex || 0), items.length - 1);
    speakCallback = speakFn || null;
    onPassCallback = onPassFn || null;
    strokes = [];
    lastEvalResult = null;
    answerRevealed = false;
    hideResult();
    renderCurrent();
    modalEl.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    // Re-render guide overlay once stroke data finishes loading if first open
    loadStrokeOrderData().then(() => {
      if (modalEl && !modalEl.classList.contains("hidden")) {
        renderCurrent();
      }
    });
  };
})();
