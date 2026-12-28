/* ==================== LITHIUM EXTRAS HUB: PLAYLIST, NEWS, LITHIUM AI (+IMAGE GEN), CRICLIVE, LINGUIST & MAP ==================== */

function getCurrentAppLogoSrc() {
  return document.getElementById("headerAppLogo")?.src || "./icon-192.png?v=2";
}

/* -------------------- 1. PLAYLIST WITH CUSTOM SECTIONS -------------------- */
let playlistState = { sections: ["Study Lectures", "Music & Focus", "Saved Videos"], items: [] };
let activePlaylistSection = "ALL";
let activePlaylistItemId = null;
let activePlaylistBlobUrl = null;
let playlistAutoNext = true;
let playlistShuffle = false;
let playlistLoop = false;

function getPlaylistStorageKey() {
  return typeof userKey === "function" && currentUser ? userKey("playlist_v1") : "lithium_guest_playlist_v1";
}
function loadPlaylistData() {
  try {
    const raw = JSON.parse(localStorage.getItem(getPlaylistStorageKey()) || "null");
    if (raw && Array.isArray(raw.sections) && Array.isArray(raw.items)) {
      playlistState = { sections: raw.sections.length ? raw.sections : ["General"], items: raw.items };
    } else {
      playlistState = { sections: ["Study Lectures", "Music & Focus", "Saved Videos"], items: [] };
    }
  } catch {
    playlistState = { sections: ["Study Lectures", "Music & Focus", "Saved Videos"], items: [] };
  }
  updatePlaylistBadges();
}
function savePlaylistData() {
  try { localStorage.setItem(getPlaylistStorageKey(), JSON.stringify(playlistState)); } catch {}
  updatePlaylistBadges();
}
function updatePlaylistBadges() {
  const count = playlistState.items.length;
  ["navPlaylistCountBadge", "homeStatPlaylist"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = count;
  });
}
function extractYouTubeInfo(urlStr) {
  const s = String(urlStr || "").trim();
  if (!s) return null;
  const listMatch = s.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const vidMatch = s.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/);
  if (vidMatch) return { videoId: vidMatch[1], listId: listMatch ? listMatch[1] : null };
  if (listMatch) return { videoId: null, listId: listMatch[1] };
  return null;
}
function renderPlaylistView() {
  loadPlaylistData();
  const secTabs = document.getElementById("playlistSectionTabs");
  const secSelect = document.getElementById("plItemSection");
  if (!secTabs || !secSelect) return;
  secSelect.innerHTML = playlistState.sections.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  const counts = {};
  playlistState.items.forEach((it) => { counts[it.section] = (counts[it.section] || 0) + 1; });
  secTabs.innerHTML =
    `<button class="pl-sec-pill ${activePlaylistSection === "ALL" ? "active" : ""}" onclick="selectPlaylistSection('ALL')">All (${playlistState.items.length})</button>` +
    playlistState.sections
      .map((s) => `<button class="pl-sec-pill ${activePlaylistSection === s ? "active" : ""}" onclick="selectPlaylistSection('${escapeHtml(s).replace(/'/g, "\\'")}')">${escapeHtml(s)} (${counts[s] || 0})</button>`)
      .join("");
  const autoBtn = document.getElementById("plAutoNextBtn");
  const shufBtn = document.getElementById("plShuffleBtn");
  const loopBtn = document.getElementById("plLoopBtn");
  if (autoBtn) autoBtn.className = `btn btn-sm ${playlistAutoNext ? "btn-save" : "btn-outline"}`;
  if (shufBtn) shufBtn.className = `btn btn-sm ${playlistShuffle ? "btn-amber" : "btn-outline"}`;
  if (loopBtn) loopBtn.className = `btn btn-sm ${playlistLoop ? "btn-primary" : "btn-outline"}`;
  renderPlaylistItems();
}
function selectPlaylistSection(sec) { activePlaylistSection = sec; renderPlaylistView(); }
function addPlaylistSection() {
  const name = (prompt("Enter new Playlist Section name (e.g., Maths Revision, Focus Music):") || "").trim();
  if (!name) return;
  if (!playlistState.sections.some((s) => s.toLowerCase() === name.toLowerCase())) {
    playlistState.sections.push(name);
    savePlaylistData();
  }
  activePlaylistSection = name;
  renderPlaylistView();
}
function deleteCurrentPlaylistSection() {
  if (activePlaylistSection === "ALL") return alert("Select a specific section first to delete it.");
  if (playlistState.sections.length <= 1) return alert("At least 1 section must remain.");
  const count = playlistState.items.filter((i) => i.section === activePlaylistSection).length;
  const fallback = playlistState.sections.find((s) => s !== activePlaylistSection);
  if (!confirm(`Delete section "${activePlaylistSection}"${count ? ` and move its ${count} item(s) to "${fallback}"` : ""}?`)) return;
  playlistState.items.forEach((i) => { if (i.section === activePlaylistSection) i.section = fallback; });
  playlistState.sections = playlistState.sections.filter((s) => s !== activePlaylistSection);
  activePlaylistSection = "ALL";
  savePlaylistData();
  renderPlaylistView();
}
function togglePlaylistForm(force) {
  const box = document.getElementById("plAddFormCard");
  if (!box) return;
  const show = force !== undefined ? force : box.classList.contains("hidden");
  box.classList.toggle("hidden", !show);
  if (show && activePlaylistSection !== "ALL") {
    const sel = document.getElementById("plItemSection");
    if (sel) sel.value = activePlaylistSection;
  }
}
function togglePlaylistSourceFields() {
  const kind = document.getElementById("plItemSourceType")?.value || "url";
  document.getElementById("plUrlFieldWrap")?.classList.toggle("hidden", kind !== "url");
  document.getElementById("plFileFieldWrap")?.classList.toggle("hidden", kind !== "local");
}
async function savePlaylistItem() {
  const titleInput = document.getElementById("plItemTitle");
  const section = document.getElementById("plItemSection")?.value || playlistState.sections[0];
  const sourceType = document.getElementById("plItemSourceType")?.value || "url";
  const notes = (document.getElementById("plItemNotes")?.value || "").trim();
  let title = (titleInput?.value || "").trim();

  if (sourceType === "local") {
    const fileInput = document.getElementById("plLocalFileInput");
    const files = Array.from(fileInput?.files || []);
    if (!files.length) return alert("Choose at least 1 audio or video file from your device.");
    for (const file of files) {
      const mediaId = `plmedia_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isVideo = file.type.startsWith("video/") || /\.(mp4|webm|mkv|mov)$/i.test(file.name);
      await saveMediaFile(mediaId, { blob: file, mimeType: file.type || (isVideo ? "video/mp4" : "audio/mpeg"), name: file.name });
      playlistState.items.unshift({
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        section, title: title && files.length === 1 ? title : file.name.replace(/\.[^.]+$/, ""),
        kind: isVideo ? "local-video" : "local-audio", mediaId, notes, addedAt: new Date().toISOString()
      });
    }
    fileInput.value = "";
  } else {
    const url = (document.getElementById("plItemUrl")?.value || "").trim();
    if (!url) return alert("Paste a YouTube link or Audio/Video URL.");
    const yt = extractYouTubeInfo(url);
    const isAudioUrl = /\.(mp3|m4a|aac|ogg|wav|flac)(\?.*)?$/i.test(url);
    const kind = yt ? "youtube" : isAudioUrl ? "audio-url" : "video-url";
    if (!title) title = yt ? "YouTube Video / Lecture" : url.split("/").pop().split("?")[0] || "Media Track";
    playlistState.items.unshift({
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      section, title, kind, url, yt, notes, addedAt: new Date().toISOString()
    });
    document.getElementById("plItemUrl").value = "";
  }
  if (titleInput) titleInput.value = "";
  if (document.getElementById("plItemNotes")) document.getElementById("plItemNotes").value = "";
  savePlaylistData();
  togglePlaylistForm(false);
  renderPlaylistView();
}
function getFilteredPlaylistItems() {
  const q = (document.getElementById("plSearchInput")?.value || "").trim().toLowerCase();
  return playlistState.items.filter(
    (it) => (activePlaylistSection === "ALL" || it.section === activePlaylistSection) &&
      (!q || it.title.toLowerCase().includes(q) || (it.notes || "").toLowerCase().includes(q) || it.section.toLowerCase().includes(q))
  );
}
function renderPlaylistItems() {
  const listEl = document.getElementById("playlistItemsList");
  if (!listEl) return;
  const items = getFilteredPlaylistItems();
  if (!items.length) {
    listEl.innerHTML = `<div class="card empty-state">No tracks or videos in this section yet. Tap <strong>+ Add Track / Video</strong> above!</div>`;
    return;
  }
  listEl.innerHTML = items.map((it, idx) => {
    const isPlaying = it.id === activePlaylistItemId;
    const badge = it.kind === "youtube" ? "YouTube" : it.kind.includes("audio") ? "Audio" : "Video";
    return `<div class="pl-item-card ${isPlaying ? "playing" : ""}">
      <div class="pl-item-main" onclick="playPlaylistItem('${it.id}')">
        <div class="pl-play-badge">${isPlaying ? "&#9654; Playing" : `#${idx + 1}`}</div>
        <div style="min-width:0; flex:1;">
          <strong style="display:block; color:var(--edu-navy);">${escapeHtml(it.title)}</strong>
          <div style="font-size:0.78rem; color:var(--muted); display:flex; gap:8px; flex-wrap:wrap; margin-top:2px;">
            <span class="cat-pill" style="margin:0;">${escapeHtml(it.section)}</span>
            <span class="media-type-badge">${badge}</span>
            ${it.notes ? `<span>${escapeHtml(it.notes)}</span>` : ""}
          </div>
        </div>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <button class="btn btn-primary btn-sm" onclick="playPlaylistItem('${it.id}')">${isPlaying ? "Replay" : "&#9654; Play"}</button>
        <button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deletePlaylistItem('${it.id}')">Delete</button>
      </div>
    </div>`;
  }).join("");
}
async function playPlaylistItem(id) {
  const item = playlistState.items.find((i) => i.id === id);
  if (!item) return;
  activePlaylistItemId = id;
  if (activePlaylistBlobUrl) { URL.revokeObjectURL(activePlaylistBlobUrl); activePlaylistBlobUrl = null; }
  const stage = document.getElementById("plPlayerCard");
  const titleEl = document.getElementById("plNowPlayingTitle");
  const metaEl = document.getElementById("plNowPlayingMeta");
  const mount = document.getElementById("plPlayerMount");
  if (!stage || !mount) return;
  stage.classList.remove("hidden");
  titleEl.textContent = item.title;
  metaEl.textContent = `${item.section} • ${item.kind.toUpperCase()}`;
  mount.innerHTML = "";
  if (item.kind === "youtube") {
    const yt = item.yt || extractYouTubeInfo(item.url);
    const embedSrc = yt?.videoId
      ? `https://www.youtube-nocookie.com/embed/${yt.videoId}?autoplay=1&playsinline=1&rel=0${yt.listId ? `&list=${yt.listId}` : ""}`
      : yt?.listId ? `https://www.youtube-nocookie.com/embed/videoseries?list=${yt.listId}&autoplay=1` : item.url;
    mount.innerHTML = `<div class="pl-video-wrap"><iframe src="${embedSrc}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  } else if (item.kind === "local-audio" || item.kind === "local-video") {
    const rec = await getMediaFile(item.mediaId);
    if (!rec || (!rec.blob && !rec.dataUrl)) { mount.innerHTML = `<div class="auth-error">Media file not found in local storage.</div>`; return; }
    const src = rec.blob ? (activePlaylistBlobUrl = URL.createObjectURL(rec.blob)) : rec.dataUrl;
    const tag = item.kind === "local-video" ? "video" : "audio";
    mount.innerHTML = `<${tag} id="plNativeMedia" src="${src}" controls autoplay playsinline style="width:100%; max-height:360px; border-radius:8px; background:#000;"></${tag}>`;
    attachNativePlayerListeners();
  } else if (item.kind === "audio-url") {
    mount.innerHTML = `<audio id="plNativeMedia" src="${escapeHtml(item.url)}" controls autoplay style="width:100%;"></audio>`;
    attachNativePlayerListeners();
  } else {
    mount.innerHTML = `<video id="plNativeMedia" src="${escapeHtml(item.url)}" controls autoplay playsinline style="width:100%; max-height:360px; border-radius:8px; background:#000;"></video>`;
    attachNativePlayerListeners();
  }
  renderPlaylistItems();
  stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function attachNativePlayerListeners() {
  const media = document.getElementById("plNativeMedia");
  if (!media) return;
  media.loop = playlistLoop;
  media.onended = () => { if (!playlistLoop && playlistAutoNext) playNextPlaylistItem(); };
}
function playNextPlaylistItem(step = 1) {
  const list = getFilteredPlaylistItems();
  if (!list.length) return;
  if (playlistShuffle && list.length > 1) {
    const others = list.filter((i) => i.id !== activePlaylistItemId);
    playPlaylistItem(others[Math.floor(Math.random() * others.length)].id);
    return;
  }
  const idx = list.findIndex((i) => i.id === activePlaylistItemId);
  playPlaylistItem(list[idx === -1 ? 0 : (idx + step + list.length) % list.length].id);
}
function togglePlaylistFlag(flag) {
  if (flag === "auto") playlistAutoNext = !playlistAutoNext;
  if (flag === "shuffle") playlistShuffle = !playlistShuffle;
  if (flag === "loop") { playlistLoop = !playlistLoop; const m = document.getElementById("plNativeMedia"); if (m) m.loop = playlistLoop; }
  renderPlaylistView();
}
function stopPlaylistPlayer() {
  activePlaylistItemId = null;
  if (activePlaylistBlobUrl) { URL.revokeObjectURL(activePlaylistBlobUrl); activePlaylistBlobUrl = null; }
  const mount = document.getElementById("plPlayerMount");
  if (mount) mount.innerHTML = "";
  document.getElementById("plPlayerCard")?.classList.add("hidden");
  renderPlaylistItems();
}
async function deletePlaylistItem(id) {
  const item = playlistState.items.find((i) => i.id === id);
  if (!item || !confirm(`Delete "${item.title}" from playlist?`)) return;
  if (item.mediaId && typeof deleteMediaFile === "function") await deleteMediaFile(item.mediaId);
  if (activePlaylistItemId === id) stopPlaylistPlayer();
  playlistState.items = playlistState.items.filter((i) => i.id !== id);
  savePlaylistData();
  renderPlaylistView();
}

/* -------------------- 2. DAILY TOP 20 TRENDING NEWS -------------------- */
const NEWS_CACHE_KEY = "lithium_top20_news_cache_v1";
let activeNewsCategory = "top";
let currentNewsArticles = [];
const NEWS_SOURCES = {
  top: { okSection: "Top Stories", rss: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en", saurav: "general" },
  india: { okSection: "India", rss: "https://news.google.com/rss/headlines/section/geo/India?hl=en-IN&gl=IN&ceid=IN:en", saurav: "general" },
  world: { okSection: "World", rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx1YlY4U0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en", saurav: "general" },
  business: { okSection: "Business", rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en", saurav: "business" },
  tech: { okSection: "Technology", rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en", saurav: "technology" },
  science: { okSection: "Science", rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp0Y1RjU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en", saurav: "science" },
  sports: { okSection: "Sports", rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp1ZEdvU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en", saurav: "sports" }
};
function initNewsView() {
  const cached = getCachedNews(activeNewsCategory);
  if (cached && cached.articles?.length && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
    currentNewsArticles = cached.articles; renderNewsList(cached.sourceLabel, cached.fetchedAt); return;
  }
  loadTop20News(activeNewsCategory);
}
function getCachedNews(cat) { try { return JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "{}")[cat] || null; } catch { return null; } }
function setCachedNews(cat, articles, sourceLabel) {
  try { const m = JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "{}"); m[cat] = { articles, sourceLabel, fetchedAt: Date.now() }; localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(m)); } catch {}
}
function selectNewsCategory(cat, btn) {
  activeNewsCategory = cat;
  document.querySelectorAll("#newsCategoryBar .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
  loadTop20News(cat, true);
}
function cleanNewsText(str) { return String(str || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(); }
async function fetchRssViaBridge(rssUrl) {
  try {
    const r = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`);
    if (r.ok) {
      const d = await r.json();
      if (d.status === "ok" && Array.isArray(d.items) && d.items.length) {
        return d.items.map((it) => ({
          title: cleanNewsText(it.title), summary: cleanNewsText(it.description || it.content),
          link: it.link, source: it.author || (it.title.includes(" - ") ? it.title.split(" - ").pop() : "News"),
          pubDate: it.pubDate || "", image: it.thumbnail || ""
        }));
      }
    }
  } catch {}
  const r2 = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`);
  if (!r2.ok) throw new Error("RSS fetch failed");
  const doc = new DOMParser().parseFromString(await r2.text(), "text/xml");
  return Array.from(doc.querySelectorAll("item")).map((n) => {
    const rawTitle = n.querySelector("title")?.textContent || "";
    const srcEl = n.querySelector("source")?.textContent || (rawTitle.includes(" - ") ? rawTitle.split(" - ").pop() : "News");
    return {
      title: cleanNewsText(rawTitle), summary: cleanNewsText(n.querySelector("description")?.textContent || ""),
      link: n.querySelector("link")?.textContent || "", source: cleanNewsText(srcEl),
      pubDate: n.querySelector("pubDate")?.textContent || "", image: ""
    };
  });
}
async function loadTop20News(cat = activeNewsCategory, force = false) {
  const st = document.getElementById("newsStatusLine"), listEl = document.getElementById("newsListContainer");
  if (!listEl) return;
  if (!force) {
    const cached = getCachedNews(cat);
    if (cached && cached.articles?.length && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
      currentNewsArticles = cached.articles; renderNewsList(cached.sourceLabel, cached.fetchedAt); return;
    }
  }
  if (st) st.textContent = "Fetching today's Top 20 trending headlines...";
  listEl.innerHTML = `<div class="card empty-state">Loading daily Top 20 trending news...</div>`;
  const cfg = NEWS_SOURCES[cat] || NEWS_SOURCES.top;
  let articles = [], sourceLabel = "Live Feed";
  try { const rssItems = await fetchRssViaBridge(cfg.rss); if (rssItems.length) { articles = rssItems; sourceLabel = "Google News India"; } } catch {}
  if (articles.length < 15) {
    try {
      const res = await fetch("https://ok.surf/api/v1/cors/news-feed");
      if (res.ok) {
        const data = await res.json();
        const sectionItems = data?.[cfg.okSection] || data?.World || Object.values(data || {}).flat();
        if (Array.isArray(sectionItems) && sectionItems.length) {
          const mapped = sectionItems.map((it) => ({ title: cleanNewsText(it.title), summary: "", link: it.link, source: it.source || "News", pubDate: "Today", image: it.og || "" }));
          articles = articles.length ? [...articles, ...mapped] : mapped;
          sourceLabel = articles.length ? "Top Headlines" : "Live Headlines";
        }
      }
    } catch {}
  }
  if (articles.length < 10) {
    try {
      const res = await fetch(`https://saurav.tech/NewsAPI/top-headlines/category/${cfg.saurav}/in.json`);
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.articles) && d.articles.length) {
          articles = [...articles, ...d.articles.map((a) => ({ title: cleanNewsText(a.title), summary: cleanNewsText(a.description || a.content), link: a.url, source: a.source?.name || "News", pubDate: a.publishedAt || "", image: a.urlToImage || "" }))];
          sourceLabel = "Headlines Feed";
        }
      }
    } catch {}
  }
  const seen = new Set(), top20 = [];
  for (const a of articles) {
    const norm = a.title.toLowerCase().slice(0, 65);
    if (!a.title || seen.has(norm)) continue;
    seen.add(norm); top20.push(a);
    if (top20.length >= 20) break;
  }
  if (top20.length) { currentNewsArticles = top20; setCachedNews(cat, top20, sourceLabel); renderNewsList(sourceLabel, Date.now()); }
  else {
    const cached = getCachedNews(cat);
    if (cached && cached.articles?.length) { currentNewsArticles = cached.articles; renderNewsList(`${cached.sourceLabel} (Offline Cache)`, cached.fetchedAt); }
    else { if (st) st.textContent = "Could not load live news right now."; listEl.innerHTML = `<div class="card empty-state">Unable to fetch news. Check internet and tap <strong>Refresh</strong>.</div>`; }
  }
}
function renderNewsList(sourceLabel = "Live", fetchedAt = Date.now()) {
  const st = document.getElementById("newsStatusLine"), listEl = document.getElementById("newsListContainer");
  const q = (document.getElementById("newsSearchInput")?.value || "").trim().toLowerCase();
  const filtered = currentNewsArticles.filter((a) => !q || a.title.toLowerCase().includes(q) || (a.source || "").toLowerCase().includes(q) || (a.summary || "").toLowerCase().includes(q));
  if (st) st.textContent = `Showing Top ${filtered.length} Trending Stories • ${sourceLabel} • Updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  if (!filtered.length) { listEl.innerHTML = `<div class="card empty-state">No matching headlines found.</div>`; return; }
  listEl.innerHTML = filtered.map((a, idx) => {
    const rank = currentNewsArticles.indexOf(a) + 1;
    const dateStr = a.pubDate && a.pubDate !== "Today" ? formatDateSafe(a.pubDate) : "Trending Today";
    return `<div class="news-card">
      <div class="news-rank">#${rank}</div>
      <div style="flex:1; min-width:0;">
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:5px;">
          <span class="cat-pill" style="margin:0;">${escapeHtml(a.source || "Trending")}</span>
          <span style="font-size:0.76rem; color:var(--muted);">${escapeHtml(dateStr)}</span>
        </div>
        <h3 style="font-size:1rem; color:var(--edu-navy); margin-bottom:6px; line-height:1.4;">${escapeHtml(a.title)}</h3>
        ${a.summary && a.summary !== a.title ? `<p style="font-size:0.86rem; color:#334155; margin-bottom:10px;">${escapeHtml(a.summary.slice(0, 220))}${a.summary.length > 220 ? "..." : ""}</p>` : ""}
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${a.link ? `<a href="${escapeHtml(a.link)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="text-decoration:none;">Read Full Story &#8599;</a>` : ""}
          <button class="btn btn-amber btn-sm" onclick="saveNewsToImportantGk(${idx})">&#11088; Save to GK</button>
        </div>
      </div>
      ${a.image ? `<img src="${escapeHtml(a.image)}" alt="" class="news-thumb" onerror="this.style.display='none'" />` : ""}
    </div>`;
  }).join("");
}
function formatDateSafe(d) {
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? String(d) : dt.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
function saveNewsToImportantGk(filteredIdx) {
  const q = (document.getElementById("newsSearchInput")?.value || "").trim().toLowerCase();
  const filtered = currentNewsArticles.filter((a) => !q || a.title.toLowerCase().includes(q) || (a.source || "").toLowerCase().includes(q) || (a.summary || "").toLowerCase().includes(q));
  const item = filtered[filteredIdx];
  if (!item || typeof importantQs === "undefined") return;
  if (importantQs.some((iq) => iq.text.trim() === item.title.trim())) return alert("Already saved in Important Questions (GS / GK)!");
  importantQs.unshift({
    id: `imp_${Date.now()}`, subject: "GS / GK", type: "note", tag: `Current Affairs • ${item.source || "News"}`,
    text: item.title, directAnswer: item.source || "Current Affairs", explanation: item.summary || item.link || "", savedAt: new Date().toISOString()
  });
  if (typeof saveImportantStorage === "function") saveImportantStorage();
  alert("Saved to Important Questions (GS / GK)!");
}

/* -------------------- 3. LITHIUM AI (CHAT, VISION, PDF & TEXT-TO-IMAGE) -------------------- */
const AI_KEY_STORE = "lithium_gemini_api_key_v1";
const AI_MODEL_STORE = "lithium_gemini_model_v1";
const AI_DEFAULT_MODELS = [
  "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash",
  "gemini-3.1-flash-lite", "gemini-helium", "gemini-4-hydrogen", "gemini-3-flash-preview"
];
const AI_IMAGE_MODELS = [
  "gemini-3.1-flash-image", "gemini-2.5-flash-image", "gemini-2.0-flash-exp-image-generation"
];

const LITHIUM_AI_SYSTEM_PROMPT = `You are LITHIUM (LITHIUM AI), an advanced, accurate, and friendly all-purpose AI assistant built inside the LITHIUM app.
Strict identity rules:
1. Your name is LITHIUM (or LITHIUM AI). Never identify yourself as Gemini, ChatGPT, Claude, Llama, or any other third-party assistant name.
2. You can answer anything across all topics: coding, mathematics, SSC/competitive exams, science, history, writing, translations, and analyzing uploaded images or PDFs.
3. For math expressions, write clean readable Unicode notation (√3, x^2, ×, ÷, ≤, ≥, π, θ, °, ⇒) and avoid unnecessary raw LaTeX $ delimiters whenever possible.
4. Today's date context: ${new Date().toDateString()}.`;

const AI_STARTER_PROMPTS = [
  "Explain Trigonometry identities & shortcuts for SSC CGL with solved examples",
  "Generate an image of a futuristic watch dial glowing in deep space",
  "Write a clean Python script to fetch JSON data and save it to CSV",
  "Give me today's top current affairs concepts to revise for GK"
];

let aiThreads = [];
let activeAiThreadId = null;
let aiWebSearchEnabled = false;
let aiImageModeEnabled = false;
let aiPendingAttachment = null;
let aiSessionAttachments = {};
let aiIsGenerating = false;
let aiAbortController = null;

function getAiStoredKey() { try { return (localStorage.getItem(AI_KEY_STORE) || "").trim(); } catch { return ""; } }
function getAiStoredModel() { try { return localStorage.getItem(AI_MODEL_STORE) || "auto"; } catch { return "auto"; } }
function detectAiProvider(key) {
  if (/^gsk_/i.test(key)) return "groq";
  if (/^sk-or-/i.test(key)) return "openrouter";
  return "google";
}
function aiCopyTextSafe(text, btn, successLabel) {
  if (typeof copyTextToClipboardSafe === "function") return copyTextToClipboardSafe(text, btn, successLabel);
  navigator.clipboard?.writeText(text).catch(() => {});
  if (btn) { const old = btn.innerHTML; btn.innerHTML = successLabel || "Copied!"; setTimeout(() => { btn.innerHTML = old; }, 1800); }
}
function aiReadFileBytes(file) {
  if (typeof readFileAsUint8Array === "function") return readFileAsUint8Array(file);
  return file.arrayBuffer().then((b) => new Uint8Array(b));
}
function aiBytesToBase64(uint8) {
  if (typeof uint8ToBase64 === "function") return uint8ToBase64(uint8);
  let bin = "";
  for (let i = 0; i < uint8.length; i += 0x8000) bin += String.fromCharCode.apply(null, uint8.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 45000, parentSignal = null) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("Request timed out (slow connection).")), timeoutMs);
  const onAbort = () => ctrl.abort(parentSignal?.reason || new Error("Cancelled"));
  if (parentSignal) {
    if (parentSignal.aborted) { clearTimeout(timer); throw parentSignal.reason || new Error("Cancelled"); }
    parentSignal.addEventListener("abort", onAbort, { once: true });
  }
  try { return await fetch(url, { ...options, signal: ctrl.signal }); }
  finally { clearTimeout(timer); if (parentSignal) parentSignal.removeEventListener("abort", onAbort); }
}

function resetAiGeneratingState() {
  if (aiAbortController) { try { aiAbortController.abort(new Error("Cancelled")); } catch {} aiAbortController = null; }
  aiIsGenerating = false;
  const sendBtn = document.getElementById("aiSendBtn");
  if (sendBtn) { sendBtn.disabled = false; sendBtn.innerHTML = "Send &#10148;"; }
}

async function aiDiscoverModels(apiKey) {
  const res = await fetchWithTimeout("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": apiKey } }, 15000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  const models = (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((id) => /(flash|helium|hydrogen)/i.test(id) && !/(tts|live|audio|image|omni|robotics)/i.test(id));
  models.sort((a, b) => b.localeCompare(a));
  return models;
}

function getAiThreadsKey() { return typeof userKey === "function" && currentUser ? userKey("ai_chats_v1") : "lithium_guest_ai_chats_v1"; }
function loadAiThreads() {
  try { const raw = JSON.parse(localStorage.getItem(getAiThreadsKey()) || "[]"); aiThreads = Array.isArray(raw) ? raw : []; } catch { aiThreads = []; }
  if (!aiThreads.length) { const t = createEmptyAiThread("New Chat"); aiThreads = [t]; activeAiThreadId = t.id; }
  else if (!activeAiThreadId || !aiThreads.some((t) => t.id === activeAiThreadId)) activeAiThreadId = aiThreads[0].id;
}
function createEmptyAiThread(title = "New Chat") {
  return { id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, title, updatedAt: new Date().toISOString(), messages: [] };
}
function saveAiThreads() {
  try {
    const trimmed = aiThreads.slice(0, 20).map((t) => ({ ...t, messages: (t.messages || []).slice(-40) }));
    localStorage.setItem(getAiThreadsKey(), JSON.stringify(trimmed));
  } catch {}
}
function getActiveAiThread() { return aiThreads.find((t) => t.id === activeAiThreadId) || aiThreads[0]; }

function syncAiWebSearchButton() {
  const btn = document.getElementById("aiWebSearchBtn");
  if (!btn) return;
  btn.className = `btn btn-sm ${aiWebSearchEnabled ? "btn-save" : "btn-outline"}`;
  btn.innerHTML = aiWebSearchEnabled ? "&#127760; Web Search: ON" : "&#127760; Web Search: OFF";
}

function syncAiImageModeButton() {
  const btn = document.getElementById("aiImageModeBtn");
  const inp = document.getElementById("aiChatInput");
  if (btn) {
    btn.className = `btn btn-sm ${aiImageModeEnabled ? "btn-amber" : "btn-outline"}`;
    btn.innerHTML = aiImageModeEnabled ? "&#127912; Image Mode: ON" : "&#127912; Image Mode: OFF";
  }
  if (inp) {
    inp.placeholder = aiImageModeEnabled
      ? "Describe the image to create (e.g., Golden lion in cyberpunk city)..."
      : "Ask LITHIUM anything, or say 'Generate an image of...'";
  }
}

function toggleAiImageMode() {
  aiImageModeEnabled = !aiImageModeEnabled;
  syncAiImageModeButton();
}

function initLithiumAiView() {
  resetAiGeneratingState();
  loadAiThreads();
  syncAiKeyInputs();
  syncAiWebSearchButton();
  syncAiImageModeButton();
  renderAiThreadSelector();
  renderAiMessages();
}

function syncAiKeyInputs() {
  const key = getAiStoredKey(), model = getAiStoredModel();
  const inp = document.getElementById("aiApiKeyInput"), sel = document.getElementById("aiModelSelect"), pill = document.getElementById("aiStatusPill");
  if (inp) { inp.value = key; inp.placeholder = "Paste free key: AQ..., AIza..., gsk_... (Groq), or sk-or-... (OpenRouter)"; }
  if (sel) sel.value = model;

  const settingsBox = document.getElementById("aiKeySettingsBox");
  if (settingsBox && !settingsBox.querySelector(".ai-free-providers-tip")) {
    const tip = document.createElement("div");
    tip.className = "ai-free-providers-tip";
    tip.style.cssText = "font-size:0.78rem; color:#334155; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:8px 10px; margin-top:10px; line-height:1.5;";
    tip.innerHTML = `<strong>Supported Free Keys (No Card Needed):</strong>
      • <a href="https://console.groq.com/keys" target="_blank" rel="noopener" style="color:var(--edu-blue); font-weight:700;">Groq Free Key (gsk_...) &#8599;</a>
      • <a href="https://openrouter.ai/keys" target="_blank" rel="noopener" style="color:var(--edu-blue); font-weight:700;">OpenRouter Free Key (sk-or-...) &#8599;</a>
      • <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--edu-blue); font-weight:700;">AI Studio Key (AQ. / AIza) &#8599;</a>`;
    settingsBox.appendChild(tip);
  }

  if (pill) {
    if (key) {
      const prov = detectAiProvider(key);
      if (prov === "groq") pill.textContent = "LITHIUM Core (Turbo)";
      else if (prov === "openrouter") pill.textContent = "LITHIUM Core (Cloud)";
      else {
        const labelMap = { auto: "LITHIUM Core Ready", "gemini-3.8-flash": "LITHIUM 3.8 Ready", "gemini-3.6-flash": "LITHIUM 3.6 Ready", "gemini-3.5-flash-lite": "LITHIUM 3.5 Lite Ready", "gemini-3.1-flash-lite": "LITHIUM 3.1 Ready" };
        pill.textContent = labelMap[model] || "LITHIUM Core Ready";
      }
      pill.className = "ai-status-pill online";
    } else {
      pill.textContent = "Add Key for Full AI";
      pill.className = "ai-status-pill offline";
    }
  }
}

function toggleAiKeySetup(force) {
  const box = document.getElementById("aiKeySettingsBox");
  if (!box) return;
  const show = force !== undefined ? force : box.classList.contains("hidden");
  box.classList.toggle("hidden", !show);
  if (show) syncAiKeyInputs();
}
function toggleAiKeyVisibility() { const inp = document.getElementById("aiApiKeyInput"); if (inp) inp.type = inp.type === "password" ? "text" : "password"; }
function saveAiKeyFromChat() {
  const key = (document.getElementById("aiApiKeyInput")?.value || "").trim(), model = document.getElementById("aiModelSelect")?.value || "auto", st = document.getElementById("aiKeyTestStatus");
  if (!key) { if (st) { st.style.color = "var(--red)"; st.textContent = "Please paste a valid API key first."; } return; }
  localStorage.setItem(AI_KEY_STORE, key); localStorage.setItem(AI_MODEL_STORE, model);
  if (typeof initGeminiUi === "function") initGeminiUi();
  syncAiKeyInputs(); renderAiMessages();
  if (st) { st.style.color = "var(--green)"; st.textContent = "✓ LITHIUM AI Core Key saved! You can ask anything now."; }
}
function clearAiKeyFromChat() {
  localStorage.removeItem(AI_KEY_STORE);
  const inp = document.getElementById("aiApiKeyInput"); if (inp) inp.value = "";
  if (typeof initGeminiUi === "function") initGeminiUi();
  syncAiKeyInputs(); renderAiMessages();
  const st = document.getElementById("aiKeyTestStatus"); if (st) { st.style.color = "var(--muted)"; st.textContent = "Key removed."; }
}
async function testAiKeyFromChat() {
  const key = (document.getElementById("aiApiKeyInput")?.value || getAiStoredKey()).trim(), st = document.getElementById("aiKeyTestStatus");
  if (!key) { st.style.color = "var(--red)"; st.textContent = "Enter an API Key first."; return; }
  st.style.color = "var(--edu-navy)"; st.textContent = "Testing connection to LITHIUM AI Core...";
  try {
    await callLithiumAiChatApi(key, [{ role: "user", parts: [{ text: "Reply with OK" }] }], { useWebSearch: false, thinkingLevel: "LOW" });
    localStorage.setItem(AI_KEY_STORE, key); localStorage.setItem(AI_MODEL_STORE, document.getElementById("aiModelSelect")?.value || "auto");
    if (typeof initGeminiUi === "function") initGeminiUi();
    syncAiKeyInputs(); renderAiMessages();
    st.style.color = "var(--green)"; st.textContent = "✓ Connected! LITHIUM AI is online and ready.";
  } catch (err) {
    st.style.color = "var(--red)"; st.textContent = "Connection failed: " + err.message;
  }
}

function renderAiThreadSelector() {
  const sel = document.getElementById("aiThreadSelect"); if (!sel) return;
  sel.innerHTML = aiThreads.map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === activeAiThreadId ? "selected" : ""}>${escapeHtml(t.title || "New Chat")} (${(t.messages || []).length})</option>`).join("");
}
function startNewAiChat() {
  resetAiGeneratingState(); if (!aiThreads.length) loadAiThreads();
  const cur = getActiveAiThread();
  if (cur && (!cur.messages || !cur.messages.length)) { renderAiMessages(); document.getElementById("aiChatInput")?.focus(); return; }
  const t = createEmptyAiThread("New Chat"); aiThreads.unshift(t); activeAiThreadId = t.id;
  saveAiThreads(); renderAiThreadSelector(); renderAiMessages(); document.getElementById("aiChatInput")?.focus();
}
function switchAiThread(id) {
  resetAiGeneratingState(); if (!aiThreads.some((t) => t.id === id)) return;
  activeAiThreadId = id; renderAiThreadSelector(); renderAiMessages();
}
function deleteActiveAiThread() {
  resetAiGeneratingState(); if (!aiThreads.length) loadAiThreads();
  if (aiThreads.length <= 1) { aiThreads[0].messages = []; aiThreads[0].title = "New Chat"; }
  else { if (!confirm("Delete this chat thread?")) return; aiThreads = aiThreads.filter((t) => t.id !== activeAiThreadId); activeAiThreadId = aiThreads[0].id; }
  saveAiThreads(); renderAiThreadSelector(); renderAiMessages();
}
function toggleAiWebSearch() { aiWebSearchEnabled = !aiWebSearchEnabled; syncAiWebSearchButton(); }

async function handleAiAttachment(event) {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    if (file.type.startsWith("image/")) {
      const dataUrl = typeof compressImageFile === "function" ? await compressImageFile(file, 1280, 0.82) : await readFileAsDataUrl(file);
      aiPendingAttachment = { name: file.name, mimeType: "image/jpeg", base64: dataUrl.split(",")[1], kind: "image" };
    } else if (/pdf$/i.test(file.name) || file.type === "application/pdf") {
      const bytes = await aiReadFileBytes(file);
      if (bytes.length > 14 * 1024 * 1024) throw new Error("Please choose a PDF under 14 MB.");
      aiPendingAttachment = { name: file.name, mimeType: "application/pdf", base64: aiBytesToBase64(bytes), bytes, kind: "pdf" };
    } else throw new Error("Only Image or PDF files are supported.");
    document.getElementById("aiAttachLabel").textContent = `${aiPendingAttachment.kind === "image" ? "🖼️" : "📄"} Attached: ${file.name}`;
    document.getElementById("aiAttachPreviewBar").classList.remove("hidden");
  } catch (err) { alert("Attachment error: " + err.message); } finally { event.target.value = ""; }
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error("Could not read file.")); r.readAsDataURL(file); });
}
function clearAiAttachment() { aiPendingAttachment = null; document.getElementById("aiAttachPreviewBar")?.classList.add("hidden"); const lbl = document.getElementById("aiAttachLabel"); if (lbl) lbl.textContent = ""; }
function useAiStarterPrompt(idx) { const txt = AI_STARTER_PROMPTS[idx], inp = document.getElementById("aiChatInput"); if (!txt || !inp) return; inp.value = txt; sendLithiumAiMessage(); }
function handleAiInputKeydown(e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendLithiumAiMessage(); } }

function renderAiMessages(showTyping = false) {
  const box = document.getElementById("aiChatMessages"); if (!box) return;
  const thread = getActiveAiThread(), msgs = thread?.messages || [], logoSrc = getCurrentAppLogoSrc();

  if (!msgs.length && !showTyping) {
    const hasKey = !!getAiStoredKey();
    box.innerHTML = `
      <div class="ai-welcome-box">
        <div class="ai-app-banner">
          <img id="aiBannerLogo" src="${escapeHtml(logoSrc)}" alt="LITHIUM" />
          <div>
            <strong>LITHIUM AI</strong>
            <span>Answers • Vision • Image Creation</span>
          </div>
        </div>
        <h3>Ask LITHIUM Anything</h3>
        <p>Full conversational AI for Mathematics, SSC Exams, Coding, Science, Writing, Images, PDFs &amp; Text-to-Image generation.</p>
        ${!hasKey ? `<div class="ai-key-callout">
          <strong>One-time setup:</strong> Connect a free API key in <strong>&#9881; Key &amp; Brain</strong> to unlock full LITHIUM AI (image generation works even without a key).
          <div style="margin-top:8px;"><button class="btn btn-amber btn-sm" onclick="toggleAiKeySetup(true)">&#9881; Connect Free Key Now</button></div>
        </div>` : ""}
        <div class="ai-starters-grid">
          ${AI_STARTER_PROMPTS.map((p, i) => `<button type="button" class="ai-starter-chip" onclick="useAiStarterPrompt(${i})">${escapeHtml(p)}</button>`).join("")}
        </div>
      </div>`;
    return;
  }

  let html = msgs.map((m, idx) => {
    if (m.role === "user") {
      return `<div class="ai-msg user"><div class="ai-bubble user">
        ${m.attachmentName ? `<div class="ai-msg-attach">${m.attachmentKind === "image" ? "&#128444;" : "&#128196;"} ${escapeHtml(m.attachmentName)}</div>` : ""}
        <div style="white-space:pre-wrap;">${escapeHtml(m.text)}</div>
      </div></div>`;
    }
    const sourcesHtml = Array.isArray(m.sources) && m.sources.length
      ? `<div class="ai-sources-row"><span>Sources:</span> ${m.sources.map((s) => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener" class="ai-source-chip">${escapeHtml(s.title || "Source")} &#8599;</a>`).join("")}</div>` : "";
    const genImgSrc = aiSessionAttachments[`img_${m.id}`] || m.imageUrl || "";
    const imgHtml = genImgSrc
      ? `<div class="ai-gen-img-wrap">
           <img src="${escapeHtml(genImgSrc)}" alt="LITHIUM Generated Image" class="ai-gen-img" onclick="openAiGenImgLightbox(${idx})" />
           <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
             <button type="button" class="btn btn-primary btn-sm" onclick="downloadAiGenImage(${idx})">&#11015; Download Image</button>
             <button type="button" class="btn btn-outline btn-sm" onclick="openAiGenImgLightbox(${idx})">&#128269; Fullscreen</button>
           </div>
         </div>` : "";
    const setupBtn = m.needsKeySetup
      ? `<div style="margin-top:8px;"><button type="button" class="btn btn-amber btn-sm" onclick="toggleAiKeySetup(true)">&#9881; Key &amp; Brain</button></div>` : "";
    return `<div class="ai-msg model">
      <div class="ai-avatar"><img src="${escapeHtml(logoSrc)}" class="ai-avatar-img" alt="LITHIUM" /></div>
      <div class="ai-bubble model">
        <div class="ai-bubble-head">
          <strong>LITHIUM AI</strong>
          <div style="display:flex; gap:6px;">
            <button type="button" class="ai-mini-act" onclick="copyAiMessage(${idx})">&#128203; Copy</button>
            <button type="button" class="ai-mini-act" onclick="saveAiMsgToImportant(${idx})">&#11088; Save</button>
          </div>
        </div>
        ${m.text ? `<div class="ai-md-body">${formatLithiumAiMarkdown(m.text)}</div>` : ""}
        ${imgHtml}
        ${sourcesHtml}
        ${setupBtn}
      </div>
    </div>`;
  }).join("");

  if (showTyping) {
    html += `<div class="ai-msg model">
      <div class="ai-avatar"><img src="${escapeHtml(logoSrc)}" class="ai-avatar-img" alt="LITHIUM" /></div>
      <div class="ai-bubble model"><div class="ai-typing-dots"><span></span><span></span><span></span></div></div>
    </div>`;
  }
  box.innerHTML = html;
  box.scrollTop = box.scrollHeight;
}

function openAiGenImgLightbox(idx) {
  const m = getActiveAiThread()?.messages?.[idx]; if (!m) return;
  const src = aiSessionAttachments[`img_${m.id}`] || m.imageUrl; if (!src) return;
  document.getElementById("lightboxTitle").textContent = "LITHIUM Generated Image";
  document.getElementById("lightboxImg").src = src;
  document.getElementById("imgLightbox").classList.remove("hidden");
}
async function downloadAiGenImage(idx) {
  const m = getActiveAiThread()?.messages?.[idx]; if (!m) return;
  const src = aiSessionAttachments[`img_${m.id}`] || m.imageUrl; if (!src) return;
  try {
    if (src.startsWith("data:")) {
      const a = document.createElement("a"); a.href = src; a.download = `lithium_image_${Date.now()}.png`; a.click(); return;
    }
    const r = await fetch(src); const blob = await r.blob();
    const u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = `lithium_image_${Date.now()}.png`; a.click(); URL.revokeObjectURL(u);
  } catch { window.open(src, "_blank", "noopener"); }
}

function formatLithiumAiMarkdown(rawText) {
  let text = String(rawText || "");
  const codeBlocks = [];
  text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length, escapedCode = escapeHtml(code.replace(/\n$/, ""));
    codeBlocks.push(`<div class="ai-code-block"><div class="ai-code-head"><span>${escapeHtml(lang || "code")}</span><button type="button" class="ai-code-copy" onclick="copyAiCodeBlock(this)">Copy</button></div><pre><code>${escapedCode}</code></pre></div>`);
    return `@@CODEBLOCK_${idx}@@`;
  });
  const inlineCodes = [];
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length; inlineCodes.push(`<code class="ai-inline-code">${escapeHtml(code)}</code>`); return `@@INLINECODE_${idx}@@`;
  });
  text = typeof formatMathHtml === "function" ? formatMathHtml(text) : escapeHtml(text);
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--edu-blue); font-weight:600;">$1</a>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  const lines = text.split("\n"), out = [];
  let inUl = false, inOl = false;
  const closeLists = () => { if (inUl) { out.push("</ul>"); inUl = false; } if (inOl) { out.push("</ol>"); inOl = false; } };
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^@@CODEBLOCK_\d+@@$/.test(trimmed)) { closeLists(); out.push(trimmed); continue; }
    if (/^---+$/.test(trimmed)) { closeLists(); out.push("<hr>"); continue; }
    const h3 = trimmed.match(/^###\s+(.+)$/); if (h3) { closeLists(); out.push(`<h4>${h3[1]}</h4>`); continue; }
    const h2 = trimmed.match(/^##\s+(.+)$/); if (h2) { closeLists(); out.push(`<h3>${h2[1]}</h3>`); continue; }
    const h1 = trimmed.match(/^#\s+(.+)$/); if (h1) { closeLists(); out.push(`<h3>${h1[1]}</h3>`); continue; }
    const bq = trimmed.match(/^&gt;\s+(.+)$/); if (bq) { closeLists(); out.push(`<blockquote>${bq[1]}</blockquote>`); continue; }
    const ul = trimmed.match(/^[-*]\s+(.+)$/);
    if (ul) { if (inOl) { out.push("</ol>"); inOl = false; } if (!inUl) { out.push("<ul>"); inUl = true; } out.push(`<li>${ul[1]}</li>`); continue; }
    const ol = trimmed.match(/^\d+\.\s+(.+)$/);
    if (ol) { if (inUl) { out.push("</ul>"); inUl = false; } if (!inOl) { out.push("<ol>"); inOl = true; } out.push(`<li>${ol[1]}</li>`); continue; }
    closeLists();
    out.push(trimmed ? `<p>${line}</p>` : "");
  }
  closeLists();
  let html = out.join("");
  html = html.replace(/@@INLINECODE_(\d+)@@/g, (_, i) => inlineCodes[Number(i)] || "");
  html = html.replace(/@@CODEBLOCK_(\d+)@@/g, (_, i) => codeBlocks[Number(i)] || "");
  return html;
}
function copyAiCodeBlock(btn) { aiCopyTextSafe(btn?.closest(".ai-code-block")?.querySelector("code")?.textContent || "", btn, "Copied!"); }
function copyAiMessage(idx) { const m = getActiveAiThread()?.messages?.[idx]; if (!m) return; aiCopyTextSafe(m.text || m.imageUrl || "", null); alert("LITHIUM AI response copied!"); }
function saveAiMsgToImportant(idx) {
  const thread = getActiveAiThread(), msg = thread?.messages?.[idx]; if (!msg || typeof importantQs === "undefined") return;
  const prevUser = idx > 0 && thread.messages[idx - 1]?.role === "user" ? thread.messages[idx - 1].text : "LITHIUM AI Note";
  importantQs.unshift({ id: `imp_${Date.now()}`, subject: "GS / GK", type: "note", tag: "LITHIUM AI", text: prevUser.slice(0, 240), directAnswer: "Saved from LITHIUM AI", explanation: (msg.text || msg.imageUrl || "").slice(0, 2000), savedAt: new Date().toISOString() });
  if (typeof saveImportantStorage === "function") saveImportantStorage();
  alert("Saved to Important Questions!");
}

function isImageGenerationRequest(prompt) {
  if (aiImageModeEnabled) return true;
  const p = prompt.trim();
  return /^(?:\/img|\/image)\b/i.test(p) ||
    /^(?:please\s+)?(?:generate|create|draw|make|paint|render|design|imagine)\s+(?:me\s+)?(?:an?\s+)?(?:ai\s+)?(?:image|picture|photo|photograph|artwork|illustration|drawing|sketch|portrait|poster|wallpaper|logo|icon)\b/i.test(p);
}

function cleanImagePromptText(prompt) {
  return prompt
    .replace(/^(?:\/img|\/image)\s*/i, "")
    .replace(/^(?:please\s+)?(?:generate|create|draw|make|paint|render|design|imagine)\s+(?:me\s+)?(?:an?\s+)?(?:ai\s+)?(?:image|picture|photo|photograph|artwork|illustration|drawing|sketch|portrait|poster|wallpaper|logo|icon)\s+(?:of\s+)?/i, "")
    .trim() || prompt;
}

async function generateLithiumImage(rawPrompt, attMem, apiKey, signal) {
  const cleanPrompt = cleanImagePromptText(rawPrompt);
  const provider = apiKey ? detectAiProvider(apiKey) : "none";

  // 1. Try native Google image generation when a Google key is active
  if (apiKey && provider === "google") {
    const parts = [];
    if (attMem && attMem.mimeType?.startsWith("image/")) {
      parts.push({ inline_data: { mime_type: attMem.mimeType, data: attMem.base64 } });
    }
    parts.push({ text: cleanPrompt });

    for (const model of AI_IMAGE_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetchWithTimeout(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } })
        }, 55000, signal);
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const rParts = data?.candidates?.[0]?.content?.parts || [];
          let imgDataUrl = "", textReply = "";
          for (const rp of rParts) {
            const inl = rp.inlineData || rp.inline_data;
            if (inl?.data) imgDataUrl = `data:${inl.mimeType || inl.mime_type || "image/png"};base64,${inl.data}`;
            if (rp.text) textReply += rp.text;
          }
          if (imgDataUrl) return { text: textReply.trim() || `Generated image for: **${cleanPrompt}**`, dataUrl: imgDataUrl, imageUrl: "" };
        }
        if (res.status === 401 || res.status === 403) break;
      } catch (e) { if (e?.message === "Cancelled") throw e; }
    }
  }

  // 2. Free high-quality fallback (works even on Free Tier / Groq / OpenRouter / no key)
  const seed = Math.floor(Math.random() * 999999);
  const pollUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=768&height=768&seed=${seed}&nologo=true`;
  try {
    const res = await fetchWithTimeout(pollUrl, {}, 55000, signal);
    if (!res.ok) throw new Error(`Image service returned HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) throw new Error("Image service did not return an image.");
    const dataUrl = await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => resolve("");
      fr.readAsDataURL(blob);
    });
    return { text: `Generated image for: **${cleanPrompt}**`, dataUrl, imageUrl: pollUrl };
  } catch (err) {
    if (err?.message === "Cancelled") throw err;
    return { text: `Generated image for: **${cleanPrompt}**`, dataUrl: "", imageUrl: pollUrl };
  }
}

function trySafeLocalMathEval(prompt) {
  const s = prompt.trim().replace(/^(?:calculate|compute|evaluate|solve|what is)\s+/i, "").replace(/\?+$/, "").trim();
  if (!/^[0-9+\-*/().%\s^]+$/.test(s) || s.length > 80) return null;
  const normalized = s.replace(/\^/g, "**").replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  try { const val = Function(`"use strict"; return (${normalized});`)(); if (typeof val === "number" && Number.isFinite(val)) return `**${s}** = **${Number(val.toFixed(8))}**`; } catch {}
  return null;
}

async function tryKeylessWikiLookup(query) {
  try {
    const cleanQ = query.replace(/^(?:who\s+is|who's|what\s+is|what's|where\s+is|when\s+was|tell\s+me\s+about|explain)\s+/i, "").replace(/\?+$/, "").trim();
    if (!cleanQ || cleanQ.length < 2) return null;
    const sr = await fetchWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&srlimit=1&format=json&origin=*`, {}, 12000);
    if (!sr.ok) return null;
    const sd = await sr.json(), topTitle = sd?.query?.search?.[0]?.title; if (!topTitle) return null;
    const sumRes = await fetchWithTimeout(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`, {}, 12000);
    if (!sumRes.ok) return null;
    const sum = await sumRes.json(); if (!sum?.extract) return null;
    return { title: sum.title || topTitle, extract: sum.extract, url: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/\s+/g, "_"))}` };
  } catch { return null; }
}

function convertContentsForOpenAiCompat(contents) {
  const msgs = [{ role: "system", content: LITHIUM_AI_SYSTEM_PROMPT }];
  for (const m of contents) {
    const role = m.role === "model" ? "assistant" : "user";
    const imgPart = (m.parts || []).find((p) => p.inline_data?.mime_type?.startsWith("image/"));
    const textContent = (m.parts || []).filter((p) => p.text).map((p) => p.text).join("\n");
    if (imgPart) {
      msgs.push({ role, content: [{ type: "image_url", image_url: { url: `data:${imgPart.inline_data.mime_type};base64,${imgPart.inline_data.data}` } }, { type: "text", text: textContent || "Analyze this image." }] });
    } else msgs.push({ role, content: textContent });
  }
  return msgs;
}

async function callGroqChatApi(apiKey, contents, signal) {
  const hasImg = contents.some((m) => (m.parts || []).some((p) => p.inline_data?.mime_type?.startsWith("image/")));
  const models = hasImg ? ["meta-llama/llama-4-scout-17b-16e-instruct"] : ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
  const messages = convertContentsForOpenAiCompat(contents);
  let lastErr = null;
  for (const model of models) {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, max_tokens: 4096 })
    }, 45000, signal);
    const data = await res.json().catch(() => ({}));
    if (res.ok) { const text = (data?.choices?.[0]?.message?.content || "").trim(); if (!text) throw new Error("Empty response."); return { text, sources: [] }; }
    lastErr = new Error(data?.error?.message || `HTTP ${res.status}`);
    if (res.status === 401 || res.status === 403) throw lastErr;
  }
  throw lastErr || new Error("LITHIUM Turbo did not respond.");
}

async function callOpenRouterChatApi(apiKey, contents, signal) {
  const messages = convertContentsForOpenAiCompat(contents);
  const res = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "HTTP-Referer": location.origin, "X-Title": "LITHIUM" },
    body: JSON.stringify({ model: "openrouter/free", messages, max_tokens: 4096 })
  }, 45000, signal);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  const text = (data?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error("Empty response.");
  return { text, sources: [] };
}

function extractGoogleQuotaHint(data) {
  const details = Array.isArray(data?.error?.details) ? data.error.details : [];
  for (const d of details) { const v = d?.violations?.[0]; if (v) return `${v.quotaMetric || "quota"} (limit: ${v.quotaValue !== undefined ? v.quotaValue : "0"})`; }
  return "";
}

async function callLithiumAiChatApi(apiKey, contents, { useWebSearch = false, thinkingLevel = "MEDIUM", signal = null } = {}) {
  const provider = detectAiProvider(apiKey);
  if (provider === "groq") return callGroqChatApi(apiKey, contents, signal);
  if (provider === "openrouter") return callOpenRouterChatApi(apiKey, contents, signal);

  const pref = getAiStoredModel();
  const candidates = pref !== "auto" ? [pref, ...AI_DEFAULT_MODELS.filter((m) => m !== pref)] : [...AI_DEFAULT_MODELS];
  let lastErr = null, triedDynamic = false, sawZeroQuota = false, lastQuotaHint = "";

  for (let i = 0; i < candidates.length; i++) {
    if (signal?.aborted) throw signal.reason || new Error("Cancelled");
    const model = candidates[i];
    const isModern = /^gemini-[34]/i.test(model) || /^gemini-(helium|hydrogen|carbon|argon|neon)/i.test(model);
    const generationConfig = { maxOutputTokens: 16384 };
    if (isModern) generationConfig.thinkingConfig = { thinkingLevel }; else generationConfig.temperature = 0.7;
    const payload = { systemInstruction: { parts: [{ text: LITHIUM_AI_SYSTEM_PROMPT }] }, contents, generationConfig };
    if (useWebSearch) payload.tools = [{ google_search: {} }];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
    let res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(payload) }, 45000, signal);
    let data = await res.json().catch(() => ({}));

    if (!res.ok && useWebSearch && (res.status === 429 || res.status === 400 || res.status === 403)) {
      delete payload.tools;
      res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(payload) }, 45000, signal);
      data = await res.json().catch(() => ({}));
      if (res.ok) { aiWebSearchEnabled = false; syncAiWebSearchButton(); }
    }

    if (res.ok) {
      const cand = data?.candidates?.[0], respParts = cand?.content?.parts || [];
      const text = respParts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
      if (!text) throw new Error(cand?.finishReason ? `Empty output (${cand.finishReason}).` : "Empty response from LITHIUM AI.");
      const chunks = cand?.groundingMetadata?.groundingChunks || [], seenUrls = new Set(), sources = [];
      for (const ch of chunks) { const uri = ch?.web?.uri; if (uri && !seenUrls.has(uri)) { seenUrls.add(uri); sources.push({ title: ch.web.title || "Web Source", url: uri }); } }
      return { text, sources: sources.slice(0, 5) };
    }

    const msg = data?.error?.message || `HTTP ${res.status}`, qHint = extractGoogleQuotaHint(data);
    if (/limit:\s*0\b/i.test(msg + " " + qHint)) sawZeroQuota = true;
    if (qHint) lastQuotaHint = qHint;
    lastErr = new Error(`[${model}] ${msg}${qHint ? ` (${qHint})` : ""}`);
    if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(msg)) throw lastErr;
    if (res.status === 401 || res.status === 403) throw lastErr;
    if ((res.status === 404 || res.status === 429) && !triedDynamic) {
      triedDynamic = true;
      try { const live = await aiDiscoverModels(apiKey); for (const lm of live) if (!candidates.includes(lm)) candidates.push(lm); } catch {}
    }
  }
  if (sawZeroQuota || /quota/i.test(lastErr?.message || "")) {
    throw new Error(`Quota reached or locked at 0${lastQuotaHint ? ` (${lastQuotaHint})` : ""}. Paste a free key from **console.groq.com/keys** (\`gsk_...\`) or **openrouter.ai/keys** (\`sk-or-...\`) into **⚙ Key & Brain**!`);
  }
  throw lastErr || new Error("LITHIUM AI Core did not respond.");
}

async function sendLithiumAiMessage() {
  if (aiIsGenerating) return;
  if (!aiThreads.length) loadAiThreads();

  const inp = document.getElementById("aiChatInput"), rawText = (inp?.value || "").trim(), attachment = aiPendingAttachment;
  if (!rawText && !attachment) return;

  const userPrompt = rawText || (attachment.kind === "image" ? "Analyze this image and explain it clearly." : "Summarize this PDF and highlight the key takeaways.");
  const thread = getActiveAiThread(), msgKey = `m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  if (thread.messages.length === 0) thread.title = userPrompt.slice(0, 42) + (userPrompt.length > 42 ? "..." : "");

  const userEntry = { id: msgKey, role: "user", text: userPrompt, attachmentName: attachment?.name || "", attachmentKind: attachment?.kind || "" };
  if (attachment) aiSessionAttachments[msgKey] = { mimeType: attachment.mimeType, base64: attachment.base64, bytes: attachment.bytes || null };

  thread.messages.push(userEntry); thread.updatedAt = new Date().toISOString();
  inp.value = ""; clearAiAttachment(); saveAiThreads(); renderAiThreadSelector(); renderAiMessages(true);

  const sendBtn = document.getElementById("aiSendBtn"), apiKey = getAiStoredKey();

  // Image generation branch (works with Google Image API OR free fallback even without a key)
  if (isImageGenerationRequest(userPrompt)) {
    aiIsGenerating = true; aiAbortController = new AbortController();
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "Creating..."; }
    try {
      const imgRes = await generateLithiumImage(userPrompt, aiSessionAttachments[msgKey], apiKey, aiAbortController.signal);
      const replyId = `r_${Date.now()}`;
      if (imgRes.dataUrl) aiSessionAttachments[`img_${replyId}`] = imgRes.dataUrl;
      thread.messages.push({ id: replyId, role: "model", text: imgRes.text, imageUrl: imgRes.imageUrl || "" });
      thread.updatedAt = new Date().toISOString(); saveAiThreads(); renderAiThreadSelector();
    } catch (err) {
      if (err?.message !== "Cancelled") {
        thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: `**LITHIUM Image Error:** ${err.message}` });
        saveAiThreads();
      }
    } finally { resetAiGeneratingState(); renderAiMessages(false); }
    return;
  }

  if (!apiKey) {
    const mathAns = trySafeLocalMathEval(userPrompt);
    if (mathAns) {
      thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: `${mathAns}\n\n*(Computed locally by LITHIUM. Connect a free key in **⚙ Key & Brain** for full AI.)*` });
      saveAiThreads(); renderAiMessages(false); return;
    }
    if (navigator.onLine !== false && !attachment) {
      const wiki = await tryKeylessWikiLookup(userPrompt);
      if (wiki) {
        thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: `### ${wiki.title}\n${wiki.extract}\n\n*Quick Knowledge mode. Connect a free key in **⚙ Key & Brain** for full LITHIUM AI.*`, sources: [{ title: "Wikipedia", url: wiki.url }], needsKeySetup: true });
        saveAiThreads(); renderAiMessages(false); return;
      }
    }
    thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: `Please connect a free API key in **⚙ Key & Brain** (Groq \`gsk_...\`, OpenRouter \`sk-or-...\`, or AI Studio) so **LITHIUM AI** can answer anything.`, needsKeySetup: true });
    saveAiThreads(); renderAiMessages(false); return;
  }

  aiIsGenerating = true; aiAbortController = new AbortController();
  if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "Thinking..."; }
  try {
    const provider = detectAiProvider(apiKey), recentMsgs = thread.messages.slice(-16), contents = [];
    for (const m of recentMsgs) {
      const parts = [], memAtt = aiSessionAttachments[m.id]; let textForTurn = m.text;
      if (memAtt) {
        if (provider === "google" || memAtt.mimeType.startsWith("image/")) parts.push({ inline_data: { mime_type: memAtt.mimeType, data: memAtt.base64 } });
        else if (memAtt.mimeType === "application/pdf" && memAtt.bytes && typeof extractTextFromPdfBytes === "function") {
          try { const lines = await extractTextFromPdfBytes(memAtt.bytes, "all"); textForTurn = `${textForTurn}\n\n[ATTACHED PDF]:\n${lines.filter((l) => l !== "__PAGE_BREAK__").join("\n").slice(0, 45000)}`; } catch {}
        }
      }
      parts.push({ text: textForTurn });
      contents.push({ role: m.role === "user" ? "user" : "model", parts });
    }
    const thinkingLevel = document.getElementById("aiThinkingSelect")?.value || "MEDIUM";
    const result = await callLithiumAiChatApi(apiKey, contents, { useWebSearch: aiWebSearchEnabled && navigator.onLine !== false, thinkingLevel, signal: aiAbortController.signal });
    thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: result.text, sources: result.sources });
    thread.updatedAt = new Date().toISOString(); saveAiThreads(); renderAiThreadSelector();
  } catch (err) {
    if (err?.message !== "Cancelled") {
      thread.messages.push({ id: `r_${Date.now()}`, role: "model", text: `**LITHIUM AI Error:** ${err.message}`, needsKeySetup: /key|quota|limit|401|403|429/i.test(err.message) });
      saveAiThreads();
    }
  } finally { resetAiGeneratingState(); renderAiMessages(false); }
}

/* -------------------- 4. CRICLIVE (CRICBUZZ-STYLE LIVE SCORE CENTER) -------------------- */
const CRICLIVE_KEY_STORE = "lithium_cricapi_key_v1";
const CRICLIVE_CACHE_KEY = "lithium_criclive_cache_v1";
let cricliveTimer = null;
let cricliveAutoRefresh = true;
let cricliveTab = "live";
let cricliveMatches = [];
let activeCricliveId = null;

function getCricliveKey() { try { return (localStorage.getItem(CRICLIVE_KEY_STORE) || "").trim(); } catch { return ""; } }

function initCricliveView() {
  const inp = document.getElementById("cricliveApiKeyInput");
  if (inp) inp.value = getCricliveKey();
  refreshCriclive();
  startCricliveAuto();
}

function pauseCricliveAuto() { clearInterval(cricliveTimer); cricliveTimer = null; }

function startCricliveAuto() {
  clearInterval(cricliveTimer);
  if (cricliveAutoRefresh) {
    cricliveTimer = setInterval(() => {
      if (!document.getElementById("view-criclive")?.classList.contains("hidden")) refreshCriclive(true);
    }, 30000);
  }
}

function toggleCricliveAutoRefresh() {
  cricliveAutoRefresh = !cricliveAutoRefresh;
  const btn = document.getElementById("cricliveAutoBtn");
  if (btn) {
    btn.className = `btn btn-sm ${cricliveAutoRefresh ? "btn-amber" : "btn-outline"}`;
    btn.textContent = cricliveAutoRefresh ? "Auto: ON (30s)" : "Auto: OFF";
  }
  startCricliveAuto();
}

function toggleCricliveSettings() { document.getElementById("cricliveSettingsBox")?.classList.toggle("hidden"); }

function saveCricliveApiKey() {
  const key = (document.getElementById("cricliveApiKeyInput")?.value || "").trim();
  if (key) localStorage.setItem(CRICLIVE_KEY_STORE, key); else localStorage.removeItem(CRICLIVE_KEY_STORE);
  document.getElementById("cricliveSettingsBox")?.classList.add("hidden");
  refreshCriclive(true);
}

function switchCricliveTab(tab, btn) {
  cricliveTab = tab;
  document.querySelectorAll("#cricliveTabs .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
  renderCricliveMatches();
}

function parseRssCricketTitle(rawTitle, desc = "") {
  const clean = cleanNewsText(rawTitle);
  const parts = clean.split(/\s+v(?:s\.?)?\s+/i);
  const parseSide = (sideStr) => {
    const s = String(sideStr || "").trim();
    const m = s.match(/^(.+?)\s+(\d+\/\d+.*?|\d+\s*(?:\*|\(.*?\)).*)$/);
    if (m) return { team: m[1].trim(), score: m[2].trim() };
    const m2 = s.match(/^(.+?)\s+(\d+(?:\/\d+)?(?:\s*\*|\s*&\s*\d+(?:\/\d+)?)?)$/);
    if (m2) return { team: m2[1].trim(), score: m2[2].trim() };
    return { team: s || "Team", score: "—" };
  };
  const s1 = parseSide(parts[0] || clean);
  const s2 = parseSide(parts[1] || "");
  const isLive = /\*/.test(clean) || /\d+\/\d+/.test(clean) || /live|need|trail|lead|opt|bat|bowl/i.test(desc);
  return {
    team1: s1.team, score1: s1.score,
    team2: parts[1] ? s2.team : "", score2: parts[1] ? s2.score : "",
    isLive,
    status: cleanNewsText(desc) || (/\*/.test(clean) ? "Match in progress" : "Match update")
  };
}

async function fetchZeroKeyLiveCricket() {
  const rssUrl = "https://static.cricinfo.com/rss/livescores.xml";
  let items = [];
  try {
    const r = await fetchWithTimeout(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`, {}, 12000);
    if (r.ok) {
      const d = await r.json();
      if (d.status === "ok" && Array.isArray(d.items)) items = d.items.map((it) => ({ title: it.title, description: it.description, link: it.link, guid: it.guid || it.link || it.title }));
    }
  } catch {}
  if (!items.length) {
    const r2 = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`, {}, 12000);
    if (!r2.ok) throw new Error("Could not reach live cricket score feed.");
    const doc = new DOMParser().parseFromString(await r2.text(), "text/xml");
    items = Array.from(doc.querySelectorAll("item")).map((n) => ({
      title: n.querySelector("title")?.textContent || "",
      description: n.querySelector("description")?.textContent || "",
      link: n.querySelector("link")?.textContent || "",
      guid: n.querySelector("guid")?.textContent || n.querySelector("title")?.textContent || ""
    }));
  }
  return items.map((it, idx) => {
    const p = parseRssCricketTitle(it.title, it.description);
    return {
      id: `rss_${idx}_${String(it.guid).replace(/[^a-zA-Z0-9]/g, "").slice(-12)}`,
      source: "rss",
      title: cleanNewsText(it.title),
      team1: p.team1, score1: p.score1,
      team2: p.team2 || "Opponent", score2: p.score2 || "—",
      status: p.status,
      venue: "International / Domestic",
      format: /test|day\s*\d/i.test(it.title + " " + it.description) ? "TEST" : (/odi|50/i.test(it.title) ? "ODI" : "LIVE"),
      isLive: p.isLive
    };
  });
}

async function refreshCriclive(silent = false) {
  const st = document.getElementById("cricliveStatusLine");
  const key = getCricliveKey();
  if (!silent && st) st.textContent = "Loading live cricket scores...";

  try {
    if (key) {
      const res = await fetchWithTimeout(`https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(key)}&offset=0`, {}, 15000);
      const d = await res.json();
      if (d.status === "success" && Array.isArray(d.data)) {
        cricliveMatches = d.data.map((m) => {
          const teams = m.teams || ["Team 1", "Team 2"], scores = Array.isArray(m.score) ? m.score : [];
          const t1Score = scores.filter((s) => (s.inning || "").toLowerCase().includes(teams[0].toLowerCase())).map((s) => `${s.r}/${s.w} (${s.o} ov)`).join(" & ") || (scores[0] ? `${scores[0].r}/${scores[0].w} (${scores[0].o} ov)` : "Yet to bat");
          const t2Score = scores.filter((s) => (s.inning || "").toLowerCase().includes(teams[1].toLowerCase())).map((s) => `${s.r}/${s.w} (${s.o} ov)`).join(" & ") || (scores[1] ? `${scores[1].r}/${scores[1].w} (${scores[1].o} ov)` : "Yet to bat");
          return {
            id: m.id, source: "cricapi", title: m.name || `${teams[0]} vs ${teams[1]}`,
            team1: teams[0], score1: t1Score, team2: teams[1], score2: t2Score,
            status: m.status || "In Progress", venue: m.venue || "Stadium",
            format: (m.matchType || "MATCH").toUpperCase(), isLive: !m.matchEnded && m.matchStarted, rawScores: scores
          };
        });
        try { localStorage.setItem(CRICLIVE_CACHE_KEY, JSON.stringify({ matches: cricliveMatches, ts: Date.now() })); } catch {}
        if (st) st.textContent = `CRICLIVE • ${cricliveMatches.length} Matches • Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
        renderCricliveMatches();
        return;
      }
    }

    cricliveMatches = await fetchZeroKeyLiveCricket();
    try { localStorage.setItem(CRICLIVE_CACHE_KEY, JSON.stringify({ matches: cricliveMatches, ts: Date.now() })); } catch {}
    if (st) st.textContent = `CRICLIVE Free Feed • ${cricliveMatches.length} Matches • Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    renderCricliveMatches();
  } catch (err) {
    try {
      const cached = JSON.parse(localStorage.getItem(CRICLIVE_CACHE_KEY) || "null");
      if (cached?.matches?.length) {
        cricliveMatches = cached.matches;
        if (st) st.textContent = `CRICLIVE (Cached) • ${err.message}`;
        renderCricliveMatches();
        return;
      }
    } catch {}
    cricliveMatches = [];
    if (st) st.textContent = `CRICLIVE Note: ${err.message}`;
    renderCricliveMatches();
  }
}

function renderCricliveMatches() {
  const box = document.getElementById("cricliveContainer"); if (!box) return;
  const q = (document.getElementById("cricliveSearchInput")?.value || "").trim().toLowerCase();
  let list = cricliveMatches.filter((m) => !q || m.title.toLowerCase().includes(q) || m.team1.toLowerCase().includes(q) || m.team2.toLowerCase().includes(q) || m.status.toLowerCase().includes(q));
  if (cricliveTab === "live") {
    const liveOnly = list.filter((m) => m.isLive);
    if (liveOnly.length) list = liveOnly;
  }
  if (!list.length) {
    box.innerHTML = `<div class="card empty-state">No live cricket matches found right now. Tap <strong>Refresh</strong> or check back when a match is in progress.</div>`;
    return;
  }
  box.innerHTML = `<div class="cl-grid">${list.map((m) => `
    <div class="cl-card" onclick="openCricliveModal('${escapeHtml(m.id)}')">
      <div class="cl-card-top">
        <span class="cl-format-tag">${escapeHtml(m.format)}</span>
        ${m.isLive ? `<span class="cl-live-badge"><span class="live-dot"></span> LIVE</span>` : `<span class="cat-pill" style="margin:0;">RECENT</span>`}
      </div>
      <div class="cl-card-title">${escapeHtml(m.title)}</div>
      <div class="cl-teams">
        <div class="cl-team-row"><span>${escapeHtml(m.team1)}</span><strong>${escapeHtml(m.score1)}</strong></div>
        ${m.team2 ? `<div class="cl-team-row"><span>${escapeHtml(m.team2)}</span><strong>${escapeHtml(m.score2)}</strong></div>` : ""}
      </div>
      <div class="cl-status">${escapeHtml(m.status)}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px; font-size:0.76rem; color:var(--muted);">
        <span>&#128205; ${escapeHtml(m.venue)}</span>
        <span style="color:#009270; font-weight:700;">Scorecard &#8594;</span>
      </div>
    </div>`).join("")}</div>`;
}

async function openCricliveModal(matchId) {
  const m = cricliveMatches.find((x) => x.id === matchId); if (!m) return;
  activeCricliveId = matchId;
  const modal = document.getElementById("cricliveModal"), body = document.getElementById("clModalBody");
  document.getElementById("clModalFormat").textContent = m.format || "CRICLIVE";
  document.getElementById("clModalTitle").textContent = m.title;
  document.getElementById("clModalMeta").textContent = `${m.venue} • ${m.status}`;
  modal.classList.remove("hidden");

  const key = getCricliveKey();
  if (m.source === "cricapi" && key) {
    body.innerHTML = `<div class="empty-state">Loading full Cricbuzz-style scorecard...</div>`;
    try {
      const res = await fetchWithTimeout(`https://api.cricapi.com/v1/match_scorecard?apikey=${encodeURIComponent(key)}&id=${encodeURIComponent(matchId)}`, {}, 15000);
      const d = await res.json();
      if (d.status === "success" && d.data && Array.isArray(d.data.scorecard) && d.data.scorecard.length) {
        renderCricliveScorecardTables(d.data.scorecard, d.data.tossWinner ? `${d.data.tossWinner} won toss (${d.data.tossChoice || ""})` : "", body);
        return;
      }
    } catch {}
  }

  body.innerHTML = `
    <div class="cl-summary-panel">
      <div class="cl-teams" style="margin-bottom:12px;">
        <div class="cl-team-row"><span>${escapeHtml(m.team1)}</span><strong style="font-size:1.05rem;">${escapeHtml(m.score1)}</strong></div>
        ${m.team2 ? `<div class="cl-team-row"><span>${escapeHtml(m.team2)}</span><strong style="font-size:1.05rem;">${escapeHtml(m.score2)}</strong></div>` : ""}
      </div>
      <div class="cl-status" style="font-size:0.92rem;">${escapeHtml(m.status)}</div>
      ${m.rawScores?.length ? `<div style="margin-top:12px; display:flex; flex-direction:column; gap:6px;">${m.rawScores.map((s) => `<div class="cl-team-row"><span>${escapeHtml(s.inning)}</span><strong>${s.r}/${s.w} (${s.o} ov)</strong></div>`).join("")}</div>` : ""}
      ${!key ? `<p style="font-size:0.8rem; color:var(--muted); margin-top:14px;">Tip: Add an optional free key from <strong>cricketdata.org</strong> in <strong>⚙ Scorecard Key</strong> to unlock full Batting &amp; Bowling tables inside this window.</p>` : ""}
    </div>`;
}

function renderCricliveScorecardTables(innings, tossText, container) {
  let html = tossText ? `<div class="cl-toss-bar">${escapeHtml(tossText)}</div>` : "";
  html += `<div class="cl-innings-tabs">${innings.map((inn, idx) => `<button class="btn ${idx === 0 ? "btn-primary" : "btn-outline"} btn-sm" onclick="selectCricliveInning(${idx}, this)">${escapeHtml((inn.inning || `Innings ${idx + 1}`).split("—")[0].trim())}</button>`).join("")}</div>`;
  innings.forEach((inn, idx) => {
    const tot = inn.totals ? `${inn.totals.R || 0}/${inn.totals.W || 0} (${inn.totals.O || 0} Ov, RR: ${inn.totals.RR || "-"})` : "";
    html += `<div class="cl-inning-panel ${idx === 0 ? "" : "hidden"}" data-inn-idx="${idx}">
      <div class="cl-inning-head"><strong>${escapeHtml(inn.inning || "Innings")}</strong>${tot ? `<span>${escapeHtml(tot)}</span>` : ""}</div>
      <div class="cl-table-wrap"><table class="cl-table"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>
      ${(inn.batting || []).map((b) => `<tr><td><strong>${escapeHtml(b.batsman?.name || b.batsman || "Batter")}</strong><div class="cl-dismissal">${escapeHtml(b["dismissal-text"] || b.dismissal || "not out")}</div></td><td><strong>${b.r ?? 0}</strong></td><td>${b.b ?? 0}</td><td>${b["4s"] ?? 0}</td><td>${b["6s"] ?? 0}</td><td>${b.sr ?? "-"}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="cl-table-wrap" style="margin-top:12px;"><table class="cl-table"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>ECO</th></tr></thead><tbody>
      ${(inn.bowling || []).map((bw) => `<tr><td><strong>${escapeHtml(bw.bowler?.name || bw.bowler || "Bowler")}</strong></td><td>${bw.o ?? 0}</td><td>${bw.m ?? 0}</td><td>${bw.r ?? 0}</td><td><strong>${bw.w ?? 0}</strong></td><td>${bw.eco ?? "-"}</td></tr>`).join("")}
      </tbody></table></div></div>`;
  });
  container.innerHTML = html;
}
function selectCricliveInning(idx, btn) {
  document.querySelectorAll("#clModalBody .cl-innings-tabs .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
  document.querySelectorAll("#clModalBody .cl-inning-panel").forEach((p) => p.classList.toggle("hidden", Number(p.dataset.innIdx) !== idx));
}
async function reloadCricliveModal() { await refreshCriclive(true); if (activeCricliveId) openCricliveModal(activeCricliveId); }
function closeCricliveModal() { document.getElementById("cricliveModal")?.classList.add("hidden"); activeCricliveId = null; }

/* -------------------- 5. LINGUIST (LANGUAGE TRANSLATOR & PHRASEBOOK) -------------------- */
let linguistSaved = [];
let lastLinguistResult = null;
const LING_LANG_NAMES = {
  auto: "Auto-Detect", en: "English", hi: "Hindi", bn: "Bengali", te: "Telugu", mr: "Marathi",
  ta: "Tamil", gu: "Gujarati", kn: "Kannada", ml: "Malayalam", pa: "Punjabi", ur: "Urdu",
  sa: "Sanskrit", es: "Spanish", fr: "French", de: "German", ja: "Japanese", ko: "Korean",
  ar: "Arabic", "zh-CN": "Chinese", ru: "Russian"
};

function getLinguistKey() { return typeof userKey === "function" && currentUser ? userKey("linguist_saved_v1") : "lithium_guest_linguist_v1"; }
function loadLinguistSaved() { try { linguistSaved = JSON.parse(localStorage.getItem(getLinguistKey()) || "[]"); } catch { linguistSaved = []; } }
function saveLinguistStorage() { try { localStorage.setItem(getLinguistKey(), JSON.stringify(linguistSaved.slice(0, 50))); } catch {} }

function initLinguistView() {
  loadLinguistSaved();
  renderLinguistSaved();
  updateLinguistEngineNote();
  const micBtn = document.getElementById("lingMicBtn");
  if (micBtn) micBtn.classList.toggle("hidden", !(window.SpeechRecognition || window.webkitSpeechRecognition));
}
function updateLinguistEngineNote() {
  const mode = document.getElementById("lingEngineSelect")?.value || "instant";
  const st = document.getElementById("linguistStatusLine");
  if (st) st.textContent = mode === "ai"
    ? "LITHIUM AI Smart Translate • Provides natural translation, pronunciation & grammar notes."
    : "Instant translation across Indian & global languages with pronunciation & phrasebook.";
}
function swapLinguistLanguages() {
  const src = document.getElementById("lingSourceLang"), tgt = document.getElementById("lingTargetLang");
  if (!src || !tgt) return;
  const oldSrc = src.value === "auto" ? "en" : src.value, oldTgt = tgt.value;
  src.value = oldTgt; tgt.value = oldSrc;
  const inp = document.getElementById("lingSourceInput");
  if (lastLinguistResult?.translatedText && inp) { inp.value = lastLinguistResult.translatedText; runLinguistTranslate(); }
}
async function pasteLinguistText() {
  const inp = document.getElementById("lingSourceInput"); if (!inp) return;
  try { const t = await navigator.clipboard.readText(); if (t) { inp.value = t; return; } } catch {}
  inp.focus();
}
function clearLinguistText() {
  const inp = document.getElementById("lingSourceInput"); if (inp) inp.value = "";
  document.getElementById("lingOutputBox").textContent = "Translated text will appear here...";
  document.getElementById("lingPronounceBox")?.classList.add("hidden");
  document.getElementById("lingNotesBox")?.classList.add("hidden");
  document.getElementById("lingDetectedBadge").textContent = "Ready";
  lastLinguistResult = null;
}
function startLinguistVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert("Voice recognition is not supported on this browser.");
  const rec = new SR(), sl = document.getElementById("lingSourceLang")?.value || "en";
  rec.lang = sl === "auto" ? "en-IN" : sl;
  rec.interimResults = false;
  document.getElementById("lingDetectedBadge").textContent = "Listening...";
  rec.onresult = (e) => {
    const txt = e.results?.[0]?.[0]?.transcript || "";
    if (txt) { document.getElementById("lingSourceInput").value = txt; runLinguistTranslate(); }
  };
  rec.onerror = () => { document.getElementById("lingDetectedBadge").textContent = "Voice input stopped."; };
  rec.start();
}

async function runLinguistTranslate() {
  const text = (document.getElementById("lingSourceInput")?.value || "").trim();
  if (!text) return alert("Enter text to translate.");
  const sl = document.getElementById("lingSourceLang")?.value || "auto";
  const tl = document.getElementById("lingTargetLang")?.value || "hi";
  const mode = document.getElementById("lingEngineSelect")?.value || "instant";
  const btn = document.getElementById("lingTranslateBtn"), outBox = document.getElementById("lingOutputBox");
  const proBox = document.getElementById("lingPronounceBox"), noteBox = document.getElementById("lingNotesBox");
  const detBadge = document.getElementById("lingDetectedBadge");

  proBox.classList.add("hidden"); noteBox.classList.add("hidden");
  outBox.textContent = "Translating...";
  if (btn) btn.disabled = true;

  try {
    const apiKey = getAiStoredKey();
    if (mode === "ai" && apiKey) {
      const srcName = LING_LANG_NAMES[sl] || sl, tgtName = LING_LANG_NAMES[tl] || tl;
      const prompt = `Translate the following text from ${srcName} into natural ${tgtName}.\nReturn ONLY valid JSON: {"translated":"...","romanization":"phonetic pronunciation in English letters if applicable else empty","detectedLang":"...","grammarNote":"1-2 short helpful grammar or usage notes"}\n\nTEXT:\n${text}`;
      const res = await callLithiumAiChatApi(apiKey, [{ role: "user", parts: [{ text: prompt }] }], { useWebSearch: false, thinkingLevel: "LOW" });
      const cleaned = res.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const parsed = JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1));
      lastLinguistResult = { sourceText: text, translatedText: parsed.translated || res.text, sourceLang: parsed.detectedLang || srcName, targetLang: tl, targetName: tgtName, romanization: parsed.romanization || "", notes: parsed.grammarNote || "" };
    } else {
      let translated = "", roman = "", detected = sl;
      try {
        const gRes = await fetchWithTimeout(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(text)}`, {}, 12000);
        if (gRes.ok) {
          const gd = await gRes.json();
          if (Array.isArray(gd?.[0])) {
            translated = gd[0].filter((x) => x?.[0]).map((x) => x[0]).join("");
            roman = gd[0].map((x) => x?.[2] || x?.[3] || "").filter((x) => typeof x === "string" && x.trim()).join(" ");
          }
          if (gd?.[2]) detected = LING_LANG_NAMES[gd[2]] || gd[2];
        }
      } catch {}

      if (!translated) {
        const pair = `${sl === "auto" ? "en" : sl}|${tl}`;
        const mRes = await fetchWithTimeout(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${encodeURIComponent(pair)}`, {}, 12000);
        const md = await mRes.json();
        translated = md?.responseData?.translatedText || "";
      }
      if (!translated) throw new Error("Translation service unavailable right now.");
      lastLinguistResult = { sourceText: text, translatedText: translated, sourceLang: LING_LANG_NAMES[detected] || detected, targetLang: tl, targetName: LING_LANG_NAMES[tl] || tl, romanization: roman, notes: "" };
    }

    outBox.textContent = lastLinguistResult.translatedText;
    detBadge.textContent = `Detected: ${lastLinguistResult.sourceLang} → ${lastLinguistResult.targetName}`;
    if (lastLinguistResult.romanization) { proBox.textContent = `Pronunciation: ${lastLinguistResult.romanization}`; proBox.classList.remove("hidden"); }
    if (lastLinguistResult.notes) { noteBox.textContent = `Note: ${lastLinguistResult.notes}`; noteBox.classList.remove("hidden"); }
  } catch (err) {
    outBox.textContent = "Error: " + err.message;
  } finally {
    if (btn) btn.disabled = false;
  }
}

function speakLinguistResult() {
  if (!lastLinguistResult?.translatedText || !window.speechSynthesis) return alert("Translate text first (or speech not supported on this device).");
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(lastLinguistResult.translatedText);
  u.lang = lastLinguistResult.targetLang || "en-IN";
  window.speechSynthesis.speak(u);
}
function copyLinguistResult(btn) {
  if (!lastLinguistResult?.translatedText) return;
  aiCopyTextSafe(lastLinguistResult.translatedText, btn, "&#10004; Copied!");
}
function saveLinguistPhrase() {
  if (!lastLinguistResult?.translatedText) return alert("Translate something first!");
  linguistSaved.unshift({ id: `ling_${Date.now()}`, ...lastLinguistResult, savedAt: new Date().toISOString() });
  saveLinguistStorage();
  renderLinguistSaved();
}
function renderLinguistSaved() {
  const el = document.getElementById("lingSavedList"); if (!el) return;
  if (!linguistSaved.length) { el.innerHTML = `<p style="font-size:0.86rem; color:var(--muted);">No saved translations yet. Tap <strong>⭐ Save</strong> on any translation to build your phrasebook.</p>`; return; }
  el.innerHTML = linguistSaved.map((it) => `
    <div class="item-box">
      <div class="item-box-head">
        <span class="cat-pill" style="margin:0;">${escapeHtml(it.sourceLang)} → ${escapeHtml(it.targetName)}</span>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" onclick="useLinguistSaved('${it.id}')">Load</button>
          <button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteLinguistSaved('${it.id}')">Delete</button>
        </div>
      </div>
      <div style="font-size:0.86rem; color:var(--muted); margin-bottom:3px;">${escapeHtml(it.sourceText)}</div>
      <div style="font-weight:700; color:var(--edu-navy); font-size:0.94rem;">${escapeHtml(it.translatedText)}</div>
      ${it.romanization ? `<div style="font-size:0.8rem; color:#0f766e; margin-top:2px;">${escapeHtml(it.romanization)}</div>` : ""}
    </div>`).join("");
}
function useLinguistSaved(id) {
  const it = linguistSaved.find((x) => x.id === id); if (!it) return;
  document.getElementById("lingSourceInput").value = it.sourceText;
  document.getElementById("lingTargetLang").value = it.targetLang;
  document.getElementById("lingOutputBox").textContent = it.translatedText;
  lastLinguistResult = it;
}
function deleteLinguistSaved(id) { linguistSaved = linguistSaved.filter((x) => x.id !== id); saveLinguistStorage(); renderLinguistSaved(); }
function clearLinguistSaved() { if (linguistSaved.length && confirm("Clear all saved translations?")) { linguistSaved = []; saveLinguistStorage(); renderLinguistSaved(); } }

/* -------------------- 6. LIVE LOCATION TRACKING + FULL WORLD MAP -------------------- */
let worldMap = null, mapTileLayers = {}, gpsWatchId = null, userMarker = null, userAccuracyCircle = null, trailPolyline = null, searchPinMarker = null;
let trailCoords = [], totalDistanceMeters = 0, followUserGps = true, lastKnownCoords = null, savedMapPins = [];

function getMapPinsKey() { return typeof userKey === "function" && currentUser ? userKey("map_pins_v1") : "lithium_guest_map_pins_v1"; }
function loadMapPins() { try { savedMapPins = JSON.parse(localStorage.getItem(getMapPinsKey()) || "[]"); } catch { savedMapPins = []; } renderSavedMapPins(); }
function saveMapPins() { try { localStorage.setItem(getMapPinsKey(), JSON.stringify(savedMapPins)); } catch {} renderSavedMapPins(); }
function initMapView() {
  loadMapPins();
  if (typeof L === "undefined") { const st = document.getElementById("mapStatusBadge"); if (st) st.textContent = "Map library loading... ensure internet access."; return; }
  if (!worldMap) {
    worldMap = L.map("lithiumWorldMap", { zoomControl: true, worldCopyJump: true }).setView([22.5937, 78.9629], 5);
    mapTileLayers = {
      street: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }),
      satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "&copy; Esri World Imagery" }),
      dark: L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { maxZoom: 19, attribution: "&copy; CartoDB" })
    };
    mapTileLayers.street.addTo(worldMap);
    worldMap.on("dragstart", () => { if (gpsWatchId !== null) followUserGps = false; });
  }
  setTimeout(() => { if (worldMap) worldMap.invalidateSize(); }, 180);
}
function switchMapLayer(layerKey, btn) {
  if (!worldMap || !mapTileLayers[layerKey]) return;
  Object.values(mapTileLayers).forEach((lyr) => { if (worldMap.hasLayer(lyr)) worldMap.removeLayer(lyr); });
  mapTileLayers[layerKey].addTo(worldMap);
  document.querySelectorAll("#mapLayerBtns .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
}
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180, dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function startLiveGpsTracking() {
  if (!navigator.geolocation) return alert("GPS is not supported by this browser.");
  initMapView();
  if (gpsWatchId !== null) { followUserGps = true; if (lastKnownCoords && worldMap) worldMap.setView([lastKnownCoords.lat, lastKnownCoords.lng], Math.max(16, worldMap.getZoom())); return; }
  const st = document.getElementById("mapStatusBadge"); if (st) st.textContent = "Requesting GPS signal..."; followUserGps = true;
  gpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude: lat, longitude: lng, accuracy, speed, altitude } = pos.coords, nowPt = [lat, lng];
      if (lastKnownCoords) { const dist = haversineMeters(lastKnownCoords.lat, lastKnownCoords.lng, lat, lng); if (dist >= 2 && dist < 5000) totalDistanceMeters += dist; }
      lastKnownCoords = { lat, lng, accuracy, speed, altitude }; trailCoords.push(nowPt);
      if (!userMarker) {
        const blueIcon = L.divIcon({ className: "gps-pulse-marker", iconSize: [18, 18], iconAnchor: [9, 9] });
        userMarker = L.marker(nowPt, { icon: blueIcon }).addTo(worldMap).bindPopup("<strong>You are here</strong>");
        userAccuracyCircle = L.circle(nowPt, { radius: accuracy || 20, color: "#2563eb", fillColor: "#38bdf8", fillOpacity: 0.18, weight: 1.5 }).addTo(worldMap);
        trailPolyline = L.polyline(trailCoords, { color: "#2563eb", weight: 4, opacity: 0.85 }).addTo(worldMap);
        worldMap.setView(nowPt, 16);
      } else {
        userMarker.setLatLng(nowPt); userAccuracyCircle.setLatLng(nowPt).setRadius(accuracy || 20); trailPolyline.setLatLngs(trailCoords);
        if (followUserGps) worldMap.panTo(nowPt, { animate: true });
      }
      if (st) st.textContent = `GPS Live • ±${Math.round(accuracy || 0)}m accuracy`;
      document.getElementById("mapTrackStartBtn")?.classList.add("hidden"); document.getElementById("mapTrackStopBtn")?.classList.remove("hidden");
      updateTelemetryReadout();
    },
    (err) => { if (st) st.textContent = `GPS Error: ${err.message}. Turn on Location/GPS.`; stopLiveGpsTracking(); },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
  );
}
function stopLiveGpsTracking() {
  if (gpsWatchId !== null) { navigator.geolocation.clearWatch(gpsWatchId); gpsWatchId = null; }
  document.getElementById("mapTrackStartBtn")?.classList.remove("hidden"); document.getElementById("mapTrackStopBtn")?.classList.add("hidden");
  const st = document.getElementById("mapStatusBadge"); if (st && !st.textContent.startsWith("GPS Error")) st.textContent = "GPS Tracking Paused";
}
function recenterOnMyLocation() { if (!lastKnownCoords) { startLiveGpsTracking(); return; } followUserGps = true; if (worldMap) worldMap.setView([lastKnownCoords.lat, lastKnownCoords.lng], 16); }
function clearMapTrail() { trailCoords = lastKnownCoords ? [[lastKnownCoords.lat, lastKnownCoords.lng]] : []; totalDistanceMeters = 0; if (trailPolyline) trailPolyline.setLatLngs(trailCoords); updateTelemetryReadout(); }
function updateTelemetryReadout() {
  const cEl = document.getElementById("mapTelemetryCoords"), dEl = document.getElementById("mapTelemetryDist"), sEl = document.getElementById("mapTelemetrySpeed");
  if (cEl) cEl.textContent = lastKnownCoords ? `${lastKnownCoords.lat.toFixed(5)}, ${lastKnownCoords.lng.toFixed(5)}` : "—";
  if (dEl) dEl.textContent = totalDistanceMeters >= 1000 ? `${(totalDistanceMeters / 1000).toFixed(2)} km` : `${Math.round(totalDistanceMeters)} m`;
  if (sEl) sEl.textContent = lastKnownCoords?.speed != null ? `${(lastKnownCoords.speed * 3.6).toFixed(1)} km/h` : "0.0 km/h";
}
async function searchWorldPlace() {
  const q = (document.getElementById("mapSearchInput")?.value || "").trim(), resBox = document.getElementById("mapSearchResults");
  if (!q || !resBox) return;
  resBox.classList.remove("hidden"); resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--muted);">Searching worldwide...</div>`;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`), places = await r.json();
    if (!places.length) { resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--muted);">No places found for "${escapeHtml(q)}".</div>`; return; }
    resBox.innerHTML = places.map((p) => `<button class="map-search-item" onclick="focusMapPlace(${p.lat}, ${p.lon}, '${escapeHtml(p.display_name).replace(/'/g, "\\'")}')">&#128205; ${escapeHtml(p.display_name)}</button>`).join("");
  } catch (err) { resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--red);">Search error: ${escapeHtml(err.message)}</div>`; }
}
function focusMapPlace(lat, lon, label) {
  initMapView(); followUserGps = false; document.getElementById("mapSearchResults")?.classList.add("hidden");
  if (searchPinMarker) worldMap.removeLayer(searchPinMarker);
  searchPinMarker = L.marker([lat, lon]).addTo(worldMap).bindPopup(`<strong>${escapeHtml(label)}</strong><br><small>${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)}</small>`).openPopup();
  worldMap.setView([lat, lon], 14);
}
function saveCurrentMapPin() {
  const target = lastKnownCoords || (worldMap ? { lat: worldMap.getCenter().lat, lng: worldMap.getCenter().lng } : null);
  if (!target) return alert("Start GPS or pan the map first.");
  const label = (prompt("Name this location pin (e.g., Exam Center, Home, Library):", "My Saved Spot") || "").trim();
  if (!label) return;
  savedMapPins.unshift({ id: `pin_${Date.now()}`, label, lat: target.lat, lng: target.lng, savedAt: new Date().toISOString() }); saveMapPins();
}
function renderSavedMapPins() {
  const el = document.getElementById("mapSavedPinsList"); if (!el) return;
  if (!savedMapPins.length) { el.innerHTML = `<span style="font-size:0.82rem; color:var(--muted);">No saved pins yet.</span>`; return; }
  el.innerHTML = savedMapPins.map((p) => `<div class="map-pin-chip"><button type="button" class="btn btn-outline btn-sm" onclick="focusMapPlace(${p.lat}, ${p.lng}, '${escapeHtml(p.label).replace(/'/g, "\\'")}')">&#128205; ${escapeHtml(p.label)}</button><button type="button" class="btn btn-outline btn-sm" style="color:var(--red); padding:4px 7px;" onclick="deleteMapPin('${p.id}')">&#10005;</button></div>`).join("");
}
function deleteMapPin(id) { savedMapPins = savedMapPins.filter((p) => p.id !== id); saveMapPins(); }
function copyCurrentCoords() {
  if (!lastKnownCoords) return alert("Start GPS Live Tracking first to get your exact coordinates.");
  const txt = `${lastKnownCoords.lat.toFixed(6)}, ${lastKnownCoords.lng.toFixed(6)}`;
  aiCopyTextSafe(txt, null); alert(`Copied live coordinates: ${txt}`);
}

function cleanupExtrasOnLogout() {
  resetAiGeneratingState();
  pauseCricliveAuto();
  closeCricliveModal();
  stopPlaylistPlayer();
  activePlaylistSection = "ALL";
  stopLiveGpsTracking();
  if (worldMap) {
    if (userMarker) { worldMap.removeLayer(userMarker); userMarker = null; }
    if (userAccuracyCircle) { worldMap.removeLayer(userAccuracyCircle); userAccuracyCircle = null; }
    if (trailPolyline) { worldMap.removeLayer(trailPolyline); trailPolyline = null; }
    if (searchPinMarker) { worldMap.removeLayer(searchPinMarker); searchPinMarker = null; }
  }
  trailCoords = []; lastKnownCoords = null; totalDistanceMeters = 0; updateTelemetryReadout();
  aiThreads = []; activeAiThreadId = null; aiSessionAttachments = {}; clearAiAttachment();
  linguistSaved = []; lastLinguistResult = null;
}

document.addEventListener("DOMContentLoaded", () => {
  try { initLithiumAiView(); } catch {}
});
