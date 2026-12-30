const diagnosisButton = document.getElementById("start-diagnosis");
const diagnosisPanel = document.getElementById("diagnosis-panel");
const diagnosisProfileKey = "kitakata-ramen-diagnosis-profile-v1";

let visitTiming = null;
let selectedTodayPeriod = null;
let selectedTomorrowDate = null;
let selectedTomorrowSlot = "";
let laterVisitDay = "";
let laterVisitSlot = "";
let diagnosisProfile = readDiagnosisProfile();
let profileDraft;
let profileReturn;
let profileSaveFailed = false;
let canReturnToProfile = false;
let diagnosisPurpose = null;
let diagnosisConditions = new Set();
const shownDiagnosisShops = new Set();
const korakuenShopIds = new Set([92, 93]);
let rouletteTimer = null;
let rouletteGeneration = 0;
let updateRouletteStatus = null;

function cancelRoulette() {
  rouletteGeneration++;
  if (rouletteTimer !== null) clearTimeout(rouletteTimer);
  rouletteTimer = null;
  rouletteButton.disabled = false;
}
const HOURS_NOTICE_TEXT = "営業時間・定休日は、Googleマップの記載や現地確認など、独自調査で得た情報をもとにしています。情報に誤りがある場合や、調査後に変更されている場合があります。また、臨時休業や材料切れによる早仕舞いなど、実際の営業状況とは異なることがあります。ご来店前に店舗の最新情報をご確認ください。";
function appendHoursNotice() {
  const notice = document.createElement("p");
  notice.className = "hours-disclaimer";
  notice.textContent = HOURS_NOTICE_TEXT;
  diagnosisPanel.append(notice);
}

function readDiagnosisProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(diagnosisProfileKey));
    if (profile && Object.keys(diagnosisProfileQuestions).every(key =>
      profile[key] === null || Object.hasOwn(diagnosisProfileQuestions[key].options, profile[key])
    )) return { visits: profile.visits, ramen: profile.ramen };
  } catch { /* 端末の保存が利用できない場合も診断を続ける */ }
  return null;
}

function saveDiagnosisProfile() {
  diagnosisProfile = { ...profileDraft };
  profileSaveFailed = false;
  try {
    localStorage.setItem(diagnosisProfileKey, JSON.stringify(diagnosisProfile));
  } catch {
    profileSaveFailed = true;
  }
}

function focusDiagnosisHeading() {
  const heading = diagnosisPanel.querySelector("h2");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}

function renderDiagnosisStep(html, isResult = false) {
  diagnosisResultUpdates = isResult ? [] : null;
  window.ramenDawnNote?.unmount();
  cancelRoulette();
  diagnosisPanel.hidden = false;
  diagnosisPanel.innerHTML = html;
  focusDiagnosisHeading();
}

function startDiagnosisProfile(returnToTiming) {
  if (returnToTiming) canReturnToProfile = false;
  profileDraft = {
    visits: diagnosisProfile?.visits ?? null,
    ramen: diagnosisProfile?.ramen ?? null,
  };
  profileReturn = returnToTiming;
  showDiagnosisProfileQuestion("visits");
}

function showDiagnosisProfileQuestion(key) {
  const question = diagnosisProfileQuestions[key];
  const first = key === "visits";
  const step = first ? 1 : 2;
  const back = first ? "cancel-profile" : "profile-visits";
  renderDiagnosisStep(
    '<h2>' + question.title + '</h2>' +
    (!profileReturn ? '<p class="diagnosis-note">あなたに合ったお店をご紹介するため、初回だけ2つの質問をします。</p>' : '') +
    '<div class="diagnosis-progress"><span>質問 ' + step + '/2</span>' +
    '<progress aria-label="初回質問の進み具合" value="' + step + '" max="2"></progress></div>' +
    '<div class="diagnosis-options">' +
    Object.entries(question.options).map(([value, label]) =>
      '<button type="button" data-diagnosis-action="' + key + '" data-diagnosis-value="' + value +
      '" aria-pressed="' + (profileDraft[key] === value) + '">' + label + '</button>'
    ).join("") + '</div>' +
    '<div class="diagnosis-actions">' +
    '<button type="button" data-diagnosis-action="' + key + '">この質問に答えずに進む</button>' +
    (first && !profileReturn ?
      '<button type="button" data-diagnosis-action="skip-profile">2つの質問を省略して診断へ進む</button>' : "") +
    (!first || profileReturn ?
      '<button type="button" data-diagnosis-action="' + back + '">一つ前に戻る</button>' : "") +
    '</div><p class="diagnosis-note">回答はこの端末に保存されます。あとから変更できます。</p>'
  );
}

function updateDiagnosisProfile(key, value) {
  profileDraft[key] = Object.hasOwn(diagnosisProfileQuestions[key].options, value) ? value : null;
  if (key === "visits") {
    showDiagnosisProfileQuestion("ramen");
    return;
  }
  saveDiagnosisProfile();
  canReturnToProfile = !profileReturn;
  showVisitTimingQuestion();
}

const todayVisitPeriods = {
  "today-lunch": { start: 12, end: 15 },
  "today-evening": { start: 17, end: 19 },
  "today-night": { start: 19, end: 20 },
};

function showVisitTimingQuestion() {
  selectedTodayPeriod = null;
  selectedTomorrowDate = null;
  const hour = japanScheduleClock(new Date()).getUTCHours();
  renderDiagnosisStep([
    '<h2>🍜 いつラーメンを食べに行きますか？</h2>',
    '<div class="diagnosis-options">',
    '<button type="button" data-visit-timing="now">今から食べに行く</button>',
    hour < todayVisitPeriods["today-lunch"].end ? '<button type="button" data-visit-timing="today-lunch">☀️ 今日の昼</button>' : '',
    hour < todayVisitPeriods["today-evening"].end ? '<button type="button" data-visit-timing="today-evening">🌆 今日の夕方</button>' : '',
    hour < todayVisitPeriods["today-night"].end ? '<button type="button" data-visit-timing="today-night">🌙 今日の夜</button>' : '',
    '<button type="button" data-visit-timing="tomorrow">明日</button>',
    '<span class="diagnosis-later-row"><button type="button" data-visit-timing="later">別の日</button>',
    '<span id="diagnosis-dawn-note" class="diagnosis-dawn-note" role="status" aria-live="polite" aria-atomic="true" hidden></span></span>',
    '</div>',
    '<div class="diagnosis-actions"><button type="button" data-diagnosis-action="profile">初回の回答を変更する</button>' +
    (canReturnToProfile ? '<button type="button" data-diagnosis-action="profile-ramen">一つ前に戻る</button>' : '') + '</div>',
    profileSaveFailed ? '<p class="diagnosis-note" role="status">端末に保存できなかったため、このページを開いている間だけ回答を使います。</p>' : '',
  ].join(""));
  window.ramenDawnNote?.mount(document.getElementById("diagnosis-dawn-note"));
}

function ensureVisitTimingAvailable() {
  const period = todayVisitPeriods[visitTiming];
  if (!period || (selectedTodayPeriod?.timing === visitTiming && new Date() < selectedTodayPeriod.end)) return true;
  visitTiming = null;
  showVisitTimingQuestion();
  appendDiagnosisText("選んだ時間帯が過ぎました。いつ食べに行くか、もう一度お選びください。", "status");
  return false;
}

const diagnosisVisitSlots = {
  morning: { hour: 7, label: "🌅 朝ラー（7時）" },
  lunch: { hour: 12, label: "☀️ 昼（12時）" },
  evening: { hour: 17, label: "🌆 夕方（17時）" },
  night: { hour: 19, label: "🌙 夜（19時）" },
};

function tomorrowDiagnosisDay(now = new Date()) {
  const day = japanScheduleClock(now);
  day.setUTCDate(day.getUTCDate() + 1);
  return dateKey(day, true);
}

function diagnosisVisitInstant(day, hour) {
  return new Date(day + "T" + String(hour).padStart(2, "0") + ":00:00+09:00");
}

function showTomorrowTimingQuestion() {
  renderDiagnosisStep(
    '<h2>🍜 明日はいつ食べに行きますか？</h2><div class="diagnosis-options">' +
    Object.entries(diagnosisVisitSlots).map(([key, slot]) =>
      '<button type="button" data-visit-timing="tomorrow-' + key + '" aria-pressed="' +
      (selectedTomorrowSlot === key) + '">' + slot.label + '</button>'
    ).join("") +
    '</div><div class="diagnosis-actions"><button type="button" data-diagnosis-action="timing">一つ前に戻る</button></div>'
  );
}

function showLaterTimingQuestion() {
  const min = tomorrowDiagnosisDay();
  if (laterVisitDay < min) laterVisitDay = "";
  renderDiagnosisStep(
    '<h2>別の日はいつ食べに行きますか？</h2>' +
    '<p class="diagnosis-note">翌日以降の来店希望日時をお選びください（日本時間）。</p>' +
    '<form id="diagnosis-later-form"><div class="diagnosis-calendar">' +
    '<label>来店希望日 <input type="date" name="day" min="' + min + '" value="' + laterVisitDay + '" required></label>' +
    '<label>来店希望時刻 <select name="slot" required><option value="">選んでください</option>' +
    Object.entries(diagnosisVisitSlots).map(([key, slot]) =>
      '<option value="' + key + '"' + (laterVisitSlot === key ? " selected" : "") + '>' + slot.label + '</option>'
    ).join("") + '</select></label></div>' +
    '<div class="diagnosis-options"><button type="submit">この日時で進む</button></div></form>' +
    '<div class="diagnosis-actions"><button type="button" data-visit-timing="undecided">まだ日時が決まっていない</button>' +
    '<button type="button" data-diagnosis-action="timing">一つ前に戻る</button></div>'
  );
}

function validLaterDiagnosisDay(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= tomorrowDiagnosisDay() &&
    dateKey(japanScheduleClock(diagnosisVisitInstant(day, 0)), true) === day;
}

diagnosisPanel.addEventListener("submit", event => {
  if (event.target.id !== "diagnosis-later-form") return;
  event.preventDefault();
  const { day, slot } = event.target.elements;
  if (!validLaterDiagnosisDay(day.value) || !Object.hasOwn(diagnosisVisitSlots, slot.value)) {
    appendDiagnosisText("翌日以降の日付と、来店希望時刻をお選びください。", "status");
    return;
  }
  laterVisitDay = day.value;
  laterVisitSlot = slot.value;
  visitTiming = "later-dated";
  showDiagnosisPurposeQuestion();
});

diagnosisPanel.addEventListener("change", event => {
  const field = event.target;
  if (field.form?.id !== "diagnosis-later-form") return;
  if (field.name === "day") laterVisitDay = validLaterDiagnosisDay(field.value) ? field.value : "";
  if (field.name === "slot") laterVisitSlot = Object.hasOwn(diagnosisVisitSlots, field.value) ? field.value : "";
});

// 犬連れの希望条件は、毎年冬の間（12〜2月、日本時間）は出さない。3月1日に自動で戻る。
function isDogConditionHidden(date = new Date()) {
  return ["12", "01", "02"].includes(closureDateKey(date).slice(5, 7));
}

function showDiagnosisPurposeQuestion() {
  const purpose = diagnosisPurpose === "bannai" ? "classic" : diagnosisPurpose;
  renderDiagnosisStep(
    '<h2>どんなお店をお探しですか？</h2>' +
    '<details class="diagnosis-conditions"' + (diagnosisConditions.size ? ' open' : '') +
    '><summary>お店選びの希望条件（任意）</summary><p class="diagnosis-note">当てはまるものをお選びください。複数選べます。</p>' +
    Object.entries(diagnosisConditionLabels).filter(([value]) =>
      value !== "dog" || !isDogConditionHidden()
    ).map(([value, label]) =>
      '<label><input type="checkbox" data-diagnosis-condition="' + value + '"' +
      (diagnosisConditions.has(value) ? " checked" : "") + '><span>' + label + '</span></label>'
    ).join("") +
    '<p>待ち時間や同伴の条件は、お店によってはわからないことがあります。</p></details>' +
    '<div class="diagnosis-options">' +
    Object.entries(diagnosisPurposes).map(([value, label]) =>
      '<button type="button" data-diagnosis-action="purpose" data-diagnosis-value="' + value +
      '" aria-pressed="' + (purpose === value) + '">' + label + '</button>'
    ).join("") + '</div>' +
    '<div class="diagnosis-actions"><button type="button" data-diagnosis-action="back-from-purpose">一つ前に戻る</button></div>'
  );
}

function showClassicShopQuestion() {
  renderDiagnosisStep([
    '<h2>行きたいお店は決まっていますか？</h2>',
    '<div class="diagnosis-options">',
    '<button type="button" data-diagnosis-action="classic-shop" data-diagnosis-value="bannai">坂内食堂に行きたい</button>',
    '<button type="button" data-diagnosis-action="classic-shop" data-diagnosis-value="classic">特に決まっていない・おまかせ</button>',
    '</div><div class="diagnosis-actions">',
    '<button type="button" data-diagnosis-action="back-from-classic">一つ前に戻る</button>',
    '</div>',
  ].join(""));
}

function confirmDiagnosisPurpose(purpose) {
  if (!ensureVisitTimingAvailable()) return;
  diagnosisPurpose = purpose;
  shownDiagnosisShops.clear();
  finishDiagnosis(pickDiagnosisResult());
}

diagnosisButton.addEventListener("click", () => {
  trackUsage("diagnosis_start");
  visitTiming = null;
  diagnosisPurpose = null;
  diagnosisConditions.clear();
  selectedTomorrowSlot = "";
  laterVisitDay = "";
  laterVisitSlot = "";
  shownDiagnosisShops.clear();
  canReturnToProfile = false;
  if (diagnosisProfile) showVisitTimingQuestion();
  else startDiagnosisProfile(false);
});

diagnosisPanel.addEventListener("click", event => {
  const button = event.target.closest("button[data-visit-timing]");
  if (!button) return;

  visitTiming = button.dataset.visitTiming;
  selectedTodayPeriod = null;
  selectedTomorrowDate = null;
  if (visitTiming.startsWith("tomorrow-")) {
    selectedTomorrowDate = tomorrowDiagnosisDay();
    selectedTomorrowSlot = visitTiming.slice(9);
  }
  const period = todayVisitPeriods[visitTiming];
  if (period) {
    const selectedAt = new Date();
    const targetDate = closureDateKey(selectedAt);
    const start = diagnosisVisitInstant(targetDate, period.start);
    const end = diagnosisVisitInstant(targetDate, period.end);
    selectedTodayPeriod = { timing: visitTiming, targetDate, start, end };
  }
  if (!ensureVisitTimingAvailable()) return;
  if (visitTiming === "tomorrow") showTomorrowTimingQuestion();
  else if (visitTiming === "later") showLaterTimingQuestion();
  else showDiagnosisPurposeQuestion();
});

diagnosisPanel.addEventListener("click", event => {
  const button = event.target.closest("button[data-diagnosis-action]");
  if (!button) return;
  const { diagnosisAction: action, diagnosisValue: value } = button.dataset;
  switch (action) {
    case "profile":
      startDiagnosisProfile(true);
      break;
    case "profile-ramen":
      showDiagnosisProfileQuestion("ramen");
      break;
    case "profile-visits":
      showDiagnosisProfileQuestion("visits");
      break;
    case "skip-profile":
      canReturnToProfile = false;
      profileDraft = { visits: null, ramen: null };
      saveDiagnosisProfile();
      showVisitTimingQuestion();
      break;
    case "visits":
    case "ramen":
      updateDiagnosisProfile(action, value);
      break;
    case "back-from-purpose":
      if (visitTiming?.startsWith("tomorrow-")) {
        visitTiming = "tomorrow";
        showTomorrowTimingQuestion();
        break;
      }
      if (visitTiming === "later-dated" || visitTiming === "undecided") {
        visitTiming = "later";
        showLaterTimingQuestion();
        break;
      }
      visitTiming = null;
      showVisitTimingQuestion();
      break;
    case "timing":
    case "cancel-profile":
      visitTiming = null;
      showVisitTimingQuestion();
      break;
    case "purpose":
      if (!Object.hasOwn(diagnosisPurposes, value)) return;
      if (value === "classic") {
        if (ensureVisitTimingAvailable()) showClassicShopQuestion();
      } else {
        confirmDiagnosisPurpose(value);
      }
      break;
    case "classic-shop":
      if (value === "classic" || value === "bannai") confirmDiagnosisPurpose(value);
      break;
    case "back-from-classic":
      if (ensureVisitTimingAvailable()) showDiagnosisPurposeQuestion();
      break;
  }
});

diagnosisPanel.addEventListener("change", event => {
  const condition = event.target.dataset?.diagnosisCondition;
  if (!Object.hasOwn(diagnosisConditionLabels, condition)) return;
  if (event.target.checked) diagnosisConditions.add(condition);
  else diagnosisConditions.delete(condition);
});

// 日時・季節・深夜の判定は本体と共通。診断は定休日未登録を要確認とする。
function diagnosisShopStatus(shop, date, checkTime = false, closureDate = date) {
  const info = shopHoursStatus(shop, date, checkTime, true, closureDate);
  if (visitTiming !== "now" || !checkTime || info.status !== "closed" || info.closure) return info;

  // 開店前の案内だけを追加し、営業中の候補には含めない。
  const clock = japanScheduleClock(date);
  const opening = info.specialOpening;
  if (!opening && !hasRegisteredClosedDays(shop)) return info;
  const minutes = clock.getUTCHours() * 60 + clock.getUTCMinutes();
  let starts;
  if (opening?.opensAt) {
    const [hour, minute] = opening.opensAt.split(":").map(Number);
    starts = [hour * 60 + minute];
  } else {
    const schedule = opening ?? scheduleForDate(shop, clock, true);
    starts = servicePeriods(schedule.hours).map(period => period.start);
  }
  const next = Math.min(...starts.filter(start => start > minutes));
  return next - minutes <= 30 ? { ...info, minutesToOpen: next - minutes } : info;
}

const diagnosisNearbyNames = ["食堂 松", "喜多方ラーメン専門店 喜鈴 喜多方店", "会津田舎家", "葵飯店", "喜多屋", "ラーメン酒場 ばってん", "麺や玄", "ラーメンSHOPくるくる軒"];
const diagnosisRelatedNames = ["ラーメンうめ八", "香福"];

const DIAGNOSIS_HOURS_NOTICE = "営業時間内でも、混雑状況によっては入店までお待ちいただく場合があります。待ち時間や空席状況はわかりません。臨時休業や売り切れにより、営業状況が異なる場合があります。";
const diagnosisOpeningMessages = {
  now: "現在、営業時間内です。",
  "today-lunch": "今日のお昼は営業予定です。",
  "today-evening": "今日の夕方は営業予定です。",
  "today-night": "今日の夜は営業予定です。",
};

function diagnosisOpeningMessage(info, date, timing = visitTiming) {
  if (info?.statusUnconfirmed || info?.closure?.startDate === null) return info.label;
  if (info?.closure) {
    const today = !date || Number.isNaN(date.getTime()) || closureDateKey(date) === closureDateKey(new Date());
    if (info.closure.type === "winter") {
      return today ? "現在、冬季休業中です。" : "ご希望の日は冬季休業の予定です。";
    }
    if (info.closure.type === "relocation") {
      return info.closure.label + "です。";
    }
    if (info.closure.type === "long-term") {
      return today ? "現在、長期休業中です。" : "ご希望の日は長期休業の予定です。";
    }
    if (["年末年始休業", "元日休業", "三が日休業"].includes(info.closure.label))
      return (today ? "本日は" : "ご希望の日は") + info.closure.label + "です。";
    return today ? "本日は臨時休業です。" : "ご希望の日は臨時休業の予定です。";
  }
  if (!date) return "来店日が決まったら、営業時間をご確認ください。";
  if (timing === "now" && info?.minutesToOpen) return `まもなく開店（あと${info.minutesToOpen}分）`;
  if (info?.specialOpening?.hoursUnconfirmed || info?.status === "last-order-ended" || info?.status === "last-entry-ended") return info.label;
  if (info?.specialOpening?.closeUnconfirmed && info.status === "unknown") return info.label;
  if (info?.specialOpening?.opensAt) {
    if (info.status === "unknown") return "閉店時刻が決まっていないため、ご希望の時刻の営業予定は確認できませんでした。";
    if (info.status === "possible") return "ご希望の日時は開店予定です。";
  }
  if (info?.status === "possible") {
    return diagnosisOpeningMessages[timing] ?? "ご希望の日時は営業予定です。";
  }
  if (info?.status === "closed") {
    return info.label === "定休日" ? "ご希望の日は定休日です。" : "ご希望の時間は営業時間外です。";
  }
  return "営業予定を確認できませんでした。";
}

function showDiagnosisAlternatives(kind) {
  window.ramenDawnNote?.unmount();
  cancelRoulette();
  diagnosisResultUpdates = [];
  diagnosisPanel.replaceChildren();
  const title = document.createElement("h2");
  title.textContent = kind === "nearby" ? "坂内食堂の近くにあるお店" : "坂内食堂ゆかりのお店";
  const results = document.createElement("div");
  diagnosisPanel.append(title, results);
  renderDiagnosisAlternatives(kind, results);
  diagnosisResultUpdates.push(() => renderDiagnosisAlternatives(kind, results));
  if (kind === "related") {
    appendDiagnosisText("会津若松市の「坂新」も坂内食堂ゆかりのお店です。足を延ばす場合は、営業時間をご確認ください。");
  }
  const back = document.createElement("button");
  back.type = "button";
  back.dataset.diagnosisBack = "1";
  back.textContent = "坂内食堂の案内に戻る";
  diagnosisPanel.append(back);
  appendDiagnosisText(DIAGNOSIS_HOURS_NOTICE).className = "diagnosis-note";
  focusDiagnosisHeading();
}

function renderDiagnosisAlternatives(kind, results) {
  const date = getVisitDate();
  const closureDate = getDiagnosisClosureDate();
  const names = kind === "nearby" ? diagnosisNearbyNames : diagnosisRelatedNames;
  const eligible = getDiagnosisCandidates(closureDate);
  const matches = names.map(name => eligible.find(shop => shop.name === name)).filter(Boolean);
  const checked = matches.map(shop => ({ shop, info: diagnosisShopStatus(shop, date, Boolean(date), closureDate) }));
  results.replaceChildren();
  if (!matches.length) {
    const message = document.createElement("p");
    message.setAttribute("role", "status");
    message.textContent = "ご案内できるお店が見つかりませんでした。条件を変えて探してみてください。";
    results.append(message);
  } else {
    const groups = [
      ["possible", "ご希望の時間に営業予定のお店"],
      ["soon", "まもなく開店するお店"],
      ["unknown", "営業予定がわからないお店"],
      ["last-entry-ended", "最終入店時刻を過ぎたお店"],
      ["last-order-ended", "ラストオーダーが終了したお店"],
      ["closed", "定休日・営業時間外のお店"],
    ];
    for (const [state, label] of groups) {
      const shops = checked.filter(({ info }) => (info.minutesToOpen ? "soon" : info.status) === state);
      if (!shops.length) continue;
      const groupTitle = document.createElement("h3");
      groupTitle.textContent = label;
      const list = document.createElement("ul");
      for (const { shop, info } of shops) {
        const item = document.createElement("li");
        item.textContent = shop.name + " — " + diagnosisOpeningMessage(info, date);
        list.append(item);
      }
      results.append(groupTitle, list);
    }
  }
}

const diagnosisComments = {
  bannai: "食べたいときに、食べたいお店で食べられる。それもまた、旅の幸運。",
  morning: "朝からラーメン？ 喜多方では珍しくありません。",
  classic: "喜多方ラーメンに王道はあれど、正解は一つにあらず。",
  quick: "ラーメンは逃げません。売り切れることはありますが。",
  queue: "行列を避けて入ってみたお店が、実は自分の好みに合っていた……なんてこともあります。",
};

function canShowDiagnosisComment(shop, date) {
  if (!shop || shop.diagnosisClosed || shop.diagnosisUnknown || !date || Number.isNaN(date.getTime())) {
    return false;
  }
  return diagnosisShopStatus(shop, date, true, getDiagnosisClosureDate()).status === "possible";
}

function chooseDiagnosisComment(shop) {
  const date = getVisitDate();
  if (!canShowDiagnosisComment(shop, date)) return null;

  const candidates = [];
  if (diagnosisConditions.has("queue")) candidates.push(diagnosisComments.queue);
  if (diagnosisPurpose === "bannai" && shop.id === 14) candidates.push(diagnosisComments.bannai);
  if (diagnosisPurpose === "classic") candidates.push(diagnosisComments.classic);
  if (diagnosisPurpose === "quick") candidates.push(diagnosisComments.quick);

  const hour = japanScheduleClock(date).getUTCHours();
  if (!candidates.length && hour >= 4 && hour < 10) candidates.push(diagnosisComments.morning);
  if (!candidates.length || Math.random() >= 0.3) return null;
  if (candidates.length === 1) return candidates[0];
  return candidates[Math.floor(Math.random() * candidates.length)];
}

let lastDiagnosisShop = null;
let lastDiagnosisComment = null;
// null は質問中・ルーレット・非表示。結果画面では、表示中の営業情報だけを更新する。
let diagnosisResultUpdates = null;
window.addEventListener("kitakata:hours-updated", () => {
  updateRouletteStatus?.();
  if (visitTiming === "now") diagnosisResultUpdates?.forEach(update => update());
});
window.addEventListener("kitakata:shop-search", () => {
  if (!diagnosisResultUpdates) return;
  diagnosisResultUpdates = null;
  lastDiagnosisShop = null;
  lastDiagnosisComment = null;
  shownDiagnosisShops.clear();
  diagnosisPanel.hidden = true;
  diagnosisPanel.replaceChildren();
});

function appendDiagnosisText(text, role) {
  const paragraph = document.createElement("p");
  if (role) paragraph.setAttribute("role", role);
  paragraph.textContent = text;
  diagnosisPanel.append(paragraph);
  return paragraph;
}

function finishDiagnosis(shop) {
  if (shop) {
    shownDiagnosisShops.add(shop.id);
    if (shop.diagnosisCompanion) shownDiagnosisShops.add(shop.diagnosisCompanion.id);
  }
  showDiagnosisResult(shop, { comment: chooseDiagnosisComment(shop) });
  trackUsage("diagnosis_result");
}

function restartDiagnosisConditions() {
  canReturnToProfile = false;
  trackUsage("diagnosis_start");
  visitTiming = null;
  shownDiagnosisShops.clear();
  showVisitTimingQuestion();
}

function showAnotherDiagnosisShop() {
  if (!ensureVisitTimingAvailable()) return;
  const shop = pickDiagnosisResult({ another: true });
  if (shop) finishDiagnosis(shop);
  else showDiagnosisResult(null, { exhausted: true });
}

function diagnosisResultButton(label, onClick, extraClass = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = ["diagnosis-result-action", extraClass].filter(Boolean).join(" ");
  button.textContent = label;
  button.addEventListener("click", onClick);
  diagnosisPanel.append(button);
}

function appendDiagnosisConditionNotices() {
  if (diagnosisPurpose === "quick" && !getVisitDate()) {
    appendDiagnosisText("今から向かうなら、日時を「今から食べに行く」に変えてみてください。");
  }
  if (diagnosisConditions.has("children")) {
    appendDiagnosisText("お子さま連れで利用できるかはわかりません。お出かけ前にお店へお尋ねください。");
  }
  if (diagnosisConditions.has("dog") && !isDogConditionHidden()) {
    appendDiagnosisText("犬と一緒に入れるかはわかりません。お出かけ前にお店へお尋ねください。");
  }
}

function formatDiagnosisHours(hours, note) {
  return hours ? withHoursNote(formatServiceHours(hours), note) : "わかりません";
}

function usualDiagnosisHours(shop, date = new Date()) {
  shop = regularSchedule(shop, closureDateKey(date));
  const lines = [];
  const add = (label, hours) => {
    if (hours) lines.push((label ? label + " " : "") + formatDiagnosisHours(hours, shop.hoursNote));
  };
  if (shop.hoursByDay) {
    for (const day of [1, 2, 3, 4, 5, 6, 0]) add(weekdayLabels[day] + "曜", shop.hoursByDay[day]);
  } else if (shop.hoursWeekday || shop.hoursWeekend) {
    add("平日", shop.hoursWeekday || shop.hours);
    add("土日祝", shop.hoursWeekend || shop.hours);
  } else {
    add("", shop.hours);
  }
  if (!lines.length) lines.push("通常の営業時間を確認できませんでした。");
  add("冬季（12〜2月）", shop.winterHours);
  add("冬季の平日（12〜2月）", shop.winterHoursWeekday);
  add("冬季の土日祝（12〜2月）", shop.winterHoursWeekend);
  add("4〜11月の土日祝", shop.springToAutumnWeekendHours);
  const today = closureDateKey(new Date());
  for (const { startDate, endDate, hours } of shop.hoursPeriods ?? []) {
    if (endDate >= today) add(startDate + "〜" + endDate, hours);
  }
  return lines.join("\n");
}

function diagnosisHoursDetails(shop, date, info) {
  if (!date || info.closure) return ["通常の営業時間", usualDiagnosisHours(shop, date ?? new Date())];
  if (info.specialOpening) return ["特別営業時間", formatSpecialOpeningHours(info.specialOpening)];
  const localDate = japanScheduleClock(date);
  const displayDate = info.previousDay ? previousScheduleDate(localDate, true) : localDate;
  const label = displayDate === localDate ? "営業時間" : "営業時間（前日から続く営業）";
  const specialOpening = getShopSpecialOpening(shop.id, dateKey(displayDate, true));
  return [label, specialOpening ? formatSpecialOpeningHours(specialOpening) :
    formatDiagnosisHours(registeredHoursForDate(shop, displayDate, true), regularSchedule(shop, dateKey(displayDate, true)).hoursNote)];
}

function diagnosisVisitLabel(date) {
  if (!date) return "別の日（日時未定）";
  if (Number.isNaN(date.getTime())) return "日時を選び直してください";
  if (visitTiming === "now") return "今から";
  const localDate = japanScheduleClock(date);
  const day = (localDate.getUTCMonth() + 1) + "月" + localDate.getUTCDate() + "日";
  const period = { "today-lunch": "昼", "today-evening": "夕方", "today-night": "夜" }[visitTiming];
  return day + " " + (period ?? localDate.getUTCHours() + ":00");
}

function appendDiagnosisShopDetails(shop, date, closureDate) {
  const name = document.createElement("h3");
  name.className = "diagnosis-shop-name";
  name.textContent = shop.name;
  const details = document.createElement("dl");
  details.className = "diagnosis-shop-details";

  function renderDetails(visit, day) {
    const info = diagnosisShopStatus(shop, visit, Boolean(visit), day);
    details.replaceChildren();
    appendShopDetail(details, "希望日時", diagnosisVisitLabel(visit));
    appendShopDetail(details, "営業予定", diagnosisOpeningMessage(info, visit));
    appendShopDetail(details, ...diagnosisHoursDetails(shop, visit, info));
    const regularClosure = regularClosureText(regularSchedule(shop, closureDateKey(visit ?? new Date())));
    appendShopDetail(details, "定休日", regularClosure === "登録なし" ? "わかりません" : regularClosure);
  }
  renderDetails(date, closureDate);
  diagnosisResultUpdates.push(() => {
    const now = new Date();
    renderDetails(now, now);
  });
  diagnosisPanel.append(name, details);
  appendDiagnosisMapLink(shop);
}

function appendDiagnosisMapLink(shop) {
  const map = document.createElement("a");
  map.className = "diagnosis-result-action diagnosis-map-action";
  map.href = getShopMapUrl(shop);
  map.target = "_blank";
  map.rel = "noopener noreferrer";
  map.textContent = "Googleマップで見る";
  map.setAttribute("aria-label", shop.name + "をGoogleマップで見る");
  map.addEventListener("click", () => trackUsage("map_click"));
  diagnosisPanel.append(map);
}

// 当選した店の今の営業状況と地図を添える。抽選の候補と確率は変えない。
function appendRouletteShopInfo(shop, onlyOpen) {
  const status = document.createElement("p");
  status.className = "roulette-status";
  updateRouletteStatus = () => {
    const { label } = shopHoursStatus(shop, new Date());
    status.textContent = "今の営業状況：" + (label === "営業時間不明" ? "営業情報確認中" : label);
  };
  updateRouletteStatus();
  diagnosisPanel.append(status);
  appendDiagnosisMapLink(shop);
  if (!onlyOpen) {
    appendDiagnosisText("今は営業していないお店も出ます。占いのような遊び心なので、その辺りはお察しください（笑）").className = "diagnosis-note";
  }
}

function showDiagnosisResult(shop, { exhausted = false, comment = shop === lastDiagnosisShop ? lastDiagnosisComment : null } = {}) {
  window.ramenDawnNote?.unmount();
  cancelRoulette();
  const closureDate = getDiagnosisClosureDate();
  if (shop && !shop.diagnosisClosure && !canSuggestShop(shop, closureDate)) shop = null;
  lastDiagnosisShop = shop;
  diagnosisResultUpdates = [];
  lastDiagnosisComment = comment && canShowDiagnosisComment(shop, getVisitDate()) ? comment : null;
  diagnosisPanel.hidden = false;
  diagnosisPanel.replaceChildren();
  const heading = document.createElement("h2");
  const needsGuidance = shop?.diagnosisUnknown || shop?.diagnosisClosed || shop?.diagnosisOpeningSoon;
  heading.textContent = needsGuidance ? shop.name + "の営業案内" :
    shop ? "あなたにおすすめのお店" : "お店が見つかりませんでした";
  diagnosisPanel.append(heading);

  if (!shop) {
    if (diagnosisPurpose === "quick" && !getVisitDate()) {
      appendDiagnosisText("来店日時が決まっていないため、営業時間内のお店をご案内できません。", "status");
    } else if (exhausted) {
      appendDiagnosisText("同じ条件でご案内できるお店は、すべてご紹介しました。条件を変えて探してみてください。", "status");
    } else if (diagnosisPurpose === "classic" || diagnosisPurpose === "local") {
      appendDiagnosisText("ご希望に合うお店をご案内できませんでした。時間帯やお店選びの希望を変えてみてください。", "status");
    } else {
      appendDiagnosisText("ご希望に合うお店をご案内できませんでした。日時を変えるか、気になるお店に営業時間をお尋ねください。", "status");
    }
  } else {
    const date = getVisitDate();
    appendDiagnosisShopDetails(shop, date, closureDate);
    if (shop.diagnosisCompanion && canSuggestShop(shop.diagnosisCompanion, closureDate)) {
      appendDiagnosisShopDetails(shop.diagnosisCompanion, date, closureDate);
    }
    if (!needsGuidance && shop.diagnosisReason) {
      const reason = document.createElement("h3");
      reason.className = "diagnosis-reason-heading";
      reason.textContent = "このお店をおすすめした理由";
      diagnosisPanel.append(reason);
      appendDiagnosisText(shop.diagnosisReason);
    }
    if (shop.diagnosisClosed) {
      appendDiagnosisText("近くのお店や、坂内食堂ゆかりのお店も探せます。");
      const alternatives = [
        ["nearby", "近くのお店を探す"],
        ["related", "ゆかりのお店を探す"],
        ["later", "別の日の営業時間を調べる"],
      ];
      for (const [value, label] of alternatives) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.diagnosisAlternative = value;
        button.textContent = label;
        diagnosisPanel.append(button);
      }
    } else if (shop.diagnosisUnknown) {
      appendDiagnosisText("お出かけ前に営業時間をお店へお尋ねいただくか、別のお店を探してみてください。");
    }
  }

  appendDiagnosisConditionNotices();
  if (lastDiagnosisComment) {
    appendDiagnosisText("🌶️ ピリ辛コメント：" + lastDiagnosisComment).className = "diagnosis-comment";
  }
  if (shop) diagnosisResultButton("同じ条件で別のお店を探す", showAnotherDiagnosisShop);
  diagnosisResultButton("条件を変更する", restartDiagnosisConditions, "diagnosis-secondary-action");
  appendDiagnosisText(DIAGNOSIS_HOURS_NOTICE).className = "diagnosis-note";
  focusDiagnosisHeading();
}

diagnosisPanel.addEventListener("click", event => {
  const alternative = event.target.closest("button[data-diagnosis-alternative]");
  if (!alternative) {
    if (event.target.closest("button[data-diagnosis-back]")) showDiagnosisResult(lastDiagnosisShop);
    return;
  }
  const kind = alternative.dataset.diagnosisAlternative;
  if (kind !== "later") {
    showDiagnosisAlternatives(kind);
    return;
  }
  renderDiagnosisStep([
    '<h2>坂内食堂の営業時間を調べる</h2>',
    '<div class="diagnosis-calendar">',
    '<label>来店予定日 <input type="date" id="bannai-visit-date"></label>',
    '<label>来店予定時刻（任意） <input type="time" id="bannai-visit-time"></label>',
    '</div><p id="bannai-date-result" role="status" hidden></p>',
    '<button type="button" data-diagnosis-back>坂内食堂の案内に戻る</button>',
    '<p class="diagnosis-note">' + DIAGNOSIS_HOURS_NOTICE + '</p>',
  ].join(""), true);
});

diagnosisPanel.addEventListener("change", event => {
  if (!["bannai-visit-date", "bannai-visit-time"].includes(event.target.id)) return;
  const dateValue = diagnosisPanel.querySelector("#bannai-visit-date").value;
  const timeValue = diagnosisPanel.querySelector("#bannai-visit-time").value;
  const result = diagnosisPanel.querySelector("#bannai-date-result");
  result.hidden = !dateValue;
  if (!dateValue) return;

  const visitDate = new Date(dateValue + "T" + (timeValue || "00:00") + ":00+09:00");
  const shop = shopData.find(shop => shop.id === 14);
  const closureDate = new Date(dateValue + "T00:00:00+09:00");
  const info = shop ? diagnosisShopStatus(shop, visitDate, Boolean(timeValue), closureDate) : null;
  result.textContent = info?.status === "possible" && !timeValue
    ? "ご希望の日は営業予定です。営業時間は" + diagnosisHoursDetails(shop, visitDate, info)[1] + "です。"
    : diagnosisOpeningMessage(info, closureDate, "later");
});

function canSuggestShop(shop, date) {
  if (unconfirmedShopIds.has(shop.id) || getShopClosure(shop.id, date)) return false;
  if (!date || Number.isNaN(date.getTime())) return true;
  const day = closureDateKey(date);
  const opening = getShopSpecialOpening(shop.id, day);
  if (opening?.scheduleUnconfirmed || opening?.reservationRequired) return false;
  // 協会表と既存の定休日が一致する日も、期間中は候補に出さない。
  if (!opening && ((day >= "2026-12-26" && day <= "2027-01-11" && newYearDatedShops.has(shop.id)) ||
      regularSchedule(shop, day) !== shop)) {
    return scheduleForDate(shop, japanScheduleClock(date), true).status !== "closed";
  }
  return true;
}

function getRouletteCandidates(date = new Date(), onlyOpen = openFilter) {
  return shopData.filter(shop => shop?.name && (onlyOpen ? isOpenNow(shop, date) : canSuggestShop(shop, date)));
}

function getDiagnosisCandidates(date = getDiagnosisClosureDate()) {
  return getRouletteCandidates(date, false).filter(shop => !korakuenShopIds.has(shop.id));
}

function pickRandomRamenShop(candidates = getRouletteCandidates()) {
  if (candidates.length === 0) {
    return null;
  }

  const randomIndex = Math.floor(Math.random() * candidates.length);
  return candidates[randomIndex];
}


function getVisitDate(now = new Date()) {
  const period = todayVisitPeriods[visitTiming];
  if (period) {
    if (selectedTodayPeriod?.timing !== visitTiming || now >= selectedTodayPeriod.end) return new Date(NaN);
    return selectedTodayPeriod.start > now ? new Date(selectedTodayPeriod.start) : now;
  }

  const key = visitTiming?.startsWith("tomorrow-") ? visitTiming.slice(9) : null;
  if (key && Object.hasOwn(diagnosisVisitSlots, key)) {
    return diagnosisVisitInstant(selectedTomorrowDate ?? tomorrowDiagnosisDay(now), diagnosisVisitSlots[key].hour);
  }
  if (visitTiming === "later-dated") return diagnosisVisitInstant(laterVisitDay, diagnosisVisitSlots[laterVisitSlot].hour);
  if (visitTiming === "later" || visitTiming === "undecided") return null;
  return now;
}

function getDiagnosisClosureDate(now = new Date()) {
  const date = getVisitDate(now);
  return date && !Number.isNaN(date.getTime()) ? date : now;
}

const classicDiagnosisEvidence = {
  2: { reason: "王道の一軒をお探しなら、定番の喜多方ラーメンを出すこちらのお店はいかがですか。", url: "https://ippei-kitakata.com/" },
  14: { reason: "喜多方ラーメンの歴史を伝える代表的な老舗です。王道の一軒をお探しの方におすすめします。", url: "https://www.ramenkai.com/about/reading.php" },
  26: { reason: "喜多方ラーメンの老舗です。昔から続くお店で食べてみたい方におすすめします。", url: "https://www.ramenkai.com/list/detail.php?i=43" },
};

const localDiagnosisEvidence = {
  2: { reason: "朝から常連さんが訪れる、喜多方の朝ラー文化に触れられるお店です。", url: "https://ippei-kitakata.com/" },
  3: { reason: "地元でも評判のお店です。喜多方で親しまれている一軒をお探しなら、いかがですか。", url: "https://www.ramenkai.com/list/detail.php?i=5" },
  6: { reason: "喜多方産の小麦を使うお店です。土地ならではの食材に触れたい方におすすめします。", url: "https://www.ramenkai.com/list/detail.php?i=11" },
  20: { reason: "喜多方の醤油を使うお店です。地元ならではの味を楽しみたい方におすすめします。", url: "https://www.ramenkai.com/list/detail.php?i=34" },
};

function profileDiagnosisPreference() {
  if (!diagnosisProfile) return null;
  const { visits, ramen } = diagnosisProfile;
  if (ramen === "many") return "new";
  if (ramen === "none" || ramen === "outside" || visits === "first") return "classic";
  if (visits === "local" || visits === "frequent") return "local";
  return null;
}

function diagnosisShopDistance(shop, other) {
  const start = window.shopLocations?.[shop.id];
  const end = window.shopLocations?.[other.id];
  if (!start || !end) return Infinity;
  const latitude = (start.lat + end.lat) * Math.PI / 360;
  return 111195 * Math.hypot(start.lat - end.lat, (start.lng - end.lng) * Math.cos(latitude));
}

function pickDiagnosisCrawlPair(candidates) {
  const pairs = [];
  candidates.forEach((shop, index) => {
    for (const other of candidates.slice(index + 1)) {
      const distance = diagnosisShopDistance(shop, other);
      if (distance <= 800) pairs.push({ shop, other, distance });
    }
  });
  return pairs[Math.floor(Math.random() * pairs.length)];
}

// 営業時間内の候補がなければ、希望に合う中で次に開店する店の営業案内を出す。
function pickDiagnosisResult(options) {
  const recommended = pickRecommendedRamenShop(options);
  if (recommended || visitTiming !== "now") return recommended;
  const now = new Date();
  let next = null;
  let shortest = Infinity;
  for (const shop of getDiagnosisCandidates(now)) {
    if (shownDiagnosisShops.has(shop.id)) continue;
    if (diagnosisPurpose === "classic" && !Object.hasOwn(classicDiagnosisEvidence, shop.id)) continue;
    if (diagnosisPurpose === "local" && !Object.hasOwn(localDiagnosisEvidence, shop.id)) continue;
    if (diagnosisPurpose === "new" && visited.includes(shop.id)) continue;
    const { minutesToOpen } = diagnosisShopStatus(shop, now, true);
    if (minutesToOpen && minutesToOpen < shortest) {
      shortest = minutesToOpen;
      next = shop;
    }
  }
  return next && { ...next, diagnosisOpeningSoon: true };
}

function pickRecommendedRamenShop({ another = false } = {}) {
  const date = getVisitDate();
  if (diagnosisPurpose === "quick" && !date) return null;
  const closureDate = getDiagnosisClosureDate();
  const eligible = getDiagnosisCandidates(closureDate);

  if (diagnosisPurpose === "bannai" && !another) {
    const shop = shopData.find(shop => shop.id === 14);
    if (!shop) return null;
    const info = diagnosisShopStatus(shop, date, true, closureDate);
    return {
      ...shop,
      diagnosisReason: "ご希望の坂内食堂です。喜多方ラーメンの歴史を伝える老舗の一軒です。",
      diagnosisUnknown: Boolean(date) && info.status === "unknown",
      diagnosisClosed: ["closed", "last-order-ended", "last-entry-ended"].includes(info.status),
      diagnosisClosure: info.closure,
    };
  }

  let candidates = eligible.filter(shop =>
    !shownDiagnosisShops.has(shop.id) &&
    (diagnosisPurpose !== "bannai" || shop.id !== 14) &&
    (!date || diagnosisShopStatus(shop, date, true, closureDate).status === "possible")
  );
  const preference = diagnosisPurpose === "auto" ? profileDiagnosisPreference() : diagnosisPurpose;
  const evidence = preference === "classic" ? classicDiagnosisEvidence :
    preference === "local" ? localDiagnosisEvidence : null;
  if (evidence) {
    const supported = candidates.filter(shop => Object.hasOwn(evidence, shop.id));
    if (diagnosisPurpose !== "auto" || supported.length) candidates = supported;
  }

  let reason = "おまかせのご希望に合わせて、喜多方のお店から一軒選びました。";
  if (diagnosisPurpose === "bannai") {
    reason = "坂内食堂のほかにも探したい方に、もう一軒ご案内します。";
  }
  if (preference === "new" && candidates.length) {
    const unvisited = candidates.filter(shop => !visited.includes(shop.id));
    if (unvisited.length) {
      candidates = unvisited;
      reason = "訪問記録にまだないお店です。次の一軒にいかがですか。";
    } else {
      reason = "まだ行っていないお店をご案内できなかったため、訪問記録にあるお店をご紹介します。";
    }
  }
  if (diagnosisPurpose === "quick") {
    reason = "早めに向かいたいというご希望に合わせて、来店希望時刻に営業予定のお店を探しました。";
  }
  if (diagnosisPurpose === "quick" && visitTiming?.startsWith("today-")) {
    const now = new Date();
    const openNow = candidates.filter(shop => diagnosisShopStatus(shop, now, true).status === "possible");
    if (openNow.length) {
      candidates = openNow;
      reason = "来店希望時刻に加えて、今の時刻も営業時間に含まれるお店から選びました。";
    }
  }
  if (diagnosisPurpose === "crawl") {
    const pair = pickDiagnosisCrawlPair(candidates);
    if (pair) return {
      ...pair.shop,
      diagnosisReason: "お店同士が近いので、食べ歩きの候補にいかがですか。直線距離は約" + Math.max(10, Math.round(pair.distance / 10) * 10) +
        "mです。移動経路と2店目の営業時間は、お出かけ前にご確認ください。",
      diagnosisCompanion: pair.other,
    };
    reason = "近くで立ち寄れそうな2店が見つからなかったため、まず一軒ご案内します。";
  }
  const shop = pickRandomRamenShop(candidates);
  if (!shop) return null;
  const source = evidence?.[shop.id];
  return {
    ...shop,
    diagnosisReason: source?.reason ?? reason,
    diagnosisSource: source?.url,
  };
}

function showRandomRamenResult() {
  diagnosisResultUpdates = null;
  updateRouletteStatus = null;
  window.ramenDawnNote?.unmount();
  cancelRoulette();
  trackUsage('roulette_start');
  const generation = rouletteGeneration;
  rouletteButton.disabled = true;

  const now = new Date();
  let candidateDay = closureDateKey(now);
  const onlyOpen = openFilter;
  let candidates = getRouletteCandidates(now, onlyOpen);
  let shop = pickRandomRamenShop(candidates);

  if (!shop) {
    rouletteButton.disabled = false;
    diagnosisPanel.hidden = false;
    diagnosisPanel.textContent = "紹介できる店舗がありません。";
    return;
  }

  diagnosisPanel.hidden = false;
  diagnosisPanel.replaceChildren();
  appendHoursNotice();

  const title = document.createElement("h2");
  title.textContent = "🎯 今日のラーメン運試し！";

  const result = document.createElement("p");
  result.textContent = `あなたに選ばれたお店は「${shop.name}」です！`;
  
  let spinCount = 0;

  rouletteTimer = setTimeout(function spin() {
    if (generation !== rouletteGeneration) return;
    rouletteTimer = null;
    const current = new Date();
    const day = closureDateKey(current);
    // 回転中に L.O. や閉店を迎えた店は、演出と当選の両方から外す。
    if (onlyOpen || day !== candidateDay) {
      candidateDay = day;
      candidates = getRouletteCandidates(current, onlyOpen);
      if (!candidates.includes(shop)) shop = pickRandomRamenShop(candidates);
      if (!shop) {
        result.textContent = "紹介できる店舗がありません。";
        rouletteButton.disabled = false;
        return;
      }
    }
    const randomIndex = Math.floor(Math.random() * candidates.length);
    result.textContent = `🍜 ${candidates[randomIndex].name}`;
    spinCount++;
    
    if (spinCount < 15) {
      const nextDelay = 100 + spinCount * 25;
      rouletteTimer = setTimeout(spin, nextDelay);
    }


    if (spinCount >= 15) {
  
      
      result.textContent = `🎉 本日の運命のお店は… ${shop.name}！`;
      trackUsage('roulette_result');
      if (korakuenShopIds.has(shop.id)) {
        const note = document.createElement("p");
        note.textContent = "喜多方で、あえての幸楽苑！いつもの味を楽しむのも、今日の運しだい。";
        diagnosisPanel.append(note);
      }
      appendRouletteShopInfo(shop, onlyOpen);
      result.style.fontSize = "1.6rem";
      result.style.fontWeight = "bold";
      result.style.textAlign = "center";
      
      result.animate(
        [
          { transform: "scale(0.5)", opacity: 0 },
          { transform: "scale(1.2)", opacity: 1 },
          { transform: "scale(1)", opacity: 1 }
        ],
        { duration: 650, easing: "ease-out" }
      );


      playPokoSound();
      rouletteButton.disabled = false;
    }
  }, 100);


  diagnosisPanel.append(title, result);

}

const rouletteButton = document.getElementById("start-roulette");

rouletteButton.addEventListener("click", () => {
  showRandomRamenResult();
});

function playPokoSound() {
  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) return;

  const audioContext = new AudioContextClass();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(620, audioContext.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(
    310,
    audioContext.currentTime + 0.16
  );

  gain.gain.setValueAtTime(0.12, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    audioContext.currentTime + 0.18
  );

  oscillator.connect(gain);
  gain.connect(audioContext.destination);

  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.18);
  oscillator.onended = () => audioContext.close();
}
