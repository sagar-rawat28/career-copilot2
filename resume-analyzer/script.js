pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const resumeTextEl = document.getElementById("resumeText");
const jobDescriptionEl = document.getElementById("jobDescription");
const analyzeBtn = document.getElementById("analyzeBtn");
const statusText = document.getElementById("statusText");
const fileInput = document.getElementById("fileInput");
const uploadBtn = document.getElementById("uploadBtn");
const fileNameEl = document.getElementById("fileName");

const emptyState = document.getElementById("emptyState");
const loadingState = document.getElementById("loadingState");
const errorState = document.getElementById("errorState");
const report = document.getElementById("report");
const loadingLine = document.getElementById("loadingLine");

const LOADING_LINES = [
  "Reading your manuscript…",
  "Checking the margins…",
  "Cross-referencing the brief…",
  "Sharpening the red pen…",
  "Tallying the score…",
];

uploadBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  fileNameEl.textContent = file.name;

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    resumeTextEl.value = "Extracting text from PDF…";
    try {
      const text = await extractPdfText(file);
      resumeTextEl.value = text;
    } catch (err) {
      resumeTextEl.value = "";
      showError("Couldn't read that PDF. Try pasting the text directly instead.\n" + err.message);
    }
  } else {
    const text = await file.text();
    resumeTextEl.value = text;
  }
});

async function extractPdfText(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let fullText = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => item.str).join(" ");
    fullText += pageText + "\n\n";
  }
  return fullText.trim();
}

analyzeBtn.addEventListener("click", runAnalysis);

async function runAnalysis() {
  const resumeText = resumeTextEl.value.trim();
  const jobDescription = jobDescriptionEl.value.trim();

  if (resumeText.length < 40) {
    showError("Paste in more of your resume — at least a few lines — before running the markup.");
    return;
  }

  setLoading(true);

  let lineIdx = 0;
  const lineTimer = setInterval(() => {
    lineIdx = (lineIdx + 1) % LOADING_LINES.length;
    loadingLine.textContent = LOADING_LINES[lineIdx];
  }, 1400);

  try {
    const res = await fetch("/.netlify/functions/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumeText, jobDescription }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || `Request failed with status ${res.status}`);
    }

    renderReport(data, !!jobDescription);
  } catch (err) {
    showError(
      "The markup failed: " + err.message +
      "\n\nIf you're testing locally, make sure `netlify dev` is running and ANTHROPIC_API_KEY is set. If this is deployed, check the function logs in your Netlify dashboard."
    );
  } finally {
    clearInterval(lineTimer);
    setLoading(false);
  }
}

function setLoading(isLoading) {
  analyzeBtn.disabled = isLoading;
  statusText.textContent = isLoading ? "Working…" : "";
  if (isLoading) {
    emptyState.classList.add("hidden");
    errorState.classList.add("hidden");
    report.classList.add("hidden");
    loadingState.classList.remove("hidden");
    loadingLine.textContent = LOADING_LINES[0];
  } else {
    loadingState.classList.add("hidden");
  }
}

function showError(message) {
  emptyState.classList.add("hidden");
  loadingState.classList.add("hidden");
  report.classList.add("hidden");
  errorState.classList.remove("hidden");
  errorState.textContent = message;
}

function renderReport(data, hasJobDescription) {
  errorState.classList.add("hidden");
  emptyState.classList.add("hidden");
  report.classList.remove("hidden");

  document.getElementById("scoreNumber").textContent = data.overall_score ?? "–";
  document.getElementById("summaryText").textContent = data.summary || "";

  const miniScores = document.getElementById("miniScores");
  miniScores.innerHTML = "";
  const sections = data.section_scores || {};
  Object.entries(sections).forEach(([key, value]) => {
    const span = document.createElement("span");
    span.className = "mini-score";
    span.innerHTML = `<b>${value}</b> ${key.replace(/_/g, " ")}`;
    miniScores.appendChild(span);
  });

  const atsFill = document.getElementById("atsFill");
  const atsValue = document.getElementById("atsValue");
  const ats = data.ats_score ?? 0;
  atsFill.style.width = ats + "%";
  atsValue.textContent = ats + " / 100";

  fillList("strengthsList", data.strengths);
  fillList("weaknessesList", data.weaknesses);

  const keywordSection = document.getElementById("keywordSection");
  if (hasJobDescription) {
    keywordSection.classList.remove("hidden");
    fillTags("matchedKeywords", data.matched_keywords, "matched");
    fillTags("gapKeywords", data.keyword_gaps, "gap");
  } else {
    keywordSection.classList.add("hidden");
  }

  const formattingSection = document.getElementById("formattingSection");
  if (data.formatting_issues && data.formatting_issues.length) {
    formattingSection.classList.remove("hidden");
    fillList("formattingList", data.formatting_issues);
  } else {
    formattingSection.classList.add("hidden");
  }

  const rewritesList = document.getElementById("rewritesList");
  rewritesList.innerHTML = "";
  (data.bullet_rewrites || []).forEach((r) => {
    const card = document.createElement("div");
    card.className = "rewrite-card";
    card.innerHTML = `
      <div class="rewrite-orig">${escapeHtml(r.original)}</div>
      <div class="rewrite-new">${escapeHtml(r.improved)}</div>
      <div class="rewrite-reason">${escapeHtml(r.reason)}</div>
    `;
    rewritesList.appendChild(card);
  });

  report.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fillList(elId, items) {
  const el = document.getElementById(elId);
  el.innerHTML = "";
  (items || []).forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    el.appendChild(li);
  });
}

function fillTags(elId, items, kind) {
  const el = document.getElementById(elId);
  el.innerHTML = "";
  (items || []).forEach((text) => {
    const span = document.createElement("span");
    span.className = "kw-tag " + kind;
    span.textContent = text;
    el.appendChild(span);
  });
  if (!items || items.length === 0) {
    el.innerHTML = '<span class="kw-tag" style="opacity:0.5">none</span>';
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}
