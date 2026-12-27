/* ==================== LITHIUM AI + OFFLINE SMART PDF-TO-MOCK ENGINE ==================== */
const GEMINI_KEY_STORAGE = "lithium_gemini_api_key_v1";
const GEMINI_MODEL_STORAGE = "lithium_gemini_model_v1";
const GEMINI_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemini-3-flash-preview"
];

let lastParsedPdfMock = null;
let lastExtractedCleanText = "";
let lastExtractedFileTitle = "Mock Test";
let lastUploadedPdf = null;
const DEVANAGARI_RE = /[\u0900-\u097F]/;

/* ==================== MATH & LATEX HTML FORMATTER ==================== */
function formatMathHtml(raw) {
  let s = typeof escapeHtml === 'function'
    ? escapeHtml(raw)
    : String(raw ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  // Strip LaTeX math delimiters ($$...$$, \[...\], \(...\), and math $...$ while keeping prices like $50)
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, '$1')
       .replace(/\\\((.+?)\\\)/g, '$1')
       .replace(/\\\[([\s\S]+?)\\\]/g, '$1')
       .replace(/\$([^$\n]+?)\$/g, (full, inner) => {
         if (/^\s*\d[\d,.]*(?:\s|$)/.test(inner) && !/[\\^_=+\-*/()]/.test(inner)) return full;
         return inner.trim();
       });

  // Strip \text{...}, \mathrm{...}, \left, \right, spacing commands, and trig/log backslashes
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\(?:text|mathrm|mathbf|mathit|textbf|operatorname)\s*\{([^{}]*)\}/g, '$1');
  }
  s = s.replace(/\\(?:left|right|bigl?|bigr?|Bigl?|Bigr?)\s*([\(\)\[\]\{\}\|.]?)/g, (_, ch) => (ch === '.' ? '' : ch));
  s = s.replace(/\\(?:q?quad)\b/g, ' ').replace(/\\[,;:!]/g, ' ');
  s = s.replace(/\\(arc(?:sin|cos|tan)|sinh?|cosh?|tanh?|coth?|sec|csc|cosec|log|ln|lim|exp|max|min|deg)\b/g, '$1');

  const symMap = {
    '\\\\times': '×', '\\\\cdot': '·', '\\\\div': '÷',
    '\\\\pm': '±', '\\\\mp': '∓', '\\\\leq?': '≤', '\\\\geq?': '≥',
    '\\\\neq?': '≠', '\\\\approx': '≈', '\\\\equiv': '≡', '\\\\propto': '∝', '\\\\infty': '∞',
    '\\\\degree': '°', '\\\\circ': '°', '\\\\pi': 'π',
    '\\\\theta': 'θ', '\\\\alpha': 'α', '\\\\beta': 'β',
    '\\\\gamma': 'γ', '\\\\Delta': 'Δ', '\\\\delta': 'δ',
    '\\\\lambda': 'λ', '\\\\sigma': 'σ', '\\\\sum': '∑',
    '\\\\rightarrow': '→', '\\\\to': '→', '\\\\Rightarrow': '⇒', '\\\\implies': '⇒', '\\\\iff': '⇔',
    '\\\\therefore': '∴', '\\\\because': '∵', '\\\\angle': '∠', '\\\\triangle': '△',
    '\\\\perp': '⊥', '\\\\parallel': '∥', '\\\\cong': '≅', '\\\\sim': '∼',
    '\\\\in': '∈', '\\\\notin': '∉', '\\\\cup': '∪', '\\\\cap': '∩', '\\\\subset': '⊂',
    '\\\\forall': '∀', '\\\\exists': '∃', '\\\\cdots': '⋯', '\\\\ldots': '…', '\\\\dots': '…'
  };
  for (const [pat, rep] of Object.entries(symMap)) {
    s = s.replace(new RegExp(pat + '(?![A-Za-z])', 'g'), rep);
  }

  s = s.replace(/([A-Za-z0-9\)\]\u0370-\u03FF])\^\{([^{}]+)\}/g, '$1<sup>$2</sup>');
  s = s.replace(/([A-Za-z0-9\)\]\u0370-\u03FF])\^\(([^()]+)\)/g, '$1<sup>$2</sup>');
  s = s.replace(/([A-Za-z0-9\)\]\u0370-\u03FF])\^(-?[A-Za-z0-9]+)/g, '$1<sup>$2</sup>');
  s = s.replace(/([A-Za-z0-9\)\]\u0370-\u03FF])_\{([^{}]+)\}/g, '$1<sub>$2</sub>');
  s = s.replace(/([A-Za-z\u0370-\u03FF])_(\d+)/g, '$1<sub>$2</sub>');

  s = s.replace(/(?:\\sqrt\[(\d+)\]|cbrt)\s*(?:\{([^{}]+)\}|\(((?:[^()]|\([^()]*\))+)\))/gi,
    (_, n, b, p) => `<sup>${n || 3}</sup><span class="math-sqrt">&#8730;<span class="math-rad">${b || p}</span></span>`);
  s = s.replace(/(?:\\sqrt|sqrt)\s*(?:\{([^{}]+)\}|\(((?:[^()]|\([^()]*\))+)\))/gi,
    (_, b, p) => `<span class="math-sqrt">&#8730;<span class="math-rad">${b || p}</span></span>`);
  s = s.replace(/√\(((?:[^()]|\([^()]*\))+)\)/g, '<span class="math-sqrt">&#8730;<span class="math-rad">$1</span></span>');
  s = s.replace(/√(\d+|[A-Za-z\u0370-\u03FF])/g, '<span class="math-sqrt">&#8730;<span class="math-rad">$1</span></span>');

  // Multi-pass \frac so nested fractions like \frac{\frac{1}{cos A}}{\frac{sin A}{cos A}} render cleanly
  for (let pass = 0; pass < 5; pass++) {
    const next = s.replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,
      '<span class="math-frac"><span class="mf-num">$1</span><span class="mf-den">$2</span></span>');
    if (next === s) break;
    s = next;
  }

  return s;
}

/* ==================== LITHIUM AI CONFIG & KEY MANAGEMENT ==================== */
function getGeminiApiKey() {
  try { return (localStorage.getItem(GEMINI_KEY_STORAGE) || "").trim(); } catch { return ""; }
}
function getGeminiModelPref() {
  try { return localStorage.getItem(GEMINI_MODEL_STORAGE) || "auto"; } catch { return "auto"; }
}
function detectPdfAiProvider(key) {
  if (/^gsk_/i.test(key)) return "groq";
  if (/^sk-or-/i.test(key)) return "openrouter";
  return "google";
}
function initGeminiUi() {
  const key = getGeminiApiKey();
  const model = getGeminiModelPref();
  const keyInput = document.getElementById('geminiApiKeyInput');
  const modelSel = document.getElementById('geminiModelSelect');
  if (keyInput) keyInput.value = key;
  if (modelSel) modelSel.value = model;
  updateGeminiStatusPill();
  if (typeof syncAiKeyInputs === 'function') syncAiKeyInputs();
}
function updateGeminiStatusPill() {
  const pill = document.getElementById('geminiStatusPill');
  if (!pill) return;
  const key = getGeminiApiKey();
  if (key) {
    const prov = detectPdfAiProvider(key);
    if (prov === "groq") {
      pill.textContent = "Ready • LITHIUM Turbo";
    } else if (prov === "openrouter") {
      pill.textContent = "Ready • LITHIUM Cloud";
    } else {
      const model = getGeminiModelPref();
      const labelMap = {
        auto: 'LITHIUM Core Auto',
        'gemini-3.8-flash': 'LITHIUM 3.8 Pro-Speed',
        'gemini-3.6-flash': 'LITHIUM 3.6 Balanced',
        'gemini-3.5-flash-lite': 'LITHIUM 3.5 Lite',
        'gemini-3.1-flash-lite': 'LITHIUM 3.1 Compact'
      };
      pill.textContent = `Ready • ${labelMap[model] || 'LITHIUM Core'}`;
    }
    pill.className = "ai-status-pill online";
  } else {
    pill.textContent = "Offline Smart Mode (Add Free Key for Full AI)";
    pill.className = "ai-status-pill offline";
  }
}
function toggleGeminiSettings(forceState) {
  const panel = document.getElementById('geminiSettingsPanel');
  if (!panel) return;
  const show = forceState !== undefined ? forceState : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !show);
}
function toggleGeminiKeyVisibility() {
  const inp = document.getElementById('geminiApiKeyInput');
  if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
}
function saveGeminiKey() {
  const key = (document.getElementById('geminiApiKeyInput')?.value || "").trim();
  const model = document.getElementById('geminiModelSelect')?.value || "auto";
  const st = document.getElementById('geminiKeyTestStatus');
  if (!key) {
    if (st) { st.style.color = 'var(--red)'; st.textContent = "Please paste a valid API key first."; }
    return;
  }
  localStorage.setItem(GEMINI_KEY_STORAGE, key);
  localStorage.setItem(GEMINI_MODEL_STORAGE, model);
  updateGeminiStatusPill();
  if (typeof syncAiKeyInputs === 'function') syncAiKeyInputs();
  if (st) { st.style.color = 'var(--green)'; st.textContent = "✓ LITHIUM AI Core Key & Tier saved locally in this browser."; }
}
function clearGeminiKey() {
  localStorage.removeItem(GEMINI_KEY_STORAGE);
  const inp = document.getElementById('geminiApiKeyInput');
  if (inp) inp.value = "";
  updateGeminiStatusPill();
  if (typeof syncAiKeyInputs === 'function') syncAiKeyInputs();
  const st = document.getElementById('geminiKeyTestStatus');
  if (st) { st.style.color = 'var(--muted)'; st.textContent = "API Key removed. Switched to Offline Smart Mode."; }
}
async function testGeminiKey() {
  const key = (document.getElementById('geminiApiKeyInput')?.value || getGeminiApiKey()).trim();
  const st = document.getElementById('geminiKeyTestStatus');
  if (!key) { st.style.color = 'var(--red)'; st.textContent = "Enter an API Key first."; return; }
  st.style.color = 'var(--edu-navy)'; st.textContent = "Testing connection to LITHIUM AI Core...";
  try {
    const prov = detectPdfAiProvider(key);
    if (prov === "groq") {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: [{ role: "user", content: "Reply OK" }], max_tokens: 8 })
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d?.error?.message || `HTTP ${r.status}`); }
    } else if (prov === "openrouter") {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: "openrouter/free", messages: [{ role: "user", content: "Reply OK" }], max_tokens: 8 })
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d?.error?.message || `HTTP ${r.status}`); }
    } else {
      const pref = document.getElementById('geminiModelSelect')?.value || getGeminiModelPref();
      const candidates = pref !== 'auto'
        ? [pref, ...GEMINI_FALLBACK_MODELS.filter(m => m !== pref)]
        : [...GEMINI_FALLBACK_MODELS];
      let connected = false, lastErr = null, triedDynamic = false;

      for (let i = 0; i < candidates.length; i++) {
        const model = candidates[i];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply OK" }] }], generationConfig: { maxOutputTokens: 16 } })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) { connected = true; break; }
        const msg = data?.error?.message || `HTTP ${res.status}`;
        lastErr = new Error(msg);
        if (res.status === 401 || res.status === 403) throw lastErr;
        if ((res.status === 404 || res.status === 429) && !triedDynamic) {
          triedDynamic = true;
          try {
            const live = await discoverAvailableFlashModels(key);
            for (const lm of live) if (!candidates.includes(lm)) candidates.push(lm);
          } catch {}
        }
      }
      if (!connected) throw lastErr || new Error("No active LITHIUM Core tiers responded.");
    }

    localStorage.setItem(GEMINI_KEY_STORAGE, key);
    localStorage.setItem(GEMINI_MODEL_STORAGE, document.getElementById('geminiModelSelect')?.value || "auto");
    updateGeminiStatusPill();
    if (typeof syncAiKeyInputs === 'function') syncAiKeyInputs();
    st.style.color = 'var(--green)';
    st.textContent = "✓ Connected! LITHIUM AI Core is online and ready.";
  } catch (err) {
    st.style.color = 'var(--red)';
    st.textContent = "Connection failed: " + err.message;
  }
}

/* ==================== LITHIUM STRUCTURED API ENGINE ==================== */
const GEMINI_MOCK_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    category: { type: "STRING" },
    modeUsed: { type: "STRING" },
    passages: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { id: { type: "STRING" }, title: { type: "STRING" }, content: { type: "STRING" } },
        required: ["id", "title", "content"]
      }
    },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          section: { type: "STRING" }, passageId: { type: "STRING" }, blankNum: { type: "INTEGER" },
          text: { type: "STRING" }, optA: { type: "STRING" }, optB: { type: "STRING" },
          optC: { type: "STRING" }, optD: { type: "STRING" },
          answer: { type: "STRING", enum: ["A", "B", "C", "D"] }, explanation: { type: "STRING" }
        },
        required: ["section", "text", "optA", "optB", "optC", "optD", "answer", "explanation"]
      }
    }
  },
  required: ["title", "category", "questions"]
};

function uint8ToBase64(uint8) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < uint8.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function pdfFetchWithTimeout(url, options = {}, timeoutMs = 65000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("Request timed out.")), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function discoverAvailableFlashModels(apiKey) {
  const res = await pdfFetchWithTimeout("https://generativelanguage.googleapis.com/v1beta/models", {
    headers: { "x-goog-api-key": apiKey }
  }, 15000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  const models = (data.models || [])
    .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(id => /(flash|helium|hydrogen)/i.test(id) && !/(tts|live|audio|image|omni|robotics)/i.test(id));
  models.sort((a, b) => b.localeCompare(a));
  return models;
}

function buildGeminiGenerationConfig(model) {
  const isModern = /^gemini-[34]/i.test(model) || /^gemini-(helium|hydrogen|carbon|argon|neon)/i.test(model);
  const cfg = {
    maxOutputTokens: 32768,
    responseMimeType: "application/json",
    responseSchema: GEMINI_MOCK_SCHEMA
  };
  if (isModern) {
    cfg.thinkingConfig = { thinkingLevel: "LOW" };
  } else {
    cfg.temperature = 0.25;
  }
  return cfg;
}

async function callOpenAiCompatMockBuilder(apiKey, provider, parts) {
  const textParts = parts.filter(p => p.text).map(p => p.text).join("\n\n");
  const imgParts = parts.filter(p => p.inline_data?.mime_type?.startsWith("image/"));
  const schemaInstruction = `\n\nReturn ONLY a raw JSON object with this exact structure (no markdown fences):\n{"title":"Mock Title","category":"SSC Practice","passages":[],"questions":[{"section":"Topic","passageId":"","blankNum":0,"text":"Question?","optA":"...","optB":"...","optC":"...","optD":"...","answer":"A","explanation":"..."}]}`;
  const userContent = imgParts.length
    ? [...imgParts.map(im => ({ type: "image_url", image_url: { url: `data:${im.inline_data.mime_type};base64,${im.inline_data.data}` } })), { type: "text", text: textParts + schemaInstruction }]
    : textParts + schemaInstruction;

  const url = provider === "groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const model = provider === "groq"
    ? (imgParts.length ? "meta-llama/llama-4-scout-17b-16e-instruct" : "llama-3.3-70b-versatile")
    : "openrouter/free";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = location.origin;
    headers["X-Title"] = "LITHIUM";
  }

  const body = { model, messages: [{ role: "user", content: userContent }], max_tokens: 8192 };
  if (provider === "groq") body.response_format = { type: "json_object" };

  const res = await pdfFetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(body) }, 65000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  const rawText = data?.choices?.[0]?.message?.content || "";
  return { json: safeParseGeminiJson(rawText), model };
}

async function callGeminiWithFallback(apiKey, parts) {
  const provider = detectPdfAiProvider(apiKey);
  if (provider === "groq" || provider === "openrouter") {
    return callOpenAiCompatMockBuilder(apiKey, provider, parts);
  }

  const pref = getGeminiModelPref();
  const candidates = pref !== 'auto'
    ? [pref, ...GEMINI_FALLBACK_MODELS.filter(m => m !== pref)]
    : [...GEMINI_FALLBACK_MODELS];

  let lastErr = null, triedDynamic = false;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const payload = {
      contents: [{ role: "user", parts }],
      generationConfig: buildGeminiGenerationConfig(model)
    };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await pdfFetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(payload)
    }, 65000);
    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      const respParts = data?.candidates?.[0]?.content?.parts || [];
      const text = respParts.filter(p => !p.thought).map(p => p.text || "").join("");
      if (!text) {
        const finishReason = data?.candidates?.[0]?.finishReason;
        throw new Error(finishReason ? `LITHIUM AI returned empty output (${finishReason}).` : "LITHIUM AI returned an empty response.");
      }
      return { json: safeParseGeminiJson(text), model };
    }

    const msg = data?.error?.message || `HTTP ${res.status}`;
    lastErr = new Error(msg);

    if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(msg)) throw lastErr;
    if (res.status === 401 || res.status === 403) throw lastErr;

    if ((res.status === 404 || res.status === 429) && !triedDynamic) {
      triedDynamic = true;
      try {
        const live = await discoverAvailableFlashModels(apiKey);
        for (const lm of live) if (!candidates.includes(lm)) candidates.push(lm);
      } catch {}
    }
  }
  throw lastErr || new Error("LITHIUM AI Core failed to respond.");
}

function safeParseGeminiJson(raw) {
  let s = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const f = s.indexOf("{"), l = s.lastIndexOf("}");
  if (f > 0 && l > f) s = s.slice(f, l + 1);
  return JSON.parse(s);
}

function buildGeminiExtractionPrompt({ fileName, mode, targetCount, langMode, focusPrompt, pageRangeText, isBatch = false }) {
  const effectiveCount = targetCount > 0 ? targetCount : 25;
  const countRule = targetCount > 0
    ? (mode === 'extract'
        ? `TARGET COUNT: Extract EVERY valid question present in ${isBatch ? 'these pages' : 'this document'} (up to ${effectiveCount}). Do NOT stop early at 10 or 25 if more questions exist.`
        : `TARGET COUNT: You MUST output ALL ${effectiveCount} high-quality 4-option MCQs from ${isBatch ? 'these pages' : 'this material'}. Do NOT stop early at 10 or 25. If there are fewer pre-written MCQs in these pages, generate additional SSC-level MCQs strictly from the concepts, facts, or text in these pages so you deliver the full ${effectiveCount} questions.`)
    : `Extract or generate ALL high-yield questions present in ${isBatch ? 'these pages' : 'this material'} (do not stop early).`;

  const modeRule = mode === 'extract'
    ? `MODE = EXTRACT ONLY: Extract ONLY real exam/practice questions that appear in the document. Preserve their true intent, match any separate Answer Key or Solutions section, and ignore Telegram promos, watermarks, page footers, and ads. If an answer key or explanation is missing, solve the question accurately and write a concise explanation.`
    : mode === 'generate'
    ? `MODE = GENERATE MOCK FROM STUDY MATERIAL: Treat the document as study material, notes, facts, or an editorial. Create fresh, exam-relevant SSC CGL/CHSL/NTPC-level 4-option MCQs strictly grounded in this content with smart distractors and clear solutions. If the material is a long English reading passage/editorial, put the clean passage into 'passages' and link Reading Comprehension/Vocabulary/Tone questions via 'passageId'.`
    : `MODE = AUTO SMART: Inspect the material. Extract and clean every real MCQ or PYQ found in these pages (fixing broken wraps and matching/solving answer keys & explanations). If the pages contain study notes, one-liners, or fewer MCQs than requested, ALSO synthesize high-yield SSC-level 4-option MCQs strictly from the material (including RC passages in 'passages' if appropriate) to fulfill the target count.`;

  const langRule = langMode === 'en'
    ? `LANGUAGE: Output strictly in clean, natural English. Remove or cleanly translate any Hindi/Devanagari fragments so there is zero bilingual clutter.`
    : `LANGUAGE: Keep the original English/bilingual phrasing cleanly formatted without garbled characters.`;

  const focusRule = focusPrompt
    ? `USER FOCUS INSTRUCTION: ${focusPrompt}`
    : `Keep questions relevant to competitive exams (SSC CGL / CHSL / CPO / NTPC / Banking).`;

  return `You are LITHIUM AI, an expert competitive exam mock-test builder.
Document Title Hint: "${fileName}"${pageRangeText ? ` (${pageRangeText})` : ''}

${modeRule}
${countRule}
${langRule}
${focusRule}

STRICT QUALITY RULES:
1. Every question MUST have 4 distinct, non-empty options (optA, optB, optC, optD), a verified correct answer ("A", "B", "C", or "D"), and a concise explanation.
2. Never include Telegram links, page numbers, coaching advertisements, or broken fragments.
3. For math & science expressions, use clean Unicode notation (√3, x^2, ×, ÷, ≤, ≥, ≠, π, θ, °, ±) instead of raw LaTeX $ or \\frac.
4. For standalone questions (not tied to a passage), set passageId to "" and blankNum to 0.
5. Set 'section' accurately (e.g., "Quantitative Aptitude", "General Awareness", "Polity", "Reading Comprehension", "Vocabulary", "Grammar", "Reasoning").
6. Return ONLY JSON matching the requested schema.`;
}

function parsePageRange(rangeStr, maxPages) {
  const s = String(rangeStr || "").trim();
  if (!s || /^all$/i.test(s)) return { start: 1, end: maxPages, isSubset: false };
  const m = s.match(/^(\d+)\s*[-–to]+\s*(\d+)$/i) || s.match(/^(\d+)$/);
  if (!m) return { start: 1, end: maxPages, isSubset: false };
  let start = Math.max(1, parseInt(m[1], 10) || 1);
  let end = m[2] ? Math.min(maxPages, parseInt(m[2], 10) || maxPages) : start;
  if (end < start) [start, end] = [end, start];
  return { start, end, isSubset: start > 1 || end < maxPages };
}

async function renderPdfPagesAsJpegParts(pdf, startPage, endPage, maxImages = 8) {
  const parts = [];
  const limitEnd = Math.min(endPage, startPage + maxImages - 1);
  for (let p = startPage; p <= limitEnd; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const base64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    parts.push({ inline_data: { mime_type: "image/jpeg", data: base64 } });
  }
  return parts;
}

function normalizeGeminiMockObject(rawObj, fallbackTitle, batchPrefix = "") {
  const passages = Array.isArray(rawObj.passages)
    ? rawObj.passages.filter(p => p && p.content && p.content.trim().length > 30).map((p, idx) => ({
        origId: p.id || `p_ai_${idx + 1}`,
        id: `${batchPrefix}${p.id || `p_ai_${idx + 1}`}`,
        title: p.title || `Passage ${idx + 1}`,
        isHtml: false,
        content: p.content.trim()
      }))
    : [];

  const passageIdMap = new Map();
  passages.forEach(p => { passageIdMap.set(p.origId, p.id); delete p.origId; });

  const questions = (Array.isArray(rawObj.questions) ? rawObj.questions : [])
    .map(q => {
      const ans = ['A', 'B', 'C', 'D'].includes(String(q.answer).toUpperCase()) ? String(q.answer).toUpperCase() : 'A';
      const mappedPid = q.passageId && passageIdMap.has(q.passageId) ? passageIdMap.get(q.passageId) : "";
      const out = {
        section: String(q.section || "General Practice").trim(),
        passageId: mappedPid,
        text: String(q.text || "").trim(),
        options: {
          A: String(q.optA ?? q.options?.A ?? "").trim(),
          B: String(q.optB ?? q.options?.B ?? "").trim(),
          C: String(q.optC ?? q.options?.C ?? "").trim(),
          D: String(q.optD ?? q.options?.D ?? "").trim()
        },
        answer: ans,
        explanation: String(q.explanation || "Verified by LITHIUM AI.").trim(),
        _hasVerifiedAnswer: true
      };
      if (q.blankNum && Number(q.blankNum) > 0) out.blankNum = Number(q.blankNum);
      return out;
    })
    .filter(q => q.text.length >= 6 && ['A', 'B', 'C', 'D'].every(k => q.options[k].length > 0));

  return {
    id: `mock_ai_${Date.now()}`,
    isBuiltIn: false,
    title: String(rawObj.title || fallbackTitle || "LITHIUM AI Mock").trim(),
    category: String(rawObj.category || "LITHIUM AI Mock").trim(),
    durationMinutes: Math.max(5, Math.round(questions.length * 0.6)) || 15,
    posMarks: 2,
    negMarks: 0.5,
    passages,
    questions,
    _meta: { modeLabel: "LITHIUM AI Core", verifiedAnswers: questions.length, explanationsMatched: questions.filter(q => q.explanation.length > 5).length, usedAi: true }
  };
}

function setAiProgress(show, pct = 0) {
  const wrap = document.getElementById('geminiProgressWrap');
  const fill = document.getElementById('geminiProgressFill');
  if (!wrap || !fill) return;
  wrap.classList.toggle('hidden', !show);
  fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
}

/* ==================== BILINGUAL CLEANING & PDF.JS EXTRACTION ==================== */
function getPdfLangMode() { return document.getElementById('pdfLangMode')?.value || 'en'; }
function getTargetQuestionsInput(defaultVal = 0) {
  const rawVal = parseInt(document.getElementById('pdfAiTargetCount')?.value, 10);
  return Number.isNaN(rawVal) ? defaultVal : Math.max(0, rawVal);
}

function cleanBilingualLine(rawLine, langMode = 'en') {
  let line = String(rawLine || '').replace(/\s+/g, ' ').trim();
  if (!line) return '';
  if (langMode === 'all' || !DEVANAGARI_RE.test(line)) return line;

  if (/\s[\/|]\s/.test(line)) {
    const parts = line.split(/\s+[\/|]\s+/);
    const englishParts = parts.filter(part => {
      const h = (part.match(/[\u0900-\u097F]/g) || []).length;
      const l = (part.match(/[A-Za-z]/g) || []).length;
      return h === 0 || l > h * 2;
    });
    if (englishParts.length) line = englishParts.join(' / ').trim();
  }

  const stripped = line.replace(/[\u0900-\u097F।॥]+/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+([?.!,])/g, '$1').replace(/([?.!])\s*\1+/g, '$1').replace(/\s+/g, ' ').trim();
  if (!stripped || /^\(?[A-Da-d1-4]\)?[\.\):\-]?$/.test(stripped)) return '';

  const engWords = (stripped.match(/[A-Za-z]{2,}/g) || []).length, hasDigits = /\d/.test(stripped), isOptStart = /^\(?[A-Da-d1-4]\)?[\.\):]/.test(stripped);
  if (!isOptStart && engWords < 2 && !hasDigits) return '';
  if (!isOptStart && engWords === 1 && stripped.length < 8 && !hasDigits) return '';
  return stripped;
}

function readFileAsUint8Array(file) {
  return new Promise((resolve, reject) => {
    if (file.arrayBuffer) file.arrayBuffer().then(buf => resolve(new Uint8Array(buf))).catch(() => fallbackRead());
    else fallbackRead();
    function fallbackRead() {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = () => reject(new Error("Browser blocked reading this file. Try moving it to Downloads folder."));
      reader.readAsArrayBuffer(file);
    }
  });
}

async function loadPdfDocumentRobust(uint8) {
  if (typeof pdfjsLib === 'undefined') throw new Error("PDF engine not loaded. Connect to internet once to cache it, or use Paste Raw Text.");
  if (!String.fromCharCode(...uint8.slice(0, 5)).startsWith("%PDF")) throw new Error("Selected file does not appear to be a valid PDF.");
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    return await pdfjsLib.getDocument({ data: uint8.slice() }).promise;
  } catch {
    return await pdfjsLib.getDocument({ data: uint8.slice(), disableWorker: true }).promise;
  }
}

function groupPdfItemsIntoLines(items) {
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= 4) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  return lines.map(line => {
    line.items.sort((a, b) => a.x - b.x);
    return line.items.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
  });
}

async function extractPagesFromPdfBytes(pdfOrBytes, langMode = getPdfLangMode(), pageRangeStr = "") {
  const pdf = (pdfOrBytes && typeof pdfOrBytes.getPage === 'function')
    ? pdfOrBytes
    : await loadPdfDocumentRobust(pdfOrBytes);
  const { start, end } = parsePageRange(pageRangeStr, pdf.numPages);
  const pages = [];

  for (let p = start; p <= end; p++) {
    const page = await pdf.getPage(p);
    const pageWidth = page.getViewport({ scale: 1 }).width || 600;
    const content = await page.getTextContent();
    const items = content.items.filter(it => it.str && it.str.trim().length > 0).map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || (it.str.length * 4) }));
    const mid = pageWidth * 0.5;
    const leftItems = items.filter(it => (it.x + it.w) <= mid + 10);
    const rightItems = items.filter(it => it.x >= mid - 10);
    const crossingItems = items.filter(it => it.x < mid - 14 && (it.x + it.w) > mid + 14);
    const isTwoColumn = leftItems.length >= 12 && rightItems.length >= 12 && crossingItems.length <= Math.max(4, items.length * 0.06);
    const rawLines = isTwoColumn ? [...groupPdfItemsIntoLines(leftItems), ...groupPdfItemsIntoLines(rightItems)] : groupPdfItemsIntoLines(items);

    const pageLines = [];
    for (let rawLine of rawLines) {
      rawLine = cleanBilingualLine(rawLine, langMode);
      if (!rawLine || isHeaderFooterNoise(rawLine)) continue;
      for (const sl of splitInlineOptions(rawLine)) {
        const cleaned = cleanBilingualLine(sl, langMode);
        if (cleaned && !isHeaderFooterNoise(cleaned)) pageLines.push(cleaned);
      }
    }
    pages.push({ pageNum: p, lines: pageLines, text: pageLines.join('\n') });
  }
  return { pdf, pages, start, end };
}

async function extractTextFromPdfBytes(pdfOrBytes, langMode = getPdfLangMode(), pageRangeStr = "") {
  const { pages } = await extractPagesFromPdfBytes(pdfOrBytes, langMode, pageRangeStr);
  const allCleanLines = [];
  for (const p of pages) {
    allCleanLines.push(...p.lines, '__PAGE_BREAK__');
  }
  return allCleanLines;
}

function splitInlineOptions(line) {
  const work = line
    .replace(/\s+(?=(?:Ans(?:wer)?|Correct\s*Ans(?:wer)?|Sol(?:ution)?|Exp(?:lanation)?)\s*[:\.\-])/gi, '\n')
    .replace(/([\.\?\!\)])\s+(\d{1,4}(?:[\.\)])?\s+[A-Z])/g, '$1\n$2')
    .replace(/([\.\?\!\)])\s+(Q(?:ues)?\.?\s*\d+[\.\):\-]?\s+[A-Z])/gi, '$1\n$2');
  const out = [];
  for (const seg of work.split('\n')) {
    const s = seg.trim(); if (!s) continue;
    const letterMarkers = s.match(/(?:^|\s)(?:\([A-Da-d]\)|[A-Da-d][\.\)])\s+/g);
    if (letterMarkers && letterMarkers.length >= 2) { out.push(...s.split(/\s+(?=(?:\([A-Da-d]\)|[A-Da-d][\.\)])\s+)/).map(x => x.trim()).filter(Boolean)); continue; }
    if (!/_{2,}/.test(s)) {
      const numMarkers = s.match(/(?:^|\s)\([1-4]\)\s+/g) || s.match(/(?:^|\s)[1-4]\)\s+/g);
      if (numMarkers && numMarkers.length >= 2) { out.push(...s.split(/\s+(?=(?:\([1-4]\)|[1-4]\))\s+)/).map(x => x.trim()).filter(Boolean)); continue; }
    }
    out.push(s);
  }
  return out;
}

function isHeaderFooterNoise(line) {
  if (!line) return true;
  return /JOIN TELEGRAM CHANNEL/i.test(line) || /Join us on Telegram/i.test(line) || /t\.me\/[a-zA-Z0-9_]+/i.test(line) || /englishmadhyam\.in/i.test(line)
    || /LITHIUM\s+SSC\s+CBT\s+Portal/i.test(line) || /^(?:Page|Pg\.?)\s*\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line) || /Red\/blue coloring of words/i.test(line)
    || /^https?:\/\/\S+$/i.test(line) || /^www\.\S+$/i.test(line) || /^(?:Follow us|Subscribe|Download App|Copyright|All Rights Reserved)\b/i.test(line);
}
function stripExportedSectionTag(text) { return String(text || '').replace(/^(?:\[[^\]]{2,40}\]\s*)+/g, '').trim(); }
function isNextQuestionBoundary(ln) {
  return /^(?:Q(?:ues)?\.?\s*\d*[\.\):\-]\s+|\d{1,4}[\.\)]\s+|\d{1,4}\s+[A-Z])/.test(ln)
    || /\b(?:RRB\s+NTPC|RRB\s+JE|RRB\s+Group|SSC\s+CGL|SSC\s+CHSL|SSC\s+MTS|SSC\s+CPO|CBT\s*[-–]\s*[I12]|Shift\s*[-–]?\s*\d)\b/i.test(ln);
}

/* ==================== OFFLINE STRUCTURED + SMART NOTES PARSER ==================== */
function parseMockFromLines(rawLines, fileName = "Imported PDF Mock") {
  const lines = rawLines.slice();
  let pracIdx = lines.findIndex(l => /Practice Exercise/i.test(l) && !/\[Practice Exercise\]/i.test(l));
  if (pracIdx === -1) pracIdx = lines.findIndex((l, i) => /^(?:Q\.?\s*)?1[\.\)]?\s+/.test(l) && lines.slice(i, i + 25).some(x => /^(?:\([A-Da-d]\)|[A-Da-d][\.\)])\s*/.test(x)));
  if (pracIdx === -1) pracIdx = 0;

  const ansIdx = lines.findIndex((l, i) => i > pracIdx && /^(?:Answers?|Answer\s*Key)\s*:?$/i.test(l.trim()));
  const expIdx = lines.findIndex((l, i) => i > pracIdx && /^(?:Explanations?|Solutions?)\s*:?$/i.test(l.trim()));
  const pracEnd = ansIdx !== -1 ? ansIdx : (expIdx !== -1 ? expIdx : lines.length);

  const passages = [];
  let detectedTitle = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  if (pracIdx > 2) {
    const preLines = [];
    for (let i = 0; i < pracIdx; i++) {
      const l = lines[i]; if (l === '__PAGE_BREAK__') continue;
      if (/^(Vocabulary|Summary of the Editorial)\b/i.test(l)) break;
      preLines.push(l.replace(/\[Practice Exercise\]/gi, '').trim());
    }
    const cleanedPre = preLines.filter(Boolean);
    if (cleanedPre.length >= 4) {
      const possibleTitle = cleanedPre[0].length < 110 ? cleanedPre.shift() : detectedTitle;
      if (possibleTitle.length > 4 && possibleTitle.length < 110) detectedTitle = possibleTitle;
      const paraBody = cleanedPre.join(' ').replace(/\s+/g, ' ').trim();
      if (paraBody.length > 200) passages.push({ id: "p_editorial", title: `Reading Passage — ${possibleTitle}`, isHtml: false, content: formatSentencesIntoParagraphs(paraBody) });
    }
  }

  const answerKey = {};
  if (ansIdx !== -1) {
    const ansBlob = lines.slice(ansIdx + 1, expIdx !== -1 ? expIdx : lines.length).filter(l => l !== '__PAGE_BREAK__').join(' ');
    const ansRegex = /\b(\d{1,3})\s*[\.\):\-]\s*\(?([A-Da-d1-4])\)?\b/g; let match;
    while ((match = ansRegex.exec(ansBlob)) !== null) {
      const v = match[2].toUpperCase();
      answerKey[Number(match[1])] = ({ '1':'A','2':'B','3':'C','4':'D' }[v] || v);
    }
  }

  const expMap = {};
  if (expIdx !== -1) {
    let curExpNum = null, expectedExpNum = 1, buf = [];
    for (let i = expIdx + 1; i < lines.length; i++) {
      const l = lines[i]; if (l === '__PAGE_BREAK__') continue;
      const m = l.match(/^(\d{1,3})\s*[\.\)]\s*([A-Da-d])[\)\.\:]\s*(.*)$/);
      const mPlain = !m ? l.match(/^(\d{1,3})\s*[\.\)]\s+(.*)$/) : null;
      const cNum = m ? Number(m[1]) : (mPlain ? Number(mPlain[1]) : null);
      if (cNum !== null && (cNum === expectedExpNum || (curExpNum === null && cNum >= 1))) {
        if (curExpNum !== null) expMap[curExpNum] = buf.join('\n').trim();
        curExpNum = cNum; expectedExpNum = cNum + 1;
        if (m && !answerKey[curExpNum]) answerKey[curExpNum] = m[2].toUpperCase();
        buf = [m ? m[3] : mPlain[2]];
      } else if (curExpNum !== null) buf.push(l);
    }
    if (curExpNum !== null) expMap[curExpNum] = buf.join('\n').trim();
  }

  const pracLines = lines.slice(pracIdx, pracEnd).filter(l => l !== '__PAGE_BREAK__');
  const allCleanLines = lines.filter(l => l !== '__PAGE_BREAK__');

  let modeLabel = "Structured MCQs";
  let questions = extractQuestionsPass(pracLines, passages, answerKey, expMap, true);
  if (questions.length < 3) {
    const flexQs = extractQuestionsPass(pracLines, passages, answerKey, expMap, false);
    if (flexQs.length > questions.length) { questions = flexQs; modeLabel = "Flexible Numbered MCQs"; }
  }
  const anchorQs = extractMcqsByOptionAnchors(allCleanLines, answerKey, expMap);
  if (anchorQs.length > questions.length) { questions = anchorQs; modeLabel = "PYQ / Unstructured MCQ Extraction"; }

  questions = deduplicateAndScoreQuestions(questions);
  return {
    id: `mock_pdf_${Date.now()}`, isBuiltIn: false, title: detectedTitle, category: "PDF Auto-Converted",
    durationMinutes: Math.max(5, Math.round(questions.length * 0.6)) || 15, posMarks: 2, negMarks: 0.5, passages, questions,
    _meta: { modeLabel, verifiedAnswers: questions.filter(q => q._hasVerifiedAnswer).length, explanationsMatched: questions.filter(q => q.explanation && !/^No explanation/i.test(q.explanation)).length, usedAi: false }
  };
}

function parseOfflineSmartMock(cleanLines, fileName = "Notes Mock", targetCount = 25) {
  const title = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || "Offline Smart Mock";
  const pairs = [];
  for (let i = 0; i < cleanLines.length; i++) {
    const ln = cleanLines[i];
    const qaInline = ln.match(/^(?:\d+[\.\)]\s*)?(.{12,180}\?)\s*(?:Ans(?:wer)?|[-–—:])\s*(.{2,80})$/i);
    if (qaInline) { pairs.push({ q: qaInline[1].trim(), a: qaInline[2].trim(), exp: ln }); continue; }
    const qLine = ln.match(/^(?:Q(?:ues)?\.?\s*\d*[\.\):\-]\s*|(?:\d{1,3})[\.\)]\s+)(.{12,200}\?)$/i);
    if (qLine && i + 1 < cleanLines.length) {
      const nxt = cleanLines[i + 1].match(/^(?:Ans(?:wer)?|Key)\s*[:\.\-]\s*(.{2,90})$/i);
      if (nxt) { pairs.push({ q: qLine[1].trim(), a: nxt[1].trim(), exp: `${qLine[1].trim()} -> ${nxt[1].trim()}` }); i++; continue; }
    }
    const dashFact = ln.match(/^(?:\d+[\.\)]\s*)?([A-Za-z0-9 ,()'’-]{4,80})\s+(?:—|–|->|:)\s+([A-Za-z0-9 ,()'’-]{3,70})$/);
    if (dashFact && !/^(page|note|chapter|unit|figure|table)/i.test(dashFact[1])) {
      pairs.push({ q: `Which of the following correctly matches "${dashFact[1].trim()}"?`, a: dashFact[2].trim(), exp: ln });
    }
  }

  let modeLabel = "Offline Q&A / One-Liner Quiz";
  if (pairs.length < 4) {
    modeLabel = "Offline Smart Notes Quiz";
    const blob = cleanLines.join(' ').replace(/\s+/g, ' ');
    const sentences = blob.match(/[^.!?]{25,220}[.!?]/g) || [];
    for (const s of sentences) {
      const cleanS = s.trim();
      if (/^(?:see |note:|figure|table|copyright|http)/i.test(cleanS)) continue;
      const numMatch = cleanS.match(/\b((?:1[0-9]{3}|20[0-2][0-9])|\d+(?:\.\d+)?%|\d+\s*(?:years?|articles?|schedules?|days?|km|m|kg))\b/i);
      const defMatch = cleanS.match(/\b(?:is called|known as|written by|founded by|invented by|located in|capital of\s+[A-Z][a-z]+ is)\s+([A-Z][A-Za-z0-9 -]{2,32})/i);
      const target = defMatch ? defMatch[1].trim() : (numMatch ? numMatch[1].trim() : null);
      if (target && cleanS.includes(target)) pairs.push({ q: `Fill in the blank based on the study material:\n${cleanS.replace(target, "________")}`, a: target, exp: cleanS });
    }
  }
  if (pairs.length < 4) return null;

  const limit = targetCount > 0 ? Math.min(targetCount, pairs.length) : Math.min(60, pairs.length);
  const poolAnswers = Array.from(new Set(pairs.map(p => p.a)));
  const questions = [];
  for (let i = 0; i < limit; i++) {
    const item = pairs[i];
    let distractors = poolAnswers.filter(a => a.toLowerCase() !== item.a.toLowerCase());
    for (let j = distractors.length - 1; j > 0; j--) { const k = Math.floor(Math.random() * (j + 1)); [distractors[j], distractors[k]] = [distractors[k], distractors[j]]; }
    distractors = distractors.slice(0, 3);
    while (distractors.length < 3) {
      if (/^\d+$/.test(item.a)) distractors.push(String(Math.max(1, parseInt(item.a, 10) + (distractors.length + 1) * (Math.random() > 0.5 ? 2 : -1))));
      else distractors.push(`None of the above (${distractors.length + 1})`);
    }
    const keys = ['A', 'B', 'C', 'D'], correctIdx = Math.floor(Math.random() * 4), opts = {};
    let dIdx = 0;
    keys.forEach((k, idx) => { opts[k] = idx === correctIdx ? item.a : distractors[dIdx++]; });
    questions.push({ section: inferQuestionSection(item.q), text: item.q, options: opts, answer: keys[correctIdx], explanation: item.exp, _hasVerifiedAnswer: true, _qualityScore: 8, _origOrder: i });
  }
  return {
    id: `mock_smart_${Date.now()}`, isBuiltIn: false, title, category: "Offline Smart Mock",
    durationMinutes: Math.max(5, Math.round(questions.length * 0.6)) || 15, posMarks: 2, negMarks: 0.5, passages: [], questions,
    _meta: { modeLabel, verifiedAnswers: questions.length, explanationsMatched: questions.length, usedAi: false }
  };
}

function extractQuestionsPass(pracLines, passages, answerKey, expMap, strictSequential) {
  const questions = [];
  let expectedQ = 1, state = 'SEEK_Q', curQ = null, curOptKey = null, betweenBuffer = [], activeMidPassageId = null;

  function finalizeCurrentQuestion() {
    if (!curQ) return;
    curQ.text = stripExportedSectionTag(curQ.stemLines.join('\n').trim());
    ['A','B','C','D'].forEach(k => curQ.options[k] = (curQ.options[k] || '').trim());
    const num = curQ.num, matchedAns = answerKey[num] || curQ.inlineAnswer || null;
    curQ.answer = matchedAns || 'A'; curQ._hasVerifiedAnswer = !!matchedAns;
    curQ.explanation = curQ.inlineExp || expMap[num] || 'No explanation found in PDF.';
    curQ.section = inferQuestionSection(curQ.text);
    if (curQ.linkedPassageId) { curQ.passageId = curQ.linkedPassageId; const bm = curQ.text.match(/\((\d+)\)/); if (bm) curQ.blankNum = Number(bm[1]); }
    else if (passages.some(p => p.id === 'p_editorial') && (num <= 5 || /\b(passage|paragraph|author|tone)\b/i.test(curQ.text))) curQ.passageId = 'p_editorial';
    delete curQ.stemLines; delete curQ.linkedPassageId; delete curQ.num; delete curQ.inlineAnswer; delete curQ.inlineExp;
    const all4 = ['A','B','C','D'].every(k => curQ.options[k].length > 0 && curQ.options[k].length <= 240);
    if (curQ.text.length >= 8 && all4) questions.push(curQ);
    curQ = null; curOptKey = null;
  }

  for (let i = 0; i < pracLines.length; i++) {
    const line = pracLines[i];
    if (/^Practice Exercise/i.test(line) && expectedQ === 1 && state === 'SEEK_Q') continue;
    const qm = line.match(/^(?:Q(?:ues)?\.?\s*[-:]?\s*)?(\d{1,4})\s*[\.\)]\s*(.*)$/i) || line.match(/^(\d{1,4})\s+([A-Z].{8,})$/);
    const qNum = qm ? Number(qm[1]) : null;
    const numberMatches = strictSequential ? (qNum === expectedQ) : (qNum !== null && qNum >= 1 && qNum <= 500);
    const isNextQ = qm && numberMatches && (state === 'SEEK_Q' || (state === 'IN_OPT' && curOptKey === 'D'));

    if (isNextQ) {
      if (curQ) finalizeCurrentQuestion();
      const bt = betweenBuffer.join(' ').replace(/\s+/g, ' ').trim();
      if (bt.length > 140) {
        const pId = `p_mid_${qNum}`;
        const cm = bt.replace(/^Directions?:.*?(?:context of the passage\.|passage\.)\s*/i, '').trim() || bt;
        const wb = cm.replace(/\((\d+)\)\s*_{2,}/g, (_, n) => `{{B${n}:(${n}) ___}}`).replace(/\((\d+)\)\s+([a-zA-Z]+)/g, (_, n, w) => `{{B${n}:(${n}) ${w}}}`);
        if (!passages.some(p => p.id === pId)) passages.push({ id: pId, title: `Passage (from Q${qNum} onwards)`, isHtml: false, content: formatSentencesIntoParagraphs(wb) });
        activeMidPassageId = pId;
      }
      betweenBuffer = [];
      curQ = { num: qNum, stemLines: [stripExportedSectionTag(qm[2].replace(/\[Editorial page\]/gi, '').trim())], options: { A: '', B: '', C: '', D: '' }, linkedPassageId: activeMidPassageId };
      expectedQ = qNum + 1; state = 'IN_STEM'; curOptKey = null; continue;
    }

    if (state === 'IN_STEM' || state === 'IN_OPT') {
      const om = line.match(/^([A-Da-d])[\.\)]\s*(.+)$/) || line.match(/^\(([A-Da-d])\)\s*(.+)$/);
      if (om) {
        const key = om[1].toUpperCase();
        if ((state === 'IN_STEM' && key === 'A') || (state === 'IN_OPT' && ((key === 'B' && curOptKey === 'A') || (key === 'C' && curOptKey === 'B') || (key === 'D' && curOptKey === 'C')))) {
          state = 'IN_OPT'; curOptKey = key; curQ.options[key] = om[2].trim(); continue;
        }
      }
      const inlineAns = line.match(/^(?:Ans(?:wer)?|Correct(?:\s*Ans(?:wer)?)?|Key)\s*[:\.\-]\s*\(?([A-Da-d1-4])\)?(?:\s+(.*))?$/i);
      if (inlineAns && curQ) { const v = inlineAns[1].toUpperCase(); curQ.inlineAnswer = ({ '1':'A','2':'B','3':'C','4':'D' }[v] || v); if (inlineAns[2]) curQ.inlineExp = inlineAns[2].trim(); continue; }
      const inlineSol = line.match(/^(?:Sol(?:ution)?|Exp(?:lanation)?|Hint)\s*[:\.\-]\s*(.+)$/i);
      if (inlineSol && curQ && state === 'IN_OPT' && curOptKey === 'D') { curQ.inlineExp = (curQ.inlineExp ? curQ.inlineExp + ' ' : '') + inlineSol[1].trim(); continue; }
    }
    if (state === 'IN_OPT' && curOptKey === 'D' && (/^Directions?:/i.test(line) || /\?$/.test(line) || isNextQuestionBoundary(line) || line.length > 95)) { finalizeCurrentQuestion(); state = 'SEEK_Q'; betweenBuffer.push(line); continue; }
    if (state === 'IN_STEM') curQ.stemLines.push(stripExportedSectionTag(line));
    else if (state === 'IN_OPT' && curOptKey) curQ.options[curOptKey] += (curQ.options[curOptKey] ? ' ' : '') + line;
    else betweenBuffer.push(line);
  }
  if (curQ) finalizeCurrentQuestion();
  return questions;
}

function matchOptionMarker(line) {
  let m = line.match(/^\(?([A-Da-d])\)?[\.\):]\s*(.+)$/);
  if (m && m[2].trim()) return { kind: 'alpha', key: m[1].toUpperCase(), text: m[2].trim() };
  m = line.match(/^\(([1-4])\)\s*(.+)$/) || line.match(/^([1-4])\)\s*(.+)$/);
  if (m && m[2].trim() && !/_{2,}/.test(line) && m[2].length <= 150 && !/\?$/.test(m[2].trim())) return { kind: 'num', key: ({ '1':'A','2':'B','3':'C','4':'D' }[m[1]]), text: m[2].trim() };
  return null;
}

function extractMcqsByOptionAnchors(lines, answerKey, expMap) {
  const questions = [];
  let i = 0;
  while (i < lines.length) {
    const firstOpt = matchOptionMarker(lines[i]);
    if (!firstOpt || firstOpt.key !== 'A') { i++; continue; }
    const kind = firstOpt.kind, opts = { A: firstOpt.text, B: '', C: '', D: '' }, expectedOrder = ['B', 'C', 'D'];
    let ordIdx = 0, curKey = 'A', j = i + 1, validBlock = true;
    while (j < lines.length && j <= i + 16) {
      const ln = lines[j];
      if (/^(?:Ans(?:wer)?|Sol(?:ution)?|Exp(?:lanation)?|Hint|Key)\s*[:\.\-]/i.test(ln)) break;
      const om = matchOptionMarker(ln);
      if (om && om.kind === kind && ordIdx < 3 && om.key === expectedOrder[ordIdx]) { curKey = om.key; opts[curKey] = om.text; ordIdx++; j++; continue; }
      if (om && om.key === 'A') { validBlock = false; break; }
      if (curKey === 'D' && (isNextQuestionBoundary(ln) || /\?/.test(ln) || (/[\.\)]$/.test(opts.D) && /^[A-Z0-9]/.test(ln)))) break;
      if (ln.length < 110 && !/\?/.test(ln)) { opts[curKey] += (opts[curKey] ? ' ' : '') + ln; j++; } else break;
    }
    const optVals = ['A','B','C','D'].map(k => opts[k].trim());
    if (!validBlock || ordIdx < 3 || optVals.some(v => !v || v.length > 220) || new Set(optVals.map(v => v.toLowerCase())).size < 4) { i++; continue; }

    const stemParts = []; let detectedNum = null;
    for (let back = i - 1; back >= Math.max(0, i - 5); back--) {
      const prev = stripExportedSectionTag(lines[back]);
      if (!prev || matchOptionMarker(prev)) break;
      if (/^(?:Ans(?:wer)?|Correct|Sol(?:ution)?|Exp(?:lanation)?|Hint|Directions?|Chapter|Unit|Page)\b/i.test(prev)) break;
      if (prev.length > 280 && stemParts.length > 0) break;
      const numMatch = prev.match(/^(?:Q(?:ues)?\.?\s*[-:]?\s*)?(\d{1,4})\s*[\.\):\-]?\s+([A-Z“"'(].*)$/i);
      const unnumQMatch = !numMatch ? prev.match(/^(?:Q(?:ues)?\.?\s*[:\.\-]?)\s+(.+)$/i) : null;
      if (numMatch) { detectedNum = Number(numMatch[1]); stemParts.unshift(stripExportedSectionTag(numMatch[2])); break; }
      else if (unnumQMatch) { stemParts.unshift(stripExportedSectionTag(unnumQMatch[1])); break; }
      else { stemParts.unshift(prev); if (/[?:]$/.test(prev) && prev.length > 18) break; }
    }
    const stem = stripExportedSectionTag(stemParts.join(' ').replace(/\s+/g, ' ').trim());
    const looksLikeQuestion = /\?|____|=|\b(?:select|identify|choose|find|what|which|who|whom|whose|when|where|why|how|calculate|simplify|solve|rearrange|antonym|synonym|opposite|idiom|error|passive|indirect|substitute|fill|odd\s+one)\b/i.test(stem) || detectedNum !== null;
    if (stem.length < 8 || !looksLikeQuestion) { i = j; continue; }

    let inlineAns = null, expParts = [], k = j;
    while (k < lines.length && k < j + 5) {
      const after = lines[k];
      if (matchOptionMarker(after) || isNextQuestionBoundary(after)) break;
      const am = after.match(/^(?:Ans(?:wer)?|Correct(?:\s*Ans(?:wer)?)?|Key)\s*[:\.\-]\s*\(?([A-Da-d1-4])\)?(?:\s*[-:\.\)]\s*(.*))?$/i);
      if (am) { const v = am[1].toUpperCase(); inlineAns = ({ '1':'A','2':'B','3':'C','4':'D' }[v] || v); if (am[2]) expParts.push(am[2].trim()); k++; continue; }
      const sm = after.match(/^(?:Sol(?:ution)?|Exp(?:lanation)?|Hint)\s*[:\.\-]\s*(.+)$/i);
      if (sm) { expParts.push(sm[1].trim()); k++; continue; }
      break;
    }
    const matchedAns = inlineAns || (detectedNum ? answerKey[detectedNum] : null);
    questions.push({ section: inferQuestionSection(stem), text: stem, options: opts, answer: matchedAns || 'A', _hasVerifiedAnswer: !!matchedAns, explanation: expParts.join(' ').trim() || (detectedNum && expMap[detectedNum]) || 'No explanation found in PDF.' });
    i = k;
  }
  return questions;
}

function scoreQuestionQuality(q) {
  let score = 0;
  if (q._hasVerifiedAnswer) score += 4;
  if (q.explanation && !/^No explanation/i.test(q.explanation)) score += 2;
  const t = q.text || '';
  if (t.length >= 12 && t.length <= 500) score += 2;
  if (/[?:]$|____|=|\b(?:select|identify|choose|find|what|which|who|how|when|where|rearrange|error|synonym|antonym|opposite|associated|fill)\b/i.test(t)) score += 2;
  const optVals = ['A','B','C','D'].map(k => (q.options?.[k] || '').trim().toLowerCase());
  if (optVals.every(Boolean) && new Set(optVals).size === 4) score += 3;
  if (/->|https?:\/\/|telegram|t\.me\//i.test(t + ' ' + optVals.join(' '))) score -= 10;
  return score;
}
function deduplicateAndScoreQuestions(qs) {
  const seen = new Set(), cleaned = [];
  qs.forEach((q, idx) => {
    const norm = (q.text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (norm.length < 8 || seen.has(norm)) return;
    const score = scoreQuestionQuality(q);
    if (score < 4) return;
    seen.add(norm); q._qualityScore = score; q._origOrder = idx; cleaned.push(q);
  });
  return cleaned;
}
function formatSentencesIntoParagraphs(text) {
  const s = text.match(/[^.!?]+[.!?]+(?:\s+|$)/g) || [text], p = [];
  for (let i = 0; i < s.length; i += 4) p.push(s.slice(i, i + 4).join('').trim());
  return p.join('\n\n');
}
function inferQuestionSection(t) {
  if (/SYNONYM/i.test(t)) return "Vocabulary (Synonym)"; if (/ANTONYM/i.test(t)) return "Vocabulary (Antonym)";
  if (/idiom/i.test(t)) return "Idioms & Phrases"; if (/one-word substitute/i.test(t)) return "One-Word Substitution";
  if (/misspelt|correctly spelt/i.test(t)) return "Spelling"; if (/passive voice|active voice/i.test(t)) return "Active / Passive Voice";
  if (/direct speech|indirect speech/i.test(t)) return "Direct / Indirect Speech"; if (/Rearrange/i.test(t)) return "Para-jumble";
  if (/contains an error/i.test(t)) return "Error Spotting"; if (/substitute the underlined/i.test(t)) return "Sentence Improvement";
  if (/fill in the blank/i.test(t)) return "Fill in the Blank"; if (/blank \(\d+\)|most nearly means/i.test(t)) return "Cloze Test";
  if (/paragraph|passage|tone/i.test(t)) return "Reading Comprehension";
  if (/\b(ratio|percent|triangle|circle|sin|cos|tan|average|profit|speed|equation|lcm|hcf|sqrt|x\^)\b/i.test(t)) return "Quantitative Aptitude";
  if (/\b(constitution|article|river|battle|dynasty|vitamin|planet|capital|ministry|amendment|dance|award|ratna|aurora|moon|space)\b/i.test(t)) return "General Awareness";
  return "General Practice";
}

/* ==================== UNIFIED CHUNKED PDF & AI PROCESSING PIPELINE ==================== */
async function handlePdfDrop(e) { e.preventDefault(); e.currentTarget.classList.remove('dragover'); const f = e.dataTransfer.files?.[0]; if (f) await processPdfFile(f); }
async function handlePdfFileSelect(e) { const f = e.target.files?.[0]; if (!f) return; await processPdfFile(f); setTimeout(() => { try { e.target.value = ''; } catch {} }, 100); }
async function reprocessLastPdfWithAi() { if (!lastUploadedPdf) return alert("Please upload a PDF file first."); await runPdfPipeline(lastUploadedPdf.bytes, lastUploadedPdf.name); }

async function processPdfFile(file) {
  const st = document.getElementById('builderPdfStatus'), pr = document.getElementById('builderPdfPreview');
  pr.classList.add('hidden'); st.style.color = 'var(--edu-navy)'; st.textContent = `Reading "${file.name}"...`;
  setAiProgress(true, 10);
  try {
    const bytes = await readFileAsUint8Array(file);
    lastUploadedPdf = { bytes, name: file.name, size: file.size || bytes.length };
    document.getElementById('builderPdfReanalyzeBtn')?.classList.remove('hidden');
    await runPdfPipeline(bytes, file.name);
  } catch (err) { setAiProgress(false); st.style.color = 'var(--red)'; st.textContent = "Error: " + err.message; }
}

function buildSmartTextBatches(pages, desiredTotal) {
  const totalChars = pages.reduce((s, p) => s + p.text.length, 0);
  const minChunks = desiredTotal > 20 ? Math.min(pages.length, Math.ceil(desiredTotal / 20)) : 1;
  const maxPagesPerBatch = Math.max(1, Math.min(8, Math.floor(pages.length / Math.max(1, minChunks)) || 1));
  const maxCharsPerBatch = Math.max(3500, Math.min(18000, Math.ceil(totalChars / Math.max(1, minChunks))));

  // Single long page split by characters if user wants > 25 questions
  if (pages.length === 1 && totalChars > 4000 && desiredTotal > 25) {
    const txt = pages[0].text, step = Math.max(3500, Math.ceil(txt.length / Math.min(6, Math.ceil(desiredTotal / 20))));
    const out = [];
    for (let i = 0; i < txt.length; i += step) {
      out.push([{ pageNum: pages[0].pageNum, text: txt.slice(i, i + step), lines: [] }]);
    }
    return out;
  }

  const batches = [];
  let cur = [], curChars = 0;
  for (const p of pages) {
    const pLen = p.text.length + 12;
    if (cur.length && (cur.length >= maxPagesPerBatch || curChars + pLen > maxCharsPerBatch)) {
      batches.push(cur);
      cur = []; curChars = 0;
    }
    cur.push(p);
    curChars += pLen;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

function buildSmartImageBatches(start, end, desiredTotal) {
  const span = end - start + 1;
  const minChunks = desiredTotal > 20 ? Math.min(span, Math.ceil(desiredTotal / 18)) : 1;
  const pagesPerBatch = Math.max(1, Math.min(5, Math.floor(span / Math.max(1, minChunks)) || 1));
  const batches = [];
  for (let s = start; s <= end; s += pagesPerBatch) {
    batches.push({ start: s, end: Math.min(end, s + pagesPerBatch - 1) });
  }
  return batches;
}

async function runChunkedPdfAiPipeline({ pdfDoc, pages, start, end, isSubset, bytes, fileName, mode, targetCount, langMode, focusPrompt, apiKey, st }) {
  const totalPages = pdfDoc.numPages;
  const totalChars = pages.reduce((acc, p) => acc + p.text.length, 0);
  const avgCharsPerPage = totalChars / Math.max(1, pages.length);
  const isTextRich = avgCharsPerPage >= 95 && totalChars >= 200;
  const provider = detectPdfAiProvider(apiKey);
  const desiredTotal = targetCount > 0 ? targetCount : 100;

  // Fast single-call path only for small PDFs AND small targets (<= 22 Qs)
  const canSingleRawPdf = provider === "google" && !isSubset && bytes.length <= 14 * 1024 * 1024 && totalPages <= 10 && targetCount > 0 && targetCount <= 22;
  if (canSingleRawPdf) {
    const pageRangeLabel = `${totalPages} pages`;
    st.style.color = 'var(--edu-navy)';
    st.textContent = `Sending PDF directly to LITHIUM AI (${pageRangeLabel})...`;
    setAiProgress(true, 55);
    const parts = [
      { text: buildGeminiExtractionPrompt({ fileName, mode, targetCount, langMode, focusPrompt, pageRangeText: pageRangeLabel, isBatch: false }) },
      { inline_data: { mime_type: "application/pdf", data: uint8ToBase64(bytes) } }
    ];
    const { json } = await callGeminiWithFallback(apiKey, parts);
    const aiMock = normalizeGeminiMockObject(json, fileName);
    setAiProgress(false);
    return aiMock;
  }

  const batches = isTextRich
    ? buildSmartTextBatches(pages, desiredTotal)
    : buildSmartImageBatches(start, end, desiredTotal);

  const allPassages = [];
  const allQuestions = [];
  const seenQ = new Set();
  let finalTitle = fileName, finalCategory = "LITHIUM AI Mock", completedBatches = 0, lastBatchErr = null;

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    if (targetCount > 0 && allQuestions.length >= targetCount) break;

    const remainingNeeded = desiredTotal - allQuestions.length;
    const remainingBatches = batches.length - bIdx;
    const batchTarget = Math.min(35, Math.max(5, Math.ceil(remainingNeeded / remainingBatches) + (remainingBatches > 1 ? 2 : 0)));

    let batchStartPage, batchEndPage, parts = [];
    if (isTextRich) {
      const grp = batches[bIdx];
      batchStartPage = grp[0].pageNum;
      batchEndPage = grp[grp.length - 1].pageNum;
      const chunkText = grp.map(p => `--- PAGE ${p.pageNum} ---\n${p.text}`).join('\n\n');
      const pageLabel = `Pages ${batchStartPage}-${batchEndPage} of ${totalPages}`;
      st.style.color = 'var(--edu-navy)';
      st.textContent = `LITHIUM AI: Batch ${bIdx + 1}/${batches.length} (${pageLabel}) • ${allQuestions.length} Qs built...`;
      parts = [
        { text: buildGeminiExtractionPrompt({ fileName, mode, targetCount: batchTarget, langMode, focusPrompt, pageRangeText: pageLabel, isBatch: batches.length > 1 }) },
        { text: `\n\nDOCUMENT CONTENT (${pageLabel}):\n${chunkText}` }
      ];
    } else {
      const grp = batches[bIdx];
      batchStartPage = grp.start;
      batchEndPage = grp.end;
      const pageLabel = `Scanned Pages ${batchStartPage}-${batchEndPage} of ${totalPages}`;
      st.style.color = 'var(--edu-navy)';
      st.textContent = `LITHIUM Vision: Batch ${bIdx + 1}/${batches.length} (${pageLabel}) • ${allQuestions.length} Qs built...`;
      const imgParts = await renderPdfPagesAsJpegParts(pdfDoc, batchStartPage, batchEndPage, 6);
      if (!imgParts.length) continue;
      parts = [
        { text: buildGeminiExtractionPrompt({ fileName, mode, targetCount: batchTarget, langMode, focusPrompt, pageRangeText: pageLabel, isBatch: batches.length > 1 }) },
        ...imgParts
      ];
    }

    setAiProgress(true, 20 + Math.round(((bIdx + 0.5) / batches.length) * 75));

    try {
      const { json } = await callGeminiWithFallback(apiKey, parts);
      const batchMock = normalizeGeminiMockObject(json, fileName, `b${bIdx}_`);
      if (bIdx === 0 && batchMock.title) finalTitle = batchMock.title;
      if (bIdx === 0 && batchMock.category) finalCategory = batchMock.category;

      allPassages.push(...batchMock.passages);
      for (const q of batchMock.questions) {
        const norm = q.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (norm.length < 6 || seenQ.has(norm)) continue;
        seenQ.add(norm);
        allQuestions.push(q);
      }
      completedBatches++;
    } catch (batchErr) {
      lastBatchErr = batchErr;
      if (/API_KEY_INVALID|401|403/i.test(batchErr.message) && allQuestions.length === 0) throw batchErr;
      if (allQuestions.length > 0 && /quota|429/i.test(batchErr.message)) break;
    }

    if (bIdx < batches.length - 1 && (targetCount === 0 || allQuestions.length < targetCount)) {
      await new Promise(r => setTimeout(r, 1200));
    }
  }

  setAiProgress(false);

  if (!allQuestions.length) {
    throw lastBatchErr || new Error("LITHIUM AI did not return any valid 4-option questions.");
  }

  const finalQuestions = targetCount > 0 ? allQuestions.slice(0, targetCount) : allQuestions;
  const usedPassageIds = new Set(finalQuestions.map(q => q.passageId).filter(Boolean));
  const finalPassages = allPassages.filter(p => usedPassageIds.has(p.id));
  const partialNote = (lastBatchErr && completedBatches < batches.length) ? ` • Partial (${completedBatches}/${batches.length} batches)` : "";

  return {
    id: `mock_ai_${Date.now()}`,
    isBuiltIn: false,
    title: finalTitle,
    category: finalCategory,
    durationMinutes: Math.max(5, Math.round(finalQuestions.length * 0.6)) || 15,
    posMarks: 2,
    negMarks: 0.5,
    passages: finalPassages,
    questions: finalQuestions,
    _meta: {
      modeLabel: `LITHIUM AI Core (${completedBatches}/${batches.length} batches • ${end - start + 1}p)${partialNote}`,
      verifiedAnswers: finalQuestions.length,
      explanationsMatched: finalQuestions.filter(q => q.explanation.length > 5).length,
      usedAi: true
    }
  };
}

async function runPdfPipeline(bytes, fileName) {
  const st = document.getElementById('builderPdfStatus'), pr = document.getElementById('builderPdfPreview');
  const langMode = getPdfLangMode(), mode = document.getElementById('pdfAiMode')?.value || 'auto';
  const targetCount = getTargetQuestionsInput(0);
  const pageRangeStr = document.getElementById('pdfPageRange')?.value.trim() || '', focusPrompt = document.getElementById('pdfAiFocus')?.value.trim() || '';
  const apiKey = getGeminiApiKey();

  pr.classList.add('hidden'); setAiProgress(true, 18);
  let pdfDoc = null, pages = [], start = 1, end = 1, isSubset = false, cleanLines = [];
  try {
    pdfDoc = await loadPdfDocumentRobust(bytes);
    const prObj = parsePageRange(pageRangeStr, pdfDoc.numPages);
    start = prObj.start; end = prObj.end; isSubset = prObj.isSubset;
    const extracted = await extractPagesFromPdfBytes(pdfDoc, langMode, pageRangeStr);
    pages = extracted.pages;
    cleanLines = pages.flatMap(p => p.lines);
    lastExtractedCleanText = cleanLines.join('\n');
    lastExtractedFileTitle = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || "Mock Test";
    document.getElementById('rawPdfTextArea').value = lastExtractedCleanText;
    document.getElementById('rawPdfTitle').value = lastExtractedFileTitle;
  } catch (err) { setAiProgress(false); st.style.color = 'var(--red)'; st.textContent = "PDF Read Error: " + err.message; return; }

  if (apiKey && navigator.onLine !== false) {
    try {
      const aiMock = await runChunkedPdfAiPipeline({
        pdfDoc, pages, start, end, isSubset, bytes,
        fileName: lastExtractedFileTitle, mode, targetCount, langMode, focusPrompt, apiKey, st
      });
      lastParsedPdfMock = aiMock;
      renderPdfPreview(aiMock, st, pr);
      return;
    } catch (aiErr) {
      setAiProgress(false); st.style.color = '#b45309'; st.textContent = `LITHIUM AI note: ${aiErr.message} — Falling back to Offline Smart Parser...`;
    }
  }

  setAiProgress(true, 70);
  if (!cleanLines.length) {
    setAiProgress(false); st.style.color = 'var(--red)';
    st.textContent = "Scanned image PDF detected! Add a free LITHIUM AI Key above so LITHIUM can read scanned images directly.";
    toggleGeminiSettings(true); return;
  }

  const flatWithBreaks = pages.flatMap(p => [...p.lines, '__PAGE_BREAK__']);
  let parsed = mode !== 'generate' ? parseMockFromLines(flatWithBreaks, fileName) : null;
  if (!parsed || parsed.questions.length < 2) {
    const smart = parseOfflineSmartMock(cleanLines, fileName, targetCount);
    if (smart && smart.questions.length >= 2) parsed = smart;
  }
  setAiProgress(false);
  if (!parsed || !parsed.questions.length) { renderCopyPasteFallbackCard(cleanLines.length, st, pr); return; }
  lastParsedPdfMock = parsed; renderPdfPreview(parsed, st, pr);
}

async function processRawTextWithAi() {
  const raw = document.getElementById('rawPdfTextArea').value.trim(), ct = document.getElementById('rawPdfTitle').value.trim() || "Pasted Text Mock";
  if (!raw) return alert("Paste PDF / notes text first.");
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    if (confirm("No LITHIUM AI Key saved yet. Open API Key setup? (Cancel runs Offline Smart Extract instead.)")) { toggleGeminiSettings(true); document.getElementById('geminiApiKeyInput')?.focus(); return; }
    convertRawTextToMock(); return;
  }
  const st = document.getElementById('builderPdfStatus'), pr = document.getElementById('builderPdfPreview');
  const mode = document.getElementById('pdfAiMode')?.value || 'auto', langMode = getPdfLangMode();
  const targetCount = getTargetQuestionsInput(0);
  const focusPrompt = document.getElementById('pdfAiFocus')?.value.trim() || '';

  lastExtractedCleanText = raw; lastExtractedFileTitle = ct; pr.classList.add('hidden');
  st.style.color = 'var(--edu-navy)'; st.textContent = "LITHIUM AI is analyzing your pasted text..."; setAiProgress(true, 55);
  try {
    const prompt = buildGeminiExtractionPrompt({ fileName: ct, mode, targetCount, langMode, focusPrompt, pageRangeText: "Pasted Text" });
    const { json } = await callGeminiWithFallback(apiKey, [{ text: prompt + `\n\nSTUDY MATERIAL / TEXT:\n${raw.slice(0, 95000)}` }]);
    setAiProgress(false);
    const aiMock = normalizeGeminiMockObject(json, ct);
    if (!aiMock.questions.length) throw new Error("No valid questions returned.");
    lastParsedPdfMock = aiMock; renderPdfPreview(aiMock, st, pr);
  } catch (err) { setAiProgress(false); st.style.color = 'var(--red)'; st.textContent = "LITHIUM AI Error: " + err.message; }
}

function convertRawTextToMock() {
  const raw = document.getElementById('rawPdfTextArea').value, ct = document.getElementById('rawPdfTitle').value.trim();
  if (!raw.trim()) return alert("Paste PDF / notes text first.");
  const langMode = getPdfLangMode(), mode = document.getElementById('pdfAiMode')?.value || 'auto';
  const targetCount = getTargetQuestionsInput(25);
  const rawLines = raw.split(/\r?\n/).map(l => cleanBilingualLine(l, langMode)).flatMap(l => l ? splitInlineOptions(l) : []).filter(l => l && !isHeaderFooterNoise(l));
  lastExtractedCleanText = rawLines.join('\n'); lastExtractedFileTitle = ct || "Pasted Text Mock";

  let parsed = mode !== 'generate' ? parseMockFromLines(rawLines, lastExtractedFileTitle) : null;
  if (!parsed || parsed.questions.length < 2) { const smart = parseOfflineSmartMock(rawLines, lastExtractedFileTitle, targetCount); if (smart) parsed = smart; }
  if (parsed && ct) parsed.title = ct;
  const st = document.getElementById('builderPdfStatus'), pr = document.getElementById('builderPdfPreview');
  if (!parsed || !parsed.questions.length) { renderCopyPasteFallbackCard(rawLines.length, st, pr); return; }
  lastParsedPdfMock = parsed; renderPdfPreview(parsed, st, pr);
}

/* ==================== COPY & PASTE FALLBACK WORKFLOW ==================== */
async function copyTextToClipboardSafe(text, btn, successLabel) {
  try { await navigator.clipboard.writeText(text); } catch { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  if (btn) { const old = btn.innerHTML; btn.innerHTML = successLabel || '&#10004; Copied!'; setTimeout(() => { btn.innerHTML = old; }, 2000); }
}
function buildAiMockPromptText(qCount = 25) {
  return `Create ${qCount} high-quality SSC CGL/CHSL level English-only MCQ questions based strictly on the study material below. Return ONLY valid JSON matching:\n{"title":"${lastExtractedFileTitle}","category":"SSC General Awareness","durationMinutes":${Math.max(10, Math.round(qCount * 0.6))},"posMarks":2,"negMarks":0.5,"questions":[{"section":"Topic","text":"Question?","options":{"A":"1","B":"2","C":"3","D":"4"},"answer":"A","explanation":"Short explanation."}]}\n\nSTUDY MATERIAL:\n${lastExtractedCleanText.slice(0, 18000)}`;
}
function copyAiPromptFromPdf(btn) { if (!lastExtractedCleanText) return alert("Upload or paste PDF text first."); copyTextToClipboardSafe(buildAiMockPromptText(Math.min(100, Math.max(5, parseInt(document.getElementById('cpQCountInput')?.value, 10) || 25))), btn, '&#10004; Copied Prompt + Text!'); }
function copyCleanPdfTextOnly(btn) { if (!lastExtractedCleanText) return alert("Upload or paste PDF text first."); copyTextToClipboardSafe(lastExtractedCleanText, btn, '&#10004; Text Copied!'); }
async function pasteJsonFromClipboardToBox() {
  const box = document.getElementById('quickPasteJsonArea'); if (!box) return;
  try { const txt = await navigator.clipboard.readText(); if (txt) { box.value = txt; return; } } catch {}
  box.focus(); alert("Long-press inside the JSON text box below and tap Paste.");
}
function importQuickPastedJson(andAttend = false) {
  const box = document.getElementById('quickPasteJsonArea'), raw = (box?.value || '').trim();
  if (!raw) return alert("Paste the JSON mock first.");
  try {
    const parsed = safeParseGeminiJson(raw);
    if (!Array.isArray(parsed.questions) || !parsed.questions.length) return alert("JSON must contain a 'questions' array.");
    const newMock = {
      id: `mock_${Date.now()}`, isBuiltIn: false, title: String(parsed.title || lastExtractedFileTitle || 'AI Generated Mock'),
      category: String(parsed.category || 'SSC Practice'), durationMinutes: Number(parsed.durationMinutes) || Math.max(5, Math.round(parsed.questions.length * 0.6)),
      posMarks: Number(parsed.posMarks) || 2, negMarks: parsed.negMarks !== undefined ? Number(parsed.negMarks) : 0.5, passages: Array.isArray(parsed.passages) ? parsed.passages : [],
      questions: parsed.questions.map(q => ({ section: q.section || 'General Practice', passageId: q.passageId || '', blankNum: q.blankNum || null, text: String(q.text || ''), options: { A: String(q.options?.A || q.optA || ''), B: String(q.options?.B || q.optB || ''), C: String(q.options?.C || q.optC || ''), D: String(q.options?.D || q.optD || '') }, answer: ['A','B','C','D'].includes(String(q.answer).toUpperCase()) ? String(q.answer).toUpperCase() : 'A', explanation: String(q.explanation || 'No explanation provided.') }))
    };
    mocks.unshift(newMock); saveMocks();
    if (andAttend) prepareExam(newMock.id); else { alert(`"${newMock.title}" (${newMock.questions.length} Qs) imported!`); switchView('library'); }
  } catch (err) { alert("Invalid JSON: " + err.message); }
}

function renderCopyPasteFallbackCard(lineCount, st, pr) {
  st.style.color = '#b45309'; st.textContent = `Read ${lineCount} clean lines — no explicit MCQs found offline. Add a LITHIUM AI Key above OR use Copy & Paste below!`;
  pr.classList.remove('hidden');
  pr.innerHTML = `<div style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;"><div><strong style="color:var(--edu-navy); font-size:1rem;">&#128203; Copy &amp; Paste or Connect LITHIUM AI</strong><p style="font-size:0.83rem; color:#334155; margin-top:4px;">Add a free <strong>LITHIUM AI Key</strong> for 1-click AI extraction, or copy the prompt below and paste the JSON reply here.</p></div><button type="button" class="btn btn-amber btn-sm" onclick="toggleGeminiSettings(true); window.scrollTo({top:0,behavior:'smooth'});">&#10024; Add API Key</button></div><div class="builder-grid" style="margin-bottom:8px;"><div class="field"><label>No. of Questions to Ask AI For</label><input id="cpQCountInput" type="number" min="5" max="100" class="input" value="25" /></div></div><div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;"><button type="button" class="btn btn-primary" onclick="copyAiPromptFromPdf(this)">&#128203; Copy AI Prompt + PDF Text</button><button type="button" class="btn btn-outline" onclick="copyCleanPdfTextOnly(this)">&#128196; Copy PDF Text Only</button></div><div class="field"><label style="display:flex; justify-content:space-between; align-items:center;"><span>Paste JSON Mock Here</span><button type="button" class="btn btn-outline btn-sm" onclick="pasteJsonFromClipboardToBox()">&#128203; Paste from Clipboard</button></label><textarea id="quickPasteJsonArea" class="textarea" rows="6" style="font-family:monospace; font-size:0.8rem;" placeholder='Paste the { "title": "...", "questions": [...] } JSON here...'></textarea></div><div style="display:flex; gap:8px; flex-wrap:wrap;"><button type="button" class="btn btn-save" onclick="importQuickPastedJson(true)">Import &amp; Attend Now &#8594;</button><button type="button" class="btn btn-primary" onclick="importQuickPastedJson(false)">Save to My Mocks</button></div>`;
}

function renderPdfPreview(mock, st, pr) {
  const totalQ = mock.questions.length, isAi = !!mock._meta?.usedAi;
  const defaultPick = isAi || mock._meta.modeLabel.includes("Structured") || mock._meta.modeLabel.includes("PYQ") ? 'first' : 'best';
  st.style.color = 'var(--green)'; st.textContent = `${isAi ? '✨ LITHIUM AI built' : 'Extracted'} ${totalQ} Clean Questions (${mock._meta.modeLabel})!`;
  pr.classList.remove('hidden');

  const previewSampleHtml = mock.questions.slice(0, 6).map((q, i) => `
    <div style="padding:8px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:8px; font-size:0.84rem;">
      <div style="font-weight:700; color:var(--edu-navy); margin-bottom:4px;">Q${i + 1}. <span style="font-weight:500; color:var(--muted);">[${escapeHtml(q.section)}]</span></div>
      <div style="margin-bottom:4px; white-space:pre-line;">${formatMathHtml(q.text)}</div>
      <div style="color:#334155; font-size:0.8rem;">
        (A) ${formatMathHtml(q.options.A)} &nbsp;|&nbsp; (B) ${formatMathHtml(q.options.B)} &nbsp;|&nbsp; (C) ${formatMathHtml(q.options.C)} &nbsp;|&nbsp; (D) ${formatMathHtml(q.options.D)}
      </div>
      <div style="color:var(--green); font-size:0.8rem; font-weight:700; margin-top:3px;">Ans: (${q.answer}) — <span style="font-weight:400; color:#475569;">${formatMathHtml(q.explanation)}</span></div>
    </div>
  `).join('');

  pr.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;"><div><strong style="color:var(--edu-navy); font-size:1rem;">${isAi ? '&#10024; ' : ''}${escapeHtml(mock._meta.modeLabel)}</strong><div style="font-size:0.82rem; color:#334155;">&#10003; <strong>${totalQ}</strong> Questions | &#10003; <strong>${mock.passages.length}</strong> Passages | &#10003; <strong>${mock._meta.verifiedAnswers}</strong> Verified Ans | &#10003; <strong>${mock._meta.explanationsMatched}</strong> Solutions</div></div><span id="pdfCfgMaxMarksPill" class="cat-pill" style="margin-bottom:0; font-size:0.84rem;">Max Marks: ${totalQ * mock.posMarks}</span></div><div class="builder-grid"><div class="field span-2"><label>Mock Title</label><input id="pdfCfgTitle" class="input" value="${escapeHtml(mock.title)}" /></div><div class="field"><label>Category</label><input id="pdfCfgCategory" class="input" value="${escapeHtml(mock.category)}" /></div><div class="field"><label>No. of Questions (Max ${totalQ})</label><input id="pdfCfgCount" type="number" min="1" max="${totalQ}" class="input" value="${totalQ}" oninput="updatePdfCfgPreview()" /></div><div class="field"><label>Question Selection</label><select id="pdfCfgPickMode" class="select"><option value="first" ${defaultPick === 'first' ? 'selected' : ''}>In Extracted Order (First N)</option><option value="best" ${defaultPick === 'best' ? 'selected' : ''}>Best / Good Questions (Highest Quality)</option><option value="random">Random N Questions</option></select></div><div class="field"><label>Duration (Minutes)</label><input id="pdfCfgDuration" type="number" min="1" max="180" class="input" value="${mock.durationMinutes}" /></div><div class="field"><label>Correct Marks (+)</label><input id="pdfCfgPosMarks" type="number" step="0.5" min="0.5" class="input" value="${mock.posMarks}" oninput="updatePdfCfgPreview()" /></div><div class="field"><label>Negative Marks (-)</label><input id="pdfCfgNegMarks" type="number" step="0.25" min="0" class="input" value="${mock.negMarks}" /></div></div><details style="margin: 6px 0 12px;"><summary style="cursor:pointer; font-weight:700; color:var(--edu-navy); font-size:0.86rem;">Inspect Preview (First ${Math.min(6, totalQ)} of ${totalQ} Questions)</summary><div style="margin-top:8px; max-height:280px; overflow-y:auto;">${previewSampleHtml}</div></details><div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;"><button class="btn btn-save" onclick="saveAndAttendConvertedPdf()">Save &amp; Attend Now &#8594;</button><button class="btn btn-teal" onclick="downloadConfiguredPdfMock()">&#128196; Download Mock PDF</button><button class="btn btn-primary" onclick="saveConvertedPdfOnly()">Save to My Mocks</button><button class="btn btn-outline" onclick="loadConvertedPdfInBuilder()">Edit Questions</button><button class="btn btn-outline" onclick="copyCleanPdfTextOnly(this)">&#128203; Copy Text</button></div>`;
}

function updatePdfCfgPreview() {
  if (!lastParsedPdfMock) return;
  const maxQ = lastParsedPdfMock.questions.length, qCount = Math.min(maxQ, Math.max(1, parseInt(document.getElementById('pdfCfgCount')?.value, 10) || maxQ));
  const pos = Math.max(0.5, parseFloat(document.getElementById('pdfCfgPosMarks')?.value) || 2), pill = document.getElementById('pdfCfgMaxMarksPill');
  if (pill) pill.textContent = `Max Marks: ${Number((qCount * pos).toFixed(2))}`;
}

function buildConfiguredMockFromPdf() {
  if (!lastParsedPdfMock) return null;
  const c = structuredClone(lastParsedPdfMock); delete c._meta;
  const totalAvailable = c.questions.length, title = document.getElementById('pdfCfgTitle')?.value.trim() || c.title, category = document.getElementById('pdfCfgCategory')?.value.trim() || c.category;
  const qCount = Math.min(totalAvailable, Math.max(1, parseInt(document.getElementById('pdfCfgCount')?.value, 10) || totalAvailable)), pickMode = document.getElementById('pdfCfgPickMode')?.value || 'first';
  const durationMinutes = Math.max(1, parseInt(document.getElementById('pdfCfgDuration')?.value, 10) || c.durationMinutes), posMarks = Math.max(0.5, parseFloat(document.getElementById('pdfCfgPosMarks')?.value) || 2);
  const rawNeg = parseFloat(document.getElementById('pdfCfgNegMarks')?.value), negMarks = Number.isNaN(rawNeg) ? 0.5 : Math.max(0, rawNeg);

  let selectedQs = c.questions.slice();
  if (pickMode === 'best') { selectedQs.sort((a, b) => (b._qualityScore || 0) - (a._qualityScore || 0) || (a._origOrder || 0) - (b._origOrder || 0)); selectedQs = selectedQs.slice(0, qCount).sort((a, b) => (a._origOrder || 0) - (b._origOrder || 0)); }
  else if (pickMode === 'random' && qCount < totalAvailable) { for (let i = selectedQs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [selectedQs[i], selectedQs[j]] = [selectedQs[j], selectedQs[i]]; } selectedQs = selectedQs.slice(0, qCount); }
  else selectedQs = selectedQs.slice(0, qCount);

  selectedQs.forEach(q => { delete q._qualityScore; delete q._origOrder; delete q._hasVerifiedAnswer; });
  const usedPassageIds = new Set(selectedQs.map(q => q.passageId).filter(Boolean));
  return { ...c, id: `mock_pdf_${Date.now()}`, title, category, durationMinutes, posMarks, negMarks, passages: (c.passages || []).filter(p => usedPassageIds.has(p.id)), questions: selectedQs };
}

function downloadConfiguredPdfMock() { const c = buildConfiguredMockFromPdf(); if (c) exportMockObjectToPdf(c); }
function finalizeConvertedMock() {
  const configured = buildConfiguredMockFromPdf(); if (!configured) return null;
  mocks.unshift(configured); saveMocks(); lastParsedPdfMock = null;
  document.getElementById('builderPdfPreview').classList.add('hidden'); document.getElementById('builderPdfStatus').textContent = ''; return configured;
}
function saveAndAttendConvertedPdf() { const s = finalizeConvertedMock(); if (s) prepareExam(s.id); }
function saveConvertedPdfOnly() { const s = finalizeConvertedMock(); if (s) { alert(`"${s.title}" saved!`); switchView('library'); } }
function loadConvertedPdfInBuilder() {
  const c = buildConfiguredMockFromPdf(); if (!c) return;
  builderState = { editingId: null, passages: c.passages || [], questions: c.questions || [], editingQuestionIdx: null };
  document.getElementById('builderHeading').textContent = 'Review & Edit Converted PDF';
  document.getElementById('mTitle').value = c.title; document.getElementById('mCategory').value = c.category;
  document.getElementById('mDuration').value = c.durationMinutes; document.getElementById('mPosMarks').value = c.posMarks; document.getElementById('mNegMarks').value = c.negMarks;
  document.getElementById('mTargetQCount').value = c.questions.length;
  renderBuilderLists(); switchBuilderMode('visual'); switchView('builder');
}

/* ==================== MOCK-FORMAT PDF GENERATOR ==================== */
function pdfCleanText(raw) {
  let s = String(raw ?? '');
  s = s.replace(/<\s*br\s*\/?\s*>/gi, '\n').replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n').replace(/<[^>]+>/g, '')
       .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
       .replace(/\{\{B\d+:([^}]+)\}\}/g, '$1').replace(/[\u0900-\u097F।॥]+/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
       .replace(/[—–]/g, '-').replace(/…/g, '...').replace(/•/g, '*').replace(/×/g, 'x').replace(/÷/g, '/').replace(/±/g, '+/-')
       .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').replace(/≈/g, '~=').replace(/²/g, '^2').replace(/³/g, '^3')
       .replace(/°/g, ' deg').replace(/₹/g, 'Rs. ').replace(/√/g, 'sqrt').replace(/π/g, 'pi').replace(/θ/g, 'theta')
       .replace(/Δ/g, 'Delta').replace(/α/g, 'alpha').replace(/β/g, 'beta').replace(/∑/g, 'Sum').replace(/∞/g, 'infinity');
  return s.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function exportMockAsPdfById(mockId) { const m = mocks.find(x => x.id === mockId); if (!m) return alert("Mock not found."); exportMockObjectToPdf(m); }
function exportBuilderMockAsPdf() {
  const title = document.getElementById('mTitle').value.trim() || 'Untitled Mock Test';
  if (!builderState.questions.length) return alert("Add at least 1 question before exporting PDF.");
  exportMockObjectToPdf({ title, category: document.getElementById('mCategory').value.trim() || 'SSC English', durationMinutes: Math.max(1, parseInt(document.getElementById('mDuration').value, 10) || 15), posMarks: Math.max(0.5, parseFloat(document.getElementById('mPosMarks').value) || 2), negMarks: Math.max(0, parseFloat(document.getElementById('mNegMarks').value) || 0), passages: builderState.passages, questions: builderState.questions });
}
function exportMockObjectToPdf(mock) {
  if (!mock || !mock.questions || !mock.questions.length) return alert("No questions to export.");
  if (!window.jspdf || !window.jspdf.jsPDF) { exportMockViaPrintFallback(mock); return; }
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4' }), pageW = 210, margin = 14, maxW = pageW - margin * 2, pageBottom = 280;
  let y = 16;
  function ensureSpace(needed = 10) { if (y + needed > pageBottom) { doc.addPage(); y = 16; } }
  function writeWrapped(text, fontSize = 10, style = 'normal', color = [15, 23, 42], x = margin, width = maxW, lineH = 4.8) {
    doc.setFont('helvetica', style); doc.setFontSize(fontSize); doc.setTextColor(color[0], color[1], color[2]);
    for (const ln of doc.splitTextToSize(pdfCleanText(text), width)) { ensureSpace(lineH + 1); doc.text(ln, x, y); y += lineH; }
  }
  doc.setFillColor(11, 60, 111); doc.roundedRect(margin, y - 4, maxW, 24, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(255, 255, 255); doc.text('LITHIUM - MOCK TEST PAPER', margin + 4, y + 3);
  doc.setFontSize(10); doc.text(pdfCleanText(mock.title).slice(0, 72), margin + 4, y + 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.text(`Category: ${pdfCleanText(mock.category || 'SSC')}  |  Questions: ${mock.questions.length}  |  Time: ${mock.durationMinutes} Mins  |  Marks: +${mock.posMarks} / -${mock.negMarks}  |  Max: ${Number((mock.questions.length * mock.posMarks).toFixed(2))}`, margin + 4, y + 16);
  y += 26;

  const printedPassages = new Set();
  mock.questions.forEach((q, idx) => {
    if (q.passageId && !printedPassages.has(q.passageId)) {
      const p = (mock.passages || []).find(px => px.id === q.passageId);
      if (p) {
        printedPassages.add(q.passageId); ensureSpace(22);
        doc.setDrawColor(147, 197, 253); doc.setFillColor(241, 245, 249); doc.roundedRect(margin, y, maxW, 7, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(11, 60, 111);
        doc.text(`PASSAGE: ${pdfCleanText(p.title)}`, margin + 3, y + 4.8); y += 10;
        writeWrapped(p.content, 9.5, 'normal', [30, 41, 59], margin + 2, maxW - 4, 4.5); y += 4;
      }
    }
    ensureSpace(24);
    writeWrapped(`Q${idx + 1}.${q.section ? ` [${pdfCleanText(q.section)}]` : ''}`, 10, 'bold', [11, 60, 111], margin, maxW, 4.8);
    writeWrapped(stripExportedSectionTag(q.text), 10, 'normal', [15, 23, 42], margin, maxW, 4.8); y += 1;
    ['A', 'B', 'C', 'D'].forEach(k => writeWrapped(`(${k}) ${q.options?.[k] || ''}`, 9.5, 'normal', [30, 41, 59], margin + 4, maxW - 4, 4.5));
    y += 3.5;
  });

  doc.addPage(); y = 16;
  doc.setFillColor(11, 60, 111); doc.roundedRect(margin, y - 4, maxW, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(255, 255, 255); doc.text('ANSWER KEY & DETAILED SOLUTIONS', margin + 4, y + 3.5); y += 14;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(15, 23, 42);
  const colW = maxW / 5;
  for (let i = 0; i < mock.questions.length; i += 5) { ensureSpace(7); for (let c = 0; c < 5 && i + c < mock.questions.length; c++) doc.text(`${i + c + 1}. (${mock.questions[i + c].answer || 'A'})`, margin + c * colW, y); y += 6; }
  y += 5;
  mock.questions.forEach((q, idx) => { ensureSpace(16); writeWrapped(`Q${idx + 1}. Correct Answer: (${q.answer || 'A'})`, 10, 'bold', [22, 101, 52], margin, maxW, 4.8); writeWrapped(`Solution: ${q.explanation || 'No explanation provided.'}`, 9.5, 'normal', [51, 65, 85], margin + 3, maxW - 3, 4.5); y += 2.5; });
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text(`LITHIUM SSC CBT Portal  |  Page ${i} of ${totalPages}`, margin, 290); }
  doc.save(`${pdfCleanText(mock.title).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || 'LITHIUM_Mock'}.pdf`);
}
function exportMockViaPrintFallback(mock) {
  const w = window.open('', '_blank'); if (!w) return alert("Popup blocked.");
  const qHtml = mock.questions.map((q, i) => `<div style="margin-bottom:14px; page-break-inside:avoid;"><div><strong>Q${i + 1}.</strong> ${formatMathHtml(stripExportedSectionTag(q.text))}</div><div style="margin-left:14px; margin-top:4px;"><div>(A) ${formatMathHtml(q.options?.A)}</div><div>(B) ${formatMathHtml(q.options?.B)}</div><div>(C) ${formatMathHtml(q.options?.C)}</div><div>(D) ${formatMathHtml(q.options?.D)}</div></div></div>`).join('');
  const ansHtml = mock.questions.map((q, i) => `<p><strong>Q${i + 1}: (${q.answer})</strong> — ${formatMathHtml(q.explanation || '')}</p>`).join('');
  w.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(mock.title)}</title><style>body{font-family:Arial,sans-serif;padding:24px;line-height:1.5;}h1{color:#0b3c6f;margin-bottom:4px;}.meta{color:#475569;margin-bottom:18px;border-bottom:2px solid #0b3c6f;padding-bottom:8px;}.math-sqrt{display:inline-flex;align-items:baseline;}.math-rad{border-top:1.5px solid currentColor;padding:0 2px;}</style></head><body><h1>${escapeHtml(mock.title)}</h1><div class="meta">${mock.questions.length} Qs | ${mock.durationMinutes} Mins | +${mock.posMarks} / -${mock.negMarks}</div>${qHtml}<hr style="page-break-before:always;"/><h2>Answer Key &amp; Solutions</h2>${ansHtml}<script>window.print();<\/script></body></html>`);
  w.document.close();
}
