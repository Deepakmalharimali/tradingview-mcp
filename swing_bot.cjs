const { execSync } = require("child_process");

function run(cmd) {
  return JSON.parse(execSync(cmd).toString());
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ✅ Wait until TradingView chart is ready
async function waitForChartReady() {
  let attempts = 0;

  while (attempts < 12) { // ~24 seconds max
    try {
      const status = run("node src/cli/index.js status");

      if (status.chart_ready === true) {
        console.log("✅ Chart is ready!");
        return;
      }

      console.log("⏳ Waiting for chart to be ready...");
    } catch (err) {
      console.log("⚠️ Retrying status check...");
    }

    await sleep(2000);
    attempts++;
  }

  throw new Error("❌ Chart did not load in time");
}

(async () => {

  // 🔥 Wait properly instead of fixed delay
  await waitForChartReady();

  // Fetch data
  const ohlcv = run("node src/cli/index.js ohlcv");

  // Extract candles
  const closes = ohlcv.bars.map(b => b.close);
  const volumes = ohlcv.bars.map(b => b.volume);

  // ======================
  // Helpers
  // ======================

  function ema(data, period) {
    const k = 2 / (period + 1);
    let ema = data[0];
    return data.map(price => (ema = price * k + ema * (1 - k)));
  }

  function avg(arr) {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function rsi(data, period = 14) {
    let gains = 0, losses = 0;
    for (let i = data.length - period; i < data.length; i++) {
      const diff = data[i] - data[i - 1];
      if (diff > 0) gains += diff;
      else losses -= diff;
    }
    const rs = gains / (losses || 1);
    return 100 - (100 / (1 + rs));
  }

  // ======================
  // Indicators
  // ======================

  const ema20 = ema(closes, 20).at(-1);
  const ema50 = ema(closes, 50).at(-1);
  const currentPrice = closes.at(-1);
  const rsiVal = rsi(closes);

  // Breakout
  const recentHigh = Math.max(...closes.slice(-10));
  const breakout = currentPrice >= recentHigh;

  // Volume
  const avgVolume = avg(volumes.slice(-10));
  const volumeSpike = volumes.at(-1) > avgVolume;

  // ======================
  // 🎯 SCORING SYSTEM
  // ======================

  let score = 0;
  let reasons = [];

  // Trend (30 points)
  if (currentPrice > ema50) {
    score += 30;
    reasons.push("Uptrend");
  } else {
    reasons.push("Below EMA50");
  }

  // Short-term strength (20 points)
  if (currentPrice > ema20) {
    score += 20;
    reasons.push("Above EMA20");
  }

  // RSI (20 points)
  if (rsiVal >= 50 && rsiVal <= 65) {
    score += 20;
    reasons.push("Healthy RSI");
  } else if (rsiVal > 65 && rsiVal < 75) {
    score += 10;
    reasons.push("RSI slightly high");
  } else {
    reasons.push("Weak RSI");
  }

  // Breakout (20 points)
  if (breakout) {
    score += 20;
    reasons.push("Breakout");
  }

  // Volume (10 points)
  if (volumeSpike) {
    score += 10;
    reasons.push("Volume spike");
  }

  // ======================
  // 🎯 DECISION ENGINE
  // ======================

  let decision = "HOLD";

  if (score >= 70) {
    decision = "STRONG BUY";
  } else if (score >= 55) {
    decision = "BUY";
  } else if (score <= 30) {
    decision = "SELL";
  }

  // ======================
  // 🎯 OUTPUT
  // ======================

  console.log(JSON.stringify({
    price: currentPrice,
    ema20,
    ema50,
    rsi: rsiVal,
    breakout,
    volumeSpike,
    score,
    confidence: score,
    decision,
    reasons
  }, null, 2));

})();