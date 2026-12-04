const DATABASE_URL =
  "https://gist.githubusercontent.com/Muhammadbilolxon/c62cfa3f7832867088b2f2f729e2d684/raw/884dc8038d7bae05100b902c32afb5384774dd39/words.json";

const GOOGLE_CLIENT_ID = "520871762163-remd41gs8g6u4qootpblmkqobj4l5q24.apps.googleusercontent.com";

const FIREBASE_CONFIG = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  projectId: "YOUR_FIREBASE_PROJECT_ID"
};

const STORAGE_KEYS = {
  USER: "ielts_vocab_pro_user_v3",
  PROGRESS: "ielts_vocab_pro_progress_v3"
};

let allWords = [];
let isLoadingWords = false;
let currentUser = null;
let userProgress = {
  learnedIds: [],
  myWords: [],
  quizScore: 0,
  updatedAt: 0
};

// Daily Words State
let dailyWordsList = [];
let dailyIndex = 0;
let showAllDailyExamples = false;
let showDailyTranslation = false;

// Other Sections State
let activeSection = null;
let sectionIndex = 0;
let selectedTopic = "ALL";
let quizOptionsCache = null;

// DOM Elements
const homeScreen = document.getElementById("homeScreen");
const dailyWordsScreen = document.getElementById("dailyWordsScreen");

const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const googleButtonContainer = document.getElementById("googleButtonContainer");
const googleSetupHint = document.getElementById("googleSetupHint");
const googleConnectedBadge = document.getElementById("googleConnectedBadge");
const googleEmailInput = document.getElementById("googleEmailInput");
const fullNameInput = document.getElementById("fullNameInput");
const nicknameInput = document.getElementById("nicknameInput");
const authError = document.getElementById("authError");
const presetChips = document.getElementById("presetChips");

const greetingTitle = document.getElementById("greetingTitle");
const profileNicknameText = document.getElementById("profileNicknameText");
const profileBtn = document.getElementById("profileBtn");
const editNicknameBtn = document.getElementById("editNicknameBtn");

const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const searchStatus = document.getElementById("searchStatus");
const searchResults = document.getElementById("searchResults");

const vocabCountLabel = document.getElementById("vocabCountLabel");
const learnedCountLabel = document.getElementById("learnedCountLabel");
const progressHeadline = document.getElementById("progressHeadline");

const sectionModal = document.getElementById("sectionModal");
const sectionModalTitle = document.getElementById("sectionModalTitle");
const sectionModalSubtitle = document.getElementById("sectionModalSubtitle");
const sectionModalBody = document.getElementById("sectionModalBody");
const closeSectionModalBtn = document.getElementById("closeSectionModalBtn");

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function sanitizeNickname(raw) {
  return raw.trim().replace(/^@+/, "").replace(/\s+/g, "_");
}

function getWordKey(item, idx = 0) {
  return String(item?.id ?? `${item?.word || "word"}_${idx}`);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadUserFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadProgressFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROGRESS);
    if (!raw) return { learnedIds: [], myWords: [], quizScore: 0, updatedAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      learnedIds: Array.isArray(parsed.learnedIds) ? parsed.learnedIds : [],
      myWords: Array.isArray(parsed.myWords) ? parsed.myWords : [],
      quizScore: Number(parsed.quizScore) || 0,
      updatedAt: Number(parsed.updatedAt) || 0
    };
  } catch {
    return { learnedIds: [], myWords: [], quizScore: 0, updatedAt: 0 };
  }
}

/* ==========================================
   FIREBASE FIRESTORE CLOUD SYNC
========================================== */
function hasFirebaseConfigured() {
  return (
    FIREBASE_CONFIG.projectId &&
    !FIREBASE_CONFIG.projectId.startsWith("YOUR_") &&
    FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith("YOUR_")
  );
}

function getUserDocId() {
  const email = (currentUser?.email || "").trim().toLowerCase();
  if (!email) return null;
  return encodeURIComponent(email);
}

function getFirestoreDocUrl() {
  const docId = getUserDocId();
  if (!docId || !hasFirebaseConfigured()) return null;
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/user_progress/${docId}?key=${FIREBASE_CONFIG.apiKey}`;
}

function mergeProgressData(localProg, cloudProg) {
  const learnedSet = new Set([
    ...(Array.isArray(localProg.learnedIds) ? localProg.learnedIds : []),
    ...(Array.isArray(cloudProg.learnedIds) ? cloudProg.learnedIds : [])
  ]);
  const myWordsSet = new Set([
    ...(Array.isArray(localProg.myWords) ? localProg.myWords : []),
    ...(Array.isArray(cloudProg.myWords) ? cloudProg.myWords : [])
  ]);

  return {
    learnedIds: Array.from(learnedSet),
    myWords: Array.from(myWordsSet),
    quizScore: Math.max(Number(localProg.quizScore) || 0, Number(cloudProg.quizScore) || 0),
    updatedAt: Math.max(Number(localProg.updatedAt) || 0, Number(cloudProg.updatedAt) || 0)
  };
}

async function pushProgressToCloud(progObj) {
  const url = getFirestoreDocUrl();
  if (!url) return;

  const body = {
    fields: {
      email: { stringValue: (currentUser?.email || "").toLowerCase() },
      nickname: { stringValue: currentUser?.nickname || "" },
      learnedIds: {
        arrayValue: {
          values: (progObj.learnedIds || []).map((id) => ({ stringValue: String(id) }))
        }
      },
      myWords: {
        arrayValue: {
          values: (progObj.myWords || []).map((id) => ({ stringValue: String(id) }))
        }
      },
      quizScore: { integerValue: String(Number(progObj.quizScore) || 0) },
      updatedAt: { integerValue: String(Number(progObj.updatedAt) || Date.now()) }
    }
  };

  try {
    await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (err) {
    console.warn("Firebase ga yozishda xato:", err);
  }
}

async function pullAndSyncCloudProgress() {
  const url = getFirestoreDocUrl();
  if (!url) return;

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      if (res.status === 404 && (userProgress.learnedIds.length || userProgress.myWords.length)) {
        await pushProgressToCloud(userProgress);
      }
      return;
    }

    const doc = await res.json();
    const f = doc.fields || {};
    const cloudProg = {
      learnedIds: (f.learnedIds?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean),
      myWords: (f.myWords?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean),
      quizScore: Number(f.quizScore?.integerValue) || 0,
      updatedAt: Number(f.updatedAt?.integerValue) || 0
    };

    const merged = mergeProgressData(userProgress, cloudProg);
    userProgress = merged;
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(userProgress));
    updateStatsUI();

    if (!dailyWordsScreen.classList.contains("hidden")) {
      renderDailyWordsScreen();
    }
    if (activeSection) {
      renderSectionModal();
    }

    await pushProgressToCloud(userProgress);
  } catch (err) {
    console.warn("Firebase dan o'qishda xato:", err);
  }
}

function saveProgressToStorage() {
  userProgress.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(userProgress));
  updateStatsUI();
  pushProgressToCloud(userProgress);
}

function saveUserToStorage(userObj) {
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userObj));
  currentUser = userObj;
  applyUserToUI();
  pullAndSyncCloudProgress();
}

function decodeJwtPayload(token) {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

function handleGoogleCredentialResponse(response) {
  const payload = decodeJwtPayload(response.credential);
  if (!payload) return;

  if (payload.email) googleEmailInput.value = payload.email;
  if (payload.name) fullNameInput.value = payload.name;
  if (!nicknameInput.value.trim() && payload.name) {
    nicknameInput.value = sanitizeNickname(payload.name.split(" ")[0]);
  }

  googleConnectedBadge.textContent = `Google ulandi: ${payload.email || payload.name}`;
  googleConnectedBadge.classList.remove("hidden");

  if (payload.email) {
    const nextUser = {
      provider: "google",
      email: payload.email,
      fullName: payload.name || currentUser?.fullName || "Learner",
      nickname: sanitizeNickname(nicknameInput.value || currentUser?.nickname || payload.name?.split(" ")[0] || "Learner"),
      updatedAt: new Date().toISOString()
    };
    saveUserToStorage(nextUser);
  }
}

function initGoogleSignIn() {
  if (!GOOGLE_CLIENT_ID) {
    googleSetupHint.textContent =
      "Google Account oynasi uchun app.js ichidagi GOOGLE_CLIENT_ID ga Web Client ID kiriting.";
    googleSetupHint.classList.remove("hidden");
    return;
  }

  googleSetupHint.classList.add("hidden");
  if (window.google?.accounts?.id) {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: handleGoogleCredentialResponse
    });
    window.google.accounts.id.renderButton(googleButtonContainer, {
      theme: "outline",
      size: "large",
      width: 360,
      text: "continue_with"
    });
  }
}

function openAuthModal(prefill = true) {
  authError.classList.add("hidden");
  if (prefill && currentUser) {
    googleEmailInput.value = currentUser.email || "";
    fullNameInput.value = currentUser.fullName || "";
    nicknameInput.value = currentUser.nickname || "";
  }
  initGoogleSignIn();
  authModal.classList.remove("hidden");
  refreshIcons();
}

function closeAuthModal() {
  authModal.classList.add("hidden");
}

function applyUserToUI() {
  if (!currentUser || !currentUser.nickname) {
    greetingTitle.textContent = "Ready, Learner?";
    profileNicknameText.textContent = "Nickname";
    return;
  }
  greetingTitle.textContent = `Ready, ${currentUser.nickname}?`;
  profileNicknameText.textContent = currentUser.nickname;
}

function updateStatsUI() {
  const totalCount = allWords.length;
  const learnedCount = userProgress.learnedIds.length;
  const savedCount = userProgress.myWords.length;

  if (totalCount > 0) {
    vocabCountLabel.textContent = `Explore ${totalCount.toLocaleString()} IELTS words`;
    searchInput.placeholder = `Search ${totalCount.toLocaleString()}+ IELTS words...`;
    progressHeadline.textContent = `${totalCount.toLocaleString()} ta so'z ulandi • ${learnedCount} o'rganildi`;
  }
  learnedCountLabel.textContent = `${learnedCount} words learned • ${savedCount} saved`;
}

async function loadVocabulary() {
  if (isLoadingWords) return;
  isLoadingWords = true;
  progressHeadline.textContent = "So'zlar bazasi yuklanmoqda...";

  try {
    const response = await fetch(DATABASE_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("JSON massivi kutilgan edi");

    allWords = data.map((item, idx) => ({
      ...item,
      __key: getWordKey(item, idx)
    }));

    dailyWordsList = allWords.slice(0, 10);
    updateStatsUI();

    if (searchInput.value.trim()) runSearch(searchInput.value);
  } catch (err) {
    console.error("Bazaga ulanish xatosi:", err);
    progressHeadline.textContent = "Bazaga ulanishda muammo yuz berdi";
  } finally {
    isLoadingWords = false;
  }
}

/* Search */
function runSearch(query) {
  const q = query.trim().toLowerCase();
  clearSearchBtn.classList.toggle("hidden", q.length === 0);

  if (!q) {
    searchStatus.classList.add("hidden");
    searchResults.classList.add("hidden");
    searchResults.innerHTML = "";
    return;
  }

  searchStatus.classList.remove("hidden");
  if (!allWords.length) {
    searchStatus.textContent = "So'zlar yuklanmoqda...";
    return;
  }

  const matches = allWords.filter((item) =>
    [item.word, item.uzbek, item.definition, item.topic, item.level]
      .some((field) => String(field || "").toLowerCase().includes(q))
  );

  searchStatus.textContent = `Topildi: ${matches.length} ta natija (30 tasi ko'rsatiladi)`;
  searchResults.classList.remove("hidden");

  if (!matches.length) {
    searchResults.innerHTML = `<div class="result-item"><p class="result-def">"${escapeHtml(query)}" bo'yicha so'z topilmadi.</p></div>`;
    return;
  }

  searchResults.innerHTML = matches
    .slice(0, 30)
    .map((entry) => {
      const meta = [entry.pos, entry.level, entry.topic].filter(Boolean).join(" • ");
      return `
        <article class="result-item">
          <div class="result-top">
            <span class="result-word">${escapeHtml(entry.word)}</span>
            ${meta ? `<span class="result-meta">${escapeHtml(meta)}</span>` : ""}
          </div>
          ${entry.uzbek ? `<div class="result-uzbek">${escapeHtml(entry.uzbek)}</div>` : ""}
          ${entry.definition ? `<div class="result-def">${escapeHtml(entry.definition)}</div>` : ""}
        </article>
      `;
    })
    .join("");
}

/* ==========================================
   FULL-SCREEN DAILY WORDS IMPLEMENTATION
========================================== */
function highlightTargetWord(sentence, targetWord) {
  const safeSentence = escapeHtml(sentence);
  const cleanWord = String(targetWord || "").trim();
  if (!cleanWord) return safeSentence;
  const escapedRegex = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b(${escapedRegex}\\w*)\\b`, "gi");
  return safeSentence.replace(regex, `<span class="word-highlight">$1</span>`);
}

function showDailyToast(text) {
  const toast = document.getElementById("dailyActionToast");
  toast.textContent = text;
  toast.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), 2400);
}

function renderDailyWordsScreen() {
  if (!dailyWordsList.length) {
    dailyWordsList = allWords.slice(0, 10);
  }
  if (!dailyWordsList.length) return;

  const total = dailyWordsList.length;
  if (dailyIndex >= total) dailyIndex = 0;
  if (dailyIndex < 0) dailyIndex = total - 1;

  const entry = dailyWordsList[dailyIndex];
  const learnedToday = dailyWordsList.filter((w) => userProgress.learnedIds.includes(w.__key)).length;
  const isLearned = userProgress.learnedIds.includes(entry.__key);
  const isSaved = userProgress.myWords.includes(entry.__key);

  document.getElementById("dailyCounterText").textContent = `${learnedToday} / ${total}`;
  document.getElementById("dailyWordTitle").textContent = entry.word || "";
  document.getElementById("dailyPhonetic").textContent = entry.phonetic || `/${String(entry.word || "").toLowerCase()}/`;
  document.getElementById("dailyPosBadge").textContent = String(entry.pos || "WORD").toUpperCase();
  document.getElementById("dailyDefinitionText").textContent = entry.definition || "No definition provided.";

  const transEl = document.getElementById("dailyTranslationBox");
  transEl.textContent = `O'zbekcha: ${entry.uzbek || "Tarjima kiritilmagan"}`;
  transEl.classList.toggle("hidden", !showDailyTranslation);

  const examples = Array.isArray(entry.examples) && entry.examples.length
    ? entry.examples
    : [`Using the word "${entry.word}" accurately strengthens IELTS writing and speaking.`];

  const visibleCount = showAllDailyExamples ? examples.length : Math.min(3, examples.length);
  document.getElementById("dailyExamplesList").innerHTML = examples
    .slice(0, visibleCount)
    .map((ex) => `<li>${highlightTargetWord(ex, entry.word)}</li>`)
    .join("");

  const moreBtn = document.getElementById("dailyMoreExamplesBtn");
  if (examples.length > 3) {
    moreBtn.classList.remove("hidden");
    const hiddenCount = examples.length - 3;
    document.getElementById("dailyMoreExamplesText").textContent = showAllDailyExamples
      ? "Show fewer examples"
      : `Show ${hiddenCount} more examples`;
  } else {
    moreBtn.classList.add("hidden");
  }

  document.getElementById("dailyLearnedBtn").classList.toggle("learned-active", isLearned);
  document.getElementById("dailySaveBookmarkBtn").classList.toggle("saved", isSaved);

  document.getElementById("dailyDots").innerHTML = dailyWordsList
    .map(
      (_, i) =>
        `<button type="button" class="daily-dot ${i === dailyIndex ? "active" : ""}" data-dot="${i}" aria-label="Word ${i + 1}"></button>`
    )
    .join("");

  refreshIcons();
}

function openDailyWordsScreen() {
  showAllDailyExamples = false;
  showDailyTranslation = false;
  homeScreen.classList.add("hidden");
  dailyWordsScreen.classList.remove("hidden");
  window.scrollTo(0, 0);
  renderDailyWordsScreen();
}

function closeDailyWordsScreen() {
  dailyWordsScreen.classList.add("hidden");
  homeScreen.classList.remove("hidden");
  updateStatsUI();
}

// Daily Words Event Listeners
document.getElementById("dailyBackBtn").addEventListener("click", closeDailyWordsScreen);

document.getElementById("dailySaveBookmarkBtn").addEventListener("click", () => {
  const entry = dailyWordsList[dailyIndex];
  if (!entry) return;
  const idx = userProgress.myWords.indexOf(entry.__key);
  if (idx >= 0) {
    userProgress.myWords.splice(idx, 1);
    showDailyToast("My Words dan olib tashlandi");
  } else {
    userProgress.myWords.push(entry.__key);
    showDailyToast("My Words ga saqlandi");
  }
  saveProgressToStorage();
  renderDailyWordsScreen();
});

document.getElementById("dailyMoreExamplesBtn").addEventListener("click", () => {
  showAllDailyExamples = !showAllDailyExamples;
  renderDailyWordsScreen();
});

document.getElementById("dailyListenBtn").addEventListener("click", () => {
  const entry = dailyWordsList[dailyIndex];
  if (!entry || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(entry.word);
  utter.lang = "en-US";
  utter.rate = 0.92;
  window.speechSynthesis.speak(utter);
});

document.getElementById("dailyPracticeBtn").addEventListener("click", () => {
  const entry = dailyWordsList[dailyIndex];
  if (!entry) return;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showDailyToast(`Talaffuz qiling: "${entry.word}"`);
    return;
  }
  const recog = new SpeechRecognition();
  recog.lang = "en-US";
  showDailyToast("Gapiring, tinglanmoqda...");
  recog.onresult = (event) => {
    const spoken = event.results[0][0].transcript.toLowerCase();
    if (spoken.includes(entry.word.toLowerCase())) {
      showDailyToast(`Ajoyib! To'g'ri talaffuz: "${spoken}"`);
    } else {
      showDailyToast(`Eshitildi: "${spoken}" — yana urinib ko'ring`);
    }
  };
  recog.onerror = () => showDailyToast("Mikrofon ruxsatini tekshiring");
  recog.start();
});

document.getElementById("dailyLearnedBtn").addEventListener("click", () => {
  const entry = dailyWordsList[dailyIndex];
  if (!entry) return;
  const idx = userProgress.learnedIds.indexOf(entry.__key);
  if (idx >= 0) {
    userProgress.learnedIds.splice(idx, 1);
    showDailyToast("O'rganilganlardan olib tashlandi");
  } else {
    userProgress.learnedIds.push(entry.__key);
    showDailyToast("O'rganildi deb belgilandi!");
  }
  saveProgressToStorage();
  renderDailyWordsScreen();
});

document.getElementById("dailyTranslateBtn").addEventListener("click", () => {
  showDailyTranslation = !showDailyTranslation;
  renderDailyWordsScreen();
});

document.getElementById("dailyShareBtn").addEventListener("click", async () => {
  const entry = dailyWordsList[dailyIndex];
  if (!entry) return;
  const text = `${entry.word} (${entry.pos || ""}) — ${entry.definition}\nO'zbekcha: ${entry.uzbek || ""}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: entry.word, text });
      return;
    } catch {}
  }
  await navigator.clipboard?.writeText(text);
  showDailyToast("So'z va tarjima nusxalandi!");
});

document.getElementById("dailyPrevBtn").addEventListener("click", () => {
  dailyIndex--;
  showAllDailyExamples = false;
  showDailyTranslation = false;
  renderDailyWordsScreen();
});

document.getElementById("dailyNextBtn").addEventListener("click", () => {
  dailyIndex++;
  showAllDailyExamples = false;
  showDailyTranslation = false;
  renderDailyWordsScreen();
});

document.getElementById("dailyDots").addEventListener("click", (e) => {
  const dot = e.target.closest(".daily-dot");
  if (!dot) return;
  dailyIndex = Number(dot.dataset.dot) || 0;
  showAllDailyExamples = false;
  showDailyTranslation = false;
  renderDailyWordsScreen();
});

/* Other Sections Modal */
function getSectionPool(action) {
  if (action === "learned-words") return allWords.filter((w) => userProgress.learnedIds.includes(w.__key));
  if (action === "my-words") return allWords.filter((w) => userProgress.myWords.includes(w.__key));
  if (action === "smart-review") {
    const learned = allWords.filter((w) => userProgress.learnedIds.includes(w.__key));
    return learned.length ? learned : allWords.slice(0, 15);
  }
  if (action === "topic-based") {
    if (selectedTopic === "ALL") return allWords;
    return allWords.filter((w) => String(w.topic || "").toLowerCase() === selectedTopic.toLowerCase());
  }
  return allWords;
}

function renderSectionModal() {
  const metaMap = {
    "smart-review": ["Smart Review", "Unutish arafasidagi so'zlarni takrorlash"],
    "vocab-library": ["Vocab Library", "To'liq IELTS lug'at bazasi"],
    "vocabulary-quiz": ["Vocabulary Quiz", `Joriy ball: ${userProgress.quizScore}`],
    "learned-words": ["Learned Words", "O'rganilgan so'zlar arxivi"],
    "illustrations": ["Illustrations", "Vizual assotsiatsiya kartochkalari"],
    "topic-based": ["Topic-Based", "Mavzular bo'yicha saralash"],
    "my-words": ["My Words", "Saqlangan so'zlaringiz"]
  };

  const [title, subtitle] = metaMap[activeSection] || ["Bo'lim", ""];
  sectionModalTitle.textContent = title;
  sectionModalSubtitle.textContent = subtitle;

  if (!allWords.length) {
    sectionModalBody.innerHTML = `<p class="result-def">Bazadagi so'zlar hali yuklanmagan.</p>`;
    return;
  }

  if (activeSection === "topic-based") {
    const topics = ["ALL", ...Array.from(new Set(allWords.map((w) => w.topic).filter(Boolean))).slice(0, 12)];
    const list = getSectionPool("topic-based").slice(0, 25);
    sectionModalBody.innerHTML = `
      <div class="topic-pills">
        ${topics
          .map((t) => `<button type="button" class="topic-pill ${selectedTopic === t ? "active" : ""}" data-topic="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
          .join("")}
      </div>
      <div class="search-results" style="display:flex; max-height:310px;">
        ${list
          .map(
            (w) => `
          <div class="result-item">
            <div class="result-top">
              <span class="result-word">${escapeHtml(w.word)}</span>
              <span class="result-meta">${escapeHtml(w.topic || "General")}</span>
            </div>
            <div class="result-uzbek">${escapeHtml(w.uzbek || "")}</div>
            <div class="result-def">${escapeHtml(w.definition || "")}</div>
          </div>`
          )
          .join("")}
      </div>
    `;
    return;
  }

  if (activeSection === "vocabulary-quiz") {
    if (!quizOptionsCache) {
      const target = allWords[Math.floor(Math.random() * allWords.length)];
      const distractors = [];
      while (distractors.length < 3 && allWords.length > 4) {
        const rand = allWords[Math.floor(Math.random() * allWords.length)];
        if (rand.__key !== target.__key && !distractors.some((d) => d.__key === rand.__key)) distractors.push(rand);
      }
      quizOptionsCache = { target, choices: [target, ...distractors].sort(() => Math.random() - 0.5), answered: null };
    }

    const { target, choices, answered } = quizOptionsCache;
    sectionModalBody.innerHTML = `
      <div class="flashcard-box">
        <span class="result-meta">${escapeHtml(target.pos || "WORD")} • ${escapeHtml(target.level || "IELTS")}</span>
        <div class="flashcard-word" style="margin-top:8px;">${escapeHtml(target.word)}</div>
        <div class="flashcard-def">${escapeHtml(target.definition || "")}</div>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${choices
            .map((ch) => {
              let cls = "quiz-option";
              if (answered) {
                if (ch.__key === target.__key) cls += " correct";
                else if (ch.__key === answered) cls += " wrong";
              }
              return `<button type="button" class="${cls}" data-choice="${escapeHtml(ch.__key)}">${escapeHtml(ch.uzbek || ch.word)}</button>`;
            })
            .join("")}
        </div>
        <div class="card-controls" style="margin-top:12px;">
          <button type="button" id="nextQuizBtn" class="btn-secondary">Keyingi savol</button>
        </div>
      </div>
    `;
    return;
  }

  const pool = getSectionPool(activeSection);
  if (!pool.length) {
    sectionModalBody.innerHTML = `<p class="result-def">Bu bo'limda hozircha so'zlar yo'q.</p>`;
    return;
  }

  if (sectionIndex >= pool.length) sectionIndex = 0;
  const currentWord = pool[sectionIndex];
  const isLearned = userProgress.learnedIds.includes(currentWord.__key);
  const isSaved = userProgress.myWords.includes(currentWord.__key);

  sectionModalBody.innerHTML = `
    <div class="flashcard-box">
      <div class="result-top">
        <span class="result-meta">${sectionIndex + 1} / ${pool.length}</span>
        <span class="result-meta">${escapeHtml(currentWord.topic || "General")}</span>
      </div>
      <div class="flashcard-word" style="margin-top:10px;">${escapeHtml(currentWord.word)}</div>
      <div class="flashcard-uzbek">${escapeHtml(currentWord.uzbek || "")}</div>
      <div class="flashcard-def">${escapeHtml(currentWord.definition || "")}</div>
      <div class="card-controls">
        <button type="button" id="prevCardBtn" class="btn-secondary">Oldingi</button>
        <button type="button" id="nextCardBtn" class="btn-secondary">Keyingi</button>
        <button type="button" id="toggleLearnBtn" class="btn-secondary ${isLearned ? "active-state" : ""}">
          ${isLearned ? "O'rganilgan" : "O'rgandim"}
        </button>
        <button type="button" id="toggleSaveBtn" class="btn-secondary ${isSaved ? "active-state" : ""}">
          ${isSaved ? "Saqlangan" : "Saqlash"}
        </button>
      </div>
    </div>
  `;
}

function openSectionModal(action) {
  if (action === "daily-words") {
    openDailyWordsScreen();
    return;
  }
  activeSection = action;
  sectionIndex = 0;
  quizOptionsCache = null;
  sectionModal.classList.remove("hidden");
  renderSectionModal();
  refreshIcons();
}

function closeSectionModal() {
  activeSection = null;
  sectionModal.classList.add("hidden");
}

// Auth & Global Events
authForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const email = googleEmailInput.value.trim();
  const fullName = fullNameInput.value.trim();
  const cleanNick = sanitizeNickname(nicknameInput.value);

  if (!email.includes("@") || fullName.length < 2 || cleanNick.length < 3) {
    authError.textContent = "Barcha maydonlarni to'g'ri to'ldiring.";
    authError.classList.remove("hidden");
    return;
  }

  authError.classList.add("hidden");
  saveUserToStorage({
    provider: "google",
    email,
    fullName,
    nickname: cleanNick,
    updatedAt: new Date().toISOString()
  });
  closeAuthModal();
});

presetChips.addEventListener("click", (e) => {
  const chip = e.target.closest(".preset-chip");
  if (chip) nicknameInput.value = chip.dataset.nick || "";
});

profileBtn.addEventListener("click", () => openAuthModal(true));
editNicknameBtn.addEventListener("click", () => openAuthModal(true));

searchInput.addEventListener("input", (e) => runSearch(e.target.value));
clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  runSearch("");
});

document.querySelectorAll("[data-action]").forEach((el) => {
  el.addEventListener("click", () => openSectionModal(el.dataset.action));
});

closeSectionModalBtn.addEventListener("click", closeSectionModal);
sectionModal.addEventListener("click", (e) => {
  if (e.target === sectionModal) closeSectionModal();
});

sectionModalBody.addEventListener("click", (e) => {
  const topicBtn = e.target.closest(".topic-pill");
  if (topicBtn) {
    selectedTopic = topicBtn.dataset.topic;
    renderSectionModal();
    return;
  }

  const choiceBtn = e.target.closest(".quiz-option");
  if (choiceBtn && quizOptionsCache && !quizOptionsCache.answered) {
    quizOptionsCache.answered = choiceBtn.dataset.choice;
    if (quizOptionsCache.answered === quizOptionsCache.target.__key) {
      userProgress.quizScore += 1;
      saveProgressToStorage();
    }
    renderSectionModal();
    return;
  }

  if (e.target.closest("#nextQuizBtn")) {
    quizOptionsCache = null;
    renderSectionModal();
    return;
  }

  const pool = getSectionPool(activeSection);
  if (e.target.closest("#prevCardBtn")) {
    sectionIndex = (sectionIndex - 1 + pool.length) % pool.length;
    renderSectionModal();
  } else if (e.target.closest("#nextCardBtn")) {
    sectionIndex = (sectionIndex + 1) % pool.length;
    renderSectionModal();
  } else if (e.target.closest("#toggleLearnBtn") && pool[sectionIndex]) {
    const key = pool[sectionIndex].__key;
    const idx = userProgress.learnedIds.indexOf(key);
    if (idx >= 0) userProgress.learnedIds.splice(idx, 1);
    else userProgress.learnedIds.push(key);
    saveProgressToStorage();
    renderSectionModal();
  } else if (e.target.closest("#toggleSaveBtn") && pool[sectionIndex]) {
    const key = pool[sectionIndex].__key;
    const idx = userProgress.myWords.indexOf(key);
    if (idx >= 0) userProgress.myWords.splice(idx, 1);
    else userProgress.myWords.push(key);
    saveProgressToStorage();
    renderSectionModal();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  refreshIcons();
  currentUser = loadUserFromStorage();
  userProgress = loadProgressFromStorage();
  applyUserToUI();

  if (!currentUser || !currentUser.nickname) {
    openAuthModal(false);
  } else {
    pullAndSyncCloudProgress();
  }

  loadVocabulary();
});
