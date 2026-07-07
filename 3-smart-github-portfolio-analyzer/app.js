const form = document.querySelector("#searchForm");
const usernameInput = document.querySelector("#username");
const analyzeButton = document.querySelector("#analyzeButton");
const demoButton = document.querySelector("#demoButton");
const statusBox = document.querySelector("#status");

const els = {
  profileCard: document.querySelector("#profileCard"),
  scoreValue: document.querySelector("#scoreValue"),
  repoCount: document.querySelector("#repoCount"),
  starCount: document.querySelector("#starCount"),
  forkCount: document.querySelector("#forkCount"),
  recentActivity: document.querySelector("#recentActivity"),
  insightsList: document.querySelector("#insightsList"),
  qualityLabel: document.querySelector("#qualityLabel"),
  languageCount: document.querySelector("#languageCount"),
  languageBars: document.querySelector("#languageBars"),
  reposList: document.querySelector("#reposList"),
  repoSummary: document.querySelector("#repoSummary"),
  headline: document.querySelector("#headline"),
};

const languageColors = [
  "#087f5b",
  "#2563eb",
  "#b45309",
  "#be123c",
  "#7c3aed",
  "#0f766e",
  "#4338ca",
  "#c2410c",
  "#15803d",
  "#0369a1",
];

form.addEventListener("submit", (event) => {
  event.preventDefault();
  analyze(usernameInput.value.trim());
});

demoButton.addEventListener("click", () => {
  usernameInput.value = "fadiomar1";
  analyze("fadiomar1");
});

async function analyze(username) {
  if (!username) {
    setStatus("اكتب اسم مستخدم صالح.");
    return;
  }

  setLoading(true);
  setStatus("جار جلب الحساب والمستودعات...");

  try {
    const [user, repos] = await Promise.all([fetchJson(`https://api.github.com/users/${username}`), fetchRepos(username)]);
    setStatus("جار تحليل جميع اللغات داخل المستودعات...");
    const languages = await fetchAllLanguages(repos);
    const analysis = buildAnalysis(user, repos, languages);
    render(user, repos, analysis);
    setStatus("");
  } catch (error) {
    resetData();
    setStatus(error.message || "تعذر جلب البيانات من GitHub.");
  } finally {
    setLoading(false);
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
    },
  });

  if (response.status === 404) {
    throw new Error("الحساب غير موجود.");
  }

  if (response.status === 403) {
    throw new Error("تم تجاوز حد GitHub المؤقت. حاول لاحقاً.");
  }

  if (!response.ok) {
    throw new Error("تعذر الاتصال بخدمة GitHub.");
  }

  return response.json();
}

async function fetchRepos(username) {
  const repos = [];
  for (let page = 1; page <= 3; page += 1) {
    const batch = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}&sort=updated`,
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((repo) => !repo.fork);
}

async function fetchAllLanguages(repos) {
  const totals = {};
  const chunkSize = 10;

  for (let index = 0; index < repos.length; index += chunkSize) {
    const chunk = repos.slice(index, index + chunkSize);
    const languageSets = await Promise.all(chunk.map((repo) => fetchJson(repo.languages_url)));

    languageSets.forEach((languages) => {
      Object.entries(languages).forEach(([language, bytes]) => {
        totals[language] = (totals[language] || 0) + bytes;
      });
    });
  }

  return totals;
}

function buildAnalysis(user, repos, languages) {
  const stars = sum(repos, "stargazers_count");
  const forks = sum(repos, "forks_count");
  const languageTotal = Object.keys(languages).length;
  const withDescriptions = repos.filter((repo) => repo.description).length;
  const withHomepages = repos.filter((repo) => repo.homepage).length;
  const recentRepos = repos.filter((repo) => daysSince(repo.pushed_at) <= 120).length;
  const popularRepos = repos.filter((repo) => repo.stargazers_count >= 5).length;

  const descriptionRatio = repos.length ? withDescriptions / repos.length : 0;
  const activityRatio = repos.length ? recentRepos / repos.length : 0;
  const languageScore = Math.min(languageTotal * 8, 24);
  const repoScore = Math.min(repos.length * 2.5, 22);
  const starScore = Math.min(stars * 1.8, 18);
  const polishScore = Math.min(descriptionRatio * 18 + withHomepages * 2, 20);
  const activityScore = Math.min(activityRatio * 16, 16);
  const score = Math.round(repoScore + starScore + languageScore + polishScore + activityScore);

  const insights = [];
  if (repos.length >= 12) insights.push("لديك حجم مستودعات جيد يوضح استمرارية في البناء والتجربة.");
  if (repos.length > 0 && descriptionRatio < 0.55) insights.push("عدد واضح من المستودعات يحتاج وصفاً مختصراً حتى يفهم الزائر قيمتها بسرعة.");
  if (recentRepos >= 3) insights.push("النشاط الحديث جيد ويعطي انطباعاً أن البورتفوليو حي ومحدث.");
  if (languageTotal >= 4) insights.push("تنوع اللغات مناسب ويعرض مرونة تقنية عبر أكثر من مسار.");
  if (popularRepos > 0) insights.push("وجود مستودعات عليها تفاعل خارجي يعزز قوة الحساب.");
  if (withHomepages < Math.min(3, repos.length)) insights.push("إضافة روابط live demo للمشاريع المهمة سترفع جودة العرض.");
  if (!user.bio) insights.push("نبذة الحساب فارغة؛ سطر واضح عن تخصصك سيحسن الانطباع الأول.");
  if (!insights.length) insights.push("ابدأ بمستودعات مكتملة، وصف واضح، وملفات README مركزة.");

  return {
    stars,
    forks,
    languages,
    score: Math.min(score, 100),
    insights,
    recentRepos,
    quality: qualityLabel(score),
  };
}

function render(user, repos, analysis) {
  const topRepos = [...repos]
    .sort((a, b) => b.stargazers_count + b.forks_count - (a.stargazers_count + a.forks_count))
    .slice(0, 6);
  const newestPush = repos.map((repo) => repo.pushed_at).sort().at(-1);

  els.headline.textContent = user.name || user.login;
  els.profileCard.innerHTML = `
    <img src="${escapeHtml(user.avatar_url)}" alt="${escapeHtml(user.login)} avatar" />
    <div>
      <h2>${escapeHtml(user.name || user.login)}</h2>
      <p>${escapeHtml(user.bio || user.location || "GitHub profile")}</p>
    </div>
  `;
  els.scoreValue.textContent = analysis.score;
  els.repoCount.textContent = repos.length.toLocaleString("ar");
  els.starCount.textContent = analysis.stars.toLocaleString("ar");
  els.forkCount.textContent = analysis.forks.toLocaleString("ar");
  els.recentActivity.textContent = newestPush ? formatDate(newestPush) : "--";
  els.qualityLabel.textContent = analysis.quality;
  els.repoSummary.textContent = `${topRepos.length} مستودعات`;
  els.insightsList.innerHTML = analysis.insights.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  renderLanguages(analysis.languages);
  renderRepos(topRepos);
}

function renderLanguages(languages) {
  const entries = Object.entries(languages).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((acc, [, bytes]) => acc + bytes, 0);

  els.languageCount.textContent = entries.length ? `${entries.length} لغة` : "--";
  els.languageBars.innerHTML = entries.length
    ? entries
        .map(([language, bytes], index) => {
          const percent = Math.max(1, Math.round((bytes / total) * 100));
          return `
            <div class="language-row">
              <div class="language-meta">
                <span>${escapeHtml(language)}</span>
                <span>${percent}% · ${formatBytes(bytes)}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width:${percent}%;background:${languageColors[index % languageColors.length]}"></div>
              </div>
            </div>
          `;
        })
        .join("")
    : `<p class="empty">لا توجد لغات مصنفة.</p>`;
}

function renderRepos(repos) {
  els.reposList.innerHTML = repos.length
    ? repos
        .map(
          (repo) => `
            <article class="repo-card">
              <a href="${escapeHtml(repo.html_url)}" target="_blank" rel="noreferrer">${escapeHtml(repo.name)}</a>
              <p>${escapeHtml(repo.description || "بدون وصف")}</p>
              <div class="repo-meta">
                <span>${escapeHtml(repo.language || "عام")}</span>
                <span>★ ${repo.stargazers_count}</span>
                <span>Forks ${repo.forks_count}</span>
                <span>${formatDate(repo.pushed_at)}</span>
              </div>
            </article>
          `,
        )
        .join("")
    : `<p class="empty">لا توجد مستودعات عامة غير fork.</p>`;
}

function resetData() {
  els.scoreValue.textContent = "--";
  els.repoCount.textContent = "--";
  els.starCount.textContent = "--";
  els.forkCount.textContent = "--";
  els.recentActivity.textContent = "--";
  els.qualityLabel.textContent = "--";
  els.languageCount.textContent = "--";
  els.repoSummary.textContent = "--";
  els.languageBars.innerHTML = "";
  els.reposList.innerHTML = "";
  els.insightsList.innerHTML = "<li>ستظهر الملاحظات بعد التحليل.</li>";
}

function setLoading(isLoading) {
  analyzeButton.disabled = isLoading;
  analyzeButton.textContent = isLoading ? "جار التحليل" : "تحليل";
}

function setStatus(message) {
  statusBox.textContent = message;
}

function sum(items, key) {
  return items.reduce((total, item) => total + Number(item[key] || 0), 0);
}

function daysSince(dateValue) {
  return (Date.now() - new Date(dateValue).getTime()) / 86400000;
}

function formatDate(dateValue) {
  return new Intl.DateTimeFormat("ar", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(dateValue));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function qualityLabel(score) {
  if (score >= 80) return "قوي";
  if (score >= 60) return "جيد";
  if (score >= 40) return "متوسط";
  return "يحتاج تحسين";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
