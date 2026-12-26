function trackUsage(name) {
  try { window.ramenAnalytics?.track(name); } catch (_) { /* 計測は既存機能から独立 */ }
}
const storageNotice = document.createElement("p");
storageNotice.setAttribute("role", "status");
document.querySelector(".summary").after(storageNotice);
function readStoredArray(key) {
  try {
    const raw = localStorage.getItem(key);
    const value = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(value)) throw new Error("Invalid storage");
    return value;
  } catch (error) {
    storageNotice.textContent = "保存データを読み込めませんでした。元の保存内容は変更せず、今回は空の記録で表示します。チェック操作後は新しい記録を保存します。";
    return [];
  }
}
function writeStoredArray(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { storageNotice.textContent = "記録を保存できません。この画面での変更は再読み込みすると失われる場合があります。"; }
}
    const STORAGE_KEY = "kitakata-ramen-visited-v1";
    let visited = readStoredArray(STORAGE_KEY);

    if (!Array.isArray(visited)) {
      visited = [];
    }

    const shopsElement = document.getElementById("shops");
    const countElement = document.getElementById("count");
    const percentElement = document.getElementById("percent");
    const resetButton = document.getElementById("reset");
const filterAllButton = document.getElementById("filter-all");
const filterVisitedButton = document.getElementById("filter-visited");
const filterUnvisitedButton = document.getElementById("filter-unvisited");
const filterOpenButton = document.getElementById("filter-open");
    function saveVisited() {
      writeStoredArray(STORAGE_KEY, visited);
    }

    function updateCount() {
      const total = shopData.length;
      const done = visited.length;
      const percent = Math.round((done / total) * 100);

      countElement.textContent = `訪問済み ${done} / ${total} 店`;
      percentElement.textContent = `制覇率 ${percent}%`;
    }

    function toggleVisited(shopCard) {
      const id = shopCard.shop.id;
      const nextVisited = !visited.includes(id);
      if (!nextVisited) {
        visited = visited.filter((visitedId) => visitedId !== id);
        trackUsage('visit_remove');
      } else {
        visited.push(id);
        visited.sort((a, b) => a - b);
        trackUsage('visit_add');
      }

      renderVisitState(shopCard, nextVisited);
      saveVisited();
      updateCount();
      applyFilters();
    }
let holidayDates = [];
let holidayState = "loading";
const holidayNotice = document.createElement("p");
holidayNotice.id = "holiday-status";
holidayNotice.setAttribute("role", "status");
const hoursNotice = document.querySelector(".hours-notice");
hoursNotice.append(holidayNotice);
// 初期表示のみ訪問記録を参照し、以後は利用者の開閉操作を優先する。
hoursNotice.open = !shopData.some(shop => visited.includes(shop.id));
function japanScheduleClock(date) {
  // 実時刻は変えず、営業時間の比較用に日本時間を UTC の年月日・時刻へ写す。
  return new Date(date.getTime() + 9 * 60 * 60 * 1000);
}
function scheduleDateParts(date, utc = false) {
  return utc
    ? { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), weekday: date.getUTCDay() }
    : { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), weekday: date.getDay() };
}
function dateKey(date, utc = false) {
  const { year, month, day } = scheduleDateParts(date, utc);
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}
function holidaysKnownFor(date, utc = false) {
  return holidayDates.some(key => key.startsWith(scheduleDateParts(date, utc).year + "-"));
}
function previousScheduleDate(date, utc = false) {
  const previous = new Date(date);
  if (utc) previous.setUTCDate(date.getUTCDate() - 1);
  else previous.setDate(date.getDate() - 1);
  return previous;
}
function registeredHoursForDate(shop, date, utc = false) {
  const { weekday } = scheduleDateParts(date, utc);
  return hoursForDate(shop, date, weekday === 0 || weekday === 6 || holidayDates.includes(dateKey(date, utc)), utc);
}
function regularSchedule(shop, day) {
  return shop.revisedSchedule && shop.revisedSchedule.startDate <= day ? shop.revisedSchedule : shop;
}

function hoursForDate(shop, date, weekend, utc = false) {
  shop = regularSchedule(shop, dateKey(date, utc));
  if (shop.hoursPeriods) {
    const day = dateKey(date, utc);
    const period = shop.hoursPeriods.find(({ startDate, endDate }) => startDate <= day && day <= endDate);
    if (period) return period.hours;
  }
  const { month, weekday } = scheduleDateParts(date, utc);
  return ([12,1,2].includes(month) && (weekend ? shop.winterHoursWeekend : shop.winterHoursWeekday)) ||
    ([12,1,2].includes(month) && shop.winterHours) ||
    ([4,5,6,7,8,9,10,11].includes(month) && weekend && shop.springToAutumnWeekendHours) ||
    shop.hoursByDay?.[weekday] || (weekend ? shop.hoursWeekend || shop.hours : shop.hoursWeekday || shop.hours);
}

// 営業が明示され時刻変更のない日だけ通常枠を使う。通常定休で曜日別の枠がなければ時刻を補わない。
// この期間の祝日は元日と成人の日。日別の確定予定は祝日APIの取得前にも同じ判定にする。
for (const shop of shopData) {
  const entries = shopSpecialOpenings[shop.id] ?? {};
  for (const [day, entry] of Object.entries(entries)) {
    if (!entry.useRegularHours) continue;
    const date = new Date(day + "T00:00:00Z");
    const weekend = [0, 6].includes(date.getUTCDay()) || day === "2027-01-01" || day === "2027-01-11";
    const hours = hoursForDate(shop, date, weekend, true);
    const { useRegularHours, ...source } = entry;
    entries[day] = hours ? { ...source, hours, label: entry.label || "営業予定" } :
      { ...source, hoursUnconfirmed: true };
  }
}

const unconfirmedShopStatus = { status: "unknown", label: "営業状況未確認", statusUnconfirmed: true };

function scheduleForDate(shop, date, utc = false) {
  if (unconfirmedShopIds.has(shop.id)) return unconfirmedShopStatus;
  const key = dateKey(date, utc);
  const closure = shopClosureOn(shop.id, key);
  if (closure) return { status: "closed", label: closure.label };
  const opening = getShopSpecialOpening(shop.id, key);
  if (opening?.scheduleUnconfirmed) return specialOpeningStatus(opening, date, false);
  if (opening) return { status: "possible", hours: opening.hours, specialOpening: opening };
  const { year, weekday: day, month, day: monthDay } = scheduleDateParts(date, utc);
  const regular = regularSchedule(shop, key);
  if ((key === "2027-01-11" && closedOnComingOfAgeDay.has(shop.id)) ||
      (regular !== shop && regular.closedDays.includes(day)))
    return { status: "closed", label: "定休日", confirmedClosed: true };
  const previous = previousScheduleDate(date, utc);
  if (!holidaysKnownFor(date, utc) || (shop.closedAfterHoliday && !holidaysKnownFor(previous, utc)))
    return { status: "unknown", label: "判定できません" };
  const holiday = holidayDates.includes(key);
  if (shop.closedAfterHoliday && holidayDates.includes(dateKey(previous, utc)) &&
      shop.closedDays?.includes(scheduleDateParts(previous, utc).weekday))
    return { status: "closed", label: "定休日" };
  if (regular.closedDays?.includes(day) && !holiday) return { status: "closed", label: "定休日" };
  if (shop.winterClosedDays?.includes(day) && [12,1,2,3].includes(month) && !holiday) return { status: "closed", label: "定休日" };
  if (shop.firstWeekdayClosed === day && monthDay <= 7 && !holiday) return { status: "closed", label: "定休日" };
  // 翌週の同じ曜日が翌月なら、当月最後の曜日。
  if (shop.lastWeekdayClosed === day && !holiday && monthDay + 7 > new Date(Date.UTC(year, month, 0)).getUTCDate())
    return { status: "closed", label: "定休日" };
  const weekend = day === 0 || day === 6 || holiday;
  const hours = hoursForDate(shop, date, weekend, utc);
  return typeof hours === "string" || (Array.isArray(hours) && hours.length)
    ? { status: "possible", hours } : { status: "unknown", label: "営業時間不明" };
}
function parseHoursRange(range) {
  const match = range.trim().match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const [, startHour, startMinute, endHour, endMinute] = match.map(Number);
  if (startHour > 23 || startMinute > 59 || endHour > 24 || endMinute > 59 || (endHour === 24 && endMinute !== 0)) return null;
  return { start: startHour * 60 + startMinute, end: endHour * 60 + endMinute };
}
// 各時間帯を営業開始日の0時からの分数で扱う。翌日1時は1500分。
function servicePeriods(hours) {
  const slots = typeof hours === "string" ? hours.split(",").map(range => ({ range })) : hours;
  if (!Array.isArray(slots)) return [];
  return slots.flatMap(slot => {
    if (typeof slot?.range !== "string") return [];
    const { range, lastOrder } = slot;
    const times = parseHoursRange(range);
    if (!times) return [];
    const { start, end } = times;
    const close = end <= start ? end + 1440 : end;
    const period = { range, start, close };
    function cutoffMinutes(value) {
      if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
      const [hour, minute] = value.split(":").map(Number);
      let cutoff = hour * 60 + minute;
      if (cutoff < start) cutoff += 1440;
      if (cutoff <= close) return cutoff;
    }
    const cutoff = cutoffMinutes(lastOrder);
    const entryCutoff = cutoffMinutes(slot.lastEntry);
    if (cutoff !== undefined) Object.assign(period, { lastOrder, cutoff, approximate: slot.approximate });
    if (entryCutoff !== undefined) Object.assign(period, { lastEntry: slot.lastEntry, entryCutoff });
    return [period];
  });
}

function serviceStatusAt(hours, minutes, previousDay = false) {
  const time = previousDay ? minutes + 1440 : minutes;
  const period = servicePeriods(hours).find(({ start, close }) => start <= time && time < close);
  if (!period) return null;
  if (period.cutoff !== undefined && time >= period.cutoff) {
    if (period.approximate) return { status: "unknown", label: "L.O. " + period.lastOrder + "頃（要確認）" };
    return { status: "last-order-ended", label: "ラストオーダー終了" };
  }
  if (period.entryCutoff !== undefined && time >= period.entryCutoff)
    return { status: "last-entry-ended", label: "最終入店終了" };
  return { status: "possible", label: "営業時間内" };
}

function formatServiceHours(hours, separator = "〜") {
  return servicePeriods(hours).map(({ range, lastEntry, lastOrder, approximate }) => {
    const notes = [];
    if (lastEntry) notes.push("最終入店 " + lastEntry);
    if (lastOrder) notes.push("L.O. " + lastOrder + (approximate ? "頃" : ""));
    return withHoursNote(range.replace("-", separator), notes.join("、"));
  }).join(" / ");
}

function withHoursNote(hours, note) {
  return note ? hours + "（" + note + "）" : hours;
}

function formatSpecialOpeningHours(opening) {
  if (opening.scheduleUnconfirmed) return withHoursNote(opening.label || "営業情報確認中", opening.note);
  if (opening.closesAt) {
    const cutoff = opening.lastOrder ? "・L.O. " + opening.lastOrder : "";
    return withHoursNote("開店時刻未確認・" + opening.closesAt + "閉店" + cutoff, opening.note);
  }
  if (opening.hoursUnconfirmed) return withHoursNote(opening.label || "営業予定", opening.note);
  if (opening.closeUnconfirmed) return withHoursNote(opening.opensAt + "開店・閉店時刻未確認", opening.note);
  const hours = opening.opensAt ? opening.opensAt + "から" :
    formatServiceHours(opening.hours);
  return withHoursNote(hours, opening.note);
}

function specialOpeningStatus(opening, clock, checkTime) {
  const info = { specialOpening: opening };
  if (opening.hoursUnconfirmed) {
    // 開店を推定せず、明示された閉店・注文締切以降だけ判定する。
    if (checkTime && opening.closesAt) {
      const time = clock.toISOString().slice(11, 16);
      if (time >= opening.closesAt) return { ...info, status: "closed", label: "営業時間外" };
      if (opening.lastOrder && time >= opening.lastOrder) {
        return { ...info, status: "last-order-ended", label: "ラストオーダー終了" };
      }
    }
    return { ...info, status: checkTime || opening.scheduleUnconfirmed ? "unknown" : "possible", label: formatSpecialOpeningHours(opening) };
  }
  if (!checkTime) return { ...info, status: "possible", label: "営業時間：" + formatSpecialOpeningHours(opening) };
  const minutes = clock.getUTCHours() * 60 + clock.getUTCMinutes();
  if (opening.opensAt) {
    const [hour, minute] = opening.opensAt.split(":").map(Number);
    const start = hour * 60 + minute;
    if (minutes > start) return { ...info, status: "unknown", label: opening.closeUnconfirmed ? "閉店時刻未確認" : "閉店時刻未定" };
    if (minutes === start) return { ...info, status: "possible", label: "開店予定" };
  } else {
    const current = serviceStatusAt(opening.hours, minutes);
    if (current) return { ...info, ...current };
  }
  return { ...info, status: "closed", label: "営業時間外" };
}

function hasRegisteredClosedDays(shop) {
  return Array.isArray(shop.closedDays) || shop.firstWeekdayClosed !== undefined ||
    shop.lastWeekdayClosed !== undefined || Array.isArray(shop.winterClosedDays);
}

function shopHoursStatus(shop, date, checkTime = true, requireClosedDays = false, closureDate = date) {
  if (unconfirmedShopIds.has(shop.id)) return unconfirmedShopStatus;
  const closure = getShopClosure(shop.id, closureDate);
  if (closure) return { status: "closed", label: closure.label, closure };
  if (!date || Number.isNaN(date.getTime())) return { status: "unknown", label: "訪問日を決めてから営業情報をご確認ください" };
  const clock = japanScheduleClock(date);
  const specialOpening = getShopSpecialOpening(shop.id, dateKey(clock, true));
  if (specialOpening) return specialOpeningStatus(specialOpening, clock, checkTime);
  const today = scheduleForDate(shop, clock, true);
  if (today.confirmedClosed) return today;
  const needsClosureInfo = requireClosedDays && !hasRegisteredClosedDays(shop);
  const unknown = { status: "unknown", label: "判定できません" };
  if (!checkTime) {
    if (today.status !== "possible") return today;
    if (needsClosureInfo) return unknown;
    const text = typeof today.hours === "string" ? today.hours : formatServiceHours(today.hours);
    return { status: "possible", label: "営業時間：" + text };
  }
  const minutes = clock.getUTCHours() * 60 + clock.getUTCMinutes();
  const current = serviceStatusAt(today.hours, minutes);
  if (current) return needsClosureInfo ? unknown : current;
  const previous = previousScheduleDate(clock, true);
  const yesterday = scheduleForDate(shop, previous, true);
  const overnight = serviceStatusAt(yesterday.hours, minutes, true);
  if (overnight) {
    const result = needsClosureInfo ? unknown : overnight;
    // 従来の文字列の店舗は一覧の当日欄を維持し、L.O.付きの深夜営業は前日の枠を表示する。
    if (Array.isArray(yesterday.hours)) {
      return { ...result, previousDay: true, overnightHours: yesterday.hours, overnightOpening: yesterday.specialOpening };
    }
    return { ...result, previousDay: true };
  }
  // 定休日だけ登録された店では、前日の営業時間未登録で当日の定休日を消さない。
  if (today.status === "closed" && yesterday.label === "営業時間不明" && !shop.hoursByDay) return today;
  if (today.status === "unknown" || (yesterday.status === "unknown" && !yesterday.specialOpening))
    return { status: "unknown", label: today.label === "営業時間不明" ? "営業時間不明" : "判定できません" };
  return { status: "closed", label: today.status === "closed" ? today.label : "営業時間外" };
}
function isOpenNow(shop, now = new Date()) {
  return shopHoursStatus(shop, now).status === "possible";
}
function specialOpeningEndsAt(day, opening, shopId) {
  const midnight = Date.parse(day + "T00:00:00Z");
  if (opening.closesAt) return Date.parse(day + "T" + opening.closesAt + ":00Z");
  if (!opening.hours) return midnight + 24 * 60 * 60 * 1000;
  let lastMinute = 0;
  for (const { close } of servicePeriods(opening.hours)) lastMinute = Math.max(lastMinute, close);
  if (lastMinute > 1440) {
    const nextDay = dateKey(new Date(midnight + 24 * 60 * 60 * 1000), true);
    if (shopClosureOn(shopId, nextDay) || getShopSpecialOpening(shopId, nextDay)) lastMinute = 1440;
  }
  return midnight + (lastMinute || 1440) * 60 * 1000;
}

function upcomingShopNotices(shopId, clock) {
  const today = dateKey(clock, true);
  const closures = (shopClosures[shopId] ?? []).filter(period =>
    !period.regularDay && isClosureNoticeVisible(period, today));
  const openings = [];
  for (const [day, opening] of Object.entries(shopSpecialOpenings[shopId] ?? {})) {
    if (shopClosureOn(shopId, day) || clock.getTime() >= specialOpeningEndsAt(day, opening, shopId)) continue;
    openings.push({ ...opening, startDate: day, endDate: day });
  }
  const notices = [];
  for (const notice of [...closures, ...openings].sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""))) {
    const last = notices.at(-1);
    if (last?.endDate && Date.parse(last.endDate) + 86400000 === Date.parse(notice.startDate) &&
        shopNoticeOutcome(last) === shopNoticeOutcome(notice) && last.type === notice.type &&
        last.sourceUrl === notice.sourceUrl && last.checkedOn === notice.checkedOn &&
        last.sourceName === notice.sourceName && last.note === notice.note) {
      last.endDate = notice.endDate;
    } else {
      notices.push({ ...notice });
    }
  }
  return notices;
}

function shopNoticeDate(day) {
  const [year, month, date] = day.split("-").map(Number);
  return year + "年" + month + "月" + date + "日";
}

function appendShopNoticeSource(container, notice) {
  if (!notice.checkedOn && !notice.sourceName && !notice.sourceUrl) return;
  const source = document.createElement("p");
  source.className = "shop-notice-source";
  if (notice.checkedOn) source.textContent = "特別営業・休業情報の確認日：" + shopNoticeDate(notice.checkedOn);
  if (notice.sourceName) {
    source.textContent += (notice.checkedOn ? "。" : "") + "情報源：" + notice.sourceName;
  }
  if (notice.sourceUrl) {
    const link = document.createElement("a");
    link.href = notice.sourceUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = notice.profileLabel || "公式情報を見る";
    source.append(link);
  }
  container.append(source);
  if (notice.additionalSource) appendShopNoticeSource(container, notice.additionalSource);
}

function shopNoticeOutcome(notice) {
  if (notice.noticeLabel) return notice.noticeLabel;
  if (notice.startDate === null && notice.announcedOn) return notice.label + "（休業開始日不明）";
  if (notice.opensAt && !notice.closeUnconfirmed) return notice.opensAt + "から営業";
  if (notice.hours || notice.hoursUnconfirmed || notice.closeUnconfirmed) {
    return (notice.hours && notice.label ? notice.label + " " : "") + formatSpecialOpeningHours(notice);
  }
  return notice.label;
}

function shopNoticeList(notices, sharedSource) {
  const list = document.createElement("ul");
  list.className = "shop-notice-list";
  for (const notice of notices) {
    const item = document.createElement("li");
    const date = document.createElement("span");
    date.className = "shop-notice-date";
    if (notice.startDate === null) {
      date.textContent = notice.announcedOn ? shopNoticeDate(notice.announcedOn) + "告知" : "開始日不明";
    } else {
      const start = shopNoticeDate(notice.startDate);
      date.textContent = !notice.endDate ? start + "から" :
        notice.startDate === notice.endDate ? start : start + "〜" + shopNoticeDate(notice.endDate);
    }
    const outcome = document.createElement("span");
    outcome.textContent = shopNoticeOutcome(notice);
    item.append(date, outcome);
    if (notice.opensAt && !notice.closeUnconfirmed && notice.note) {
      const note = document.createElement("span");
      note.className = "shop-notice-note";
      note.textContent = notice.note;
      item.append(note);
    }
    if (!sharedSource) appendShopNoticeSource(item, notice);
    list.append(item);
  }
  return list;
}

function refreshShopNotices(shopCard, clock) {
  const { scheduleNotice, shop } = shopCard;
  if (!scheduleNotice) return;
  const notices = upcomingShopNotices(shop.id, clock);
  // お知らせの出典と同じプロフィールは一度だけ表示し、掲載終了後は店舗情報に残す。
  if (shopCard.profile) {
    shopCard.profile.parentElement.hidden = notices.some(n => n.sourceUrl === shopCard.profile.children[0].href);
  }
  const signature = JSON.stringify(notices);
  if (scheduleNotice.dataset.entries === signature) return;
  scheduleNotice.dataset.entries = signature;

  const wasExpanded = shopCard.laterNotices?.open;
  scheduleNotice.replaceChildren();
  shopCard.laterNotices = null;
  scheduleNotice.parentElement.hidden = !notices.length;
  if (!notices.length) return;

  const first = notices[0];
  const sharedSource = notices.every(entry =>
    !entry.additionalSource && entry.checkedOn === first.checkedOn && entry.sourceName === first.sourceName && entry.sourceUrl === first.sourceUrl
  );
  scheduleNotice.append(shopNoticeList(notices.slice(0, 3), sharedSource));
  if (notices.length > 3) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "この先の予定（" + (notices.length - 3) + "件）";
    details.open = Boolean(wasExpanded);
    details.append(summary, shopNoticeList(notices.slice(3), sharedSource));
    scheduleNotice.append(details);
    shopCard.laterNotices = details;
  }
  if (sharedSource) appendShopNoticeSource(scheduleNotice, first);
}

function updateRallyNotice(now) {
  const notice = document.getElementById("rally-notice");
  if (notice) notice.hidden = now < Date.parse("2026-12-17T00:00:00+09:00") ||
    now >= Date.parse("2027-02-18T00:00:00+09:00");
}
function refreshHours() {
  const now = new Date();
  updateRallyNotice(now);
  const clock = japanScheduleClock(now);
  holidayNotice.textContent = holidayState === "loading" ? "祝日情報を確認しています。" :
    holidayState === "failed" ? "祝日情報を取得できませんでした。祝日の営業や振替休業を正しく表示できない場合があります。" :
    holidaysKnownFor(clock, true) ? "営業時間の判定には祝日も考慮しています。" : "今年の祝日情報を確認できないため、判定できません。";
  shopCards.forEach(shopCard => {
    const { shop, status, hours, regularClosure, closure } = shopCard;
    const info = shopHoursStatus(shop, now);
    status.textContent = info.label === "営業時間不明" ? "営業情報確認中" : info.label;
    status.dataset.state = info.status;
    const hideRegularHours = info.closure?.type === "relocation" ||
      info.closure?.startDate === null || info.statusUnconfirmed === true;
    hours.parentElement.hidden = hideRegularHours;
    regularClosure.parentElement.hidden = hideRegularHours;
    const opening = info.specialOpening ?? info.overnightOpening;
    const day = dateKey(clock, true);
    const regular = regularSchedule(shop, day);
    regularClosure.textContent = regularClosureText(regular, "確認中");
    if (shopCard.guide) {
      const guide = newYearGuide(shop.id, day);
      shopCard.guide.textContent = guide;
      shopCard.guide.parentElement.hidden = !guide;
    }
    const registeredHours = info.overnightHours ?? registeredHoursForDate(shop, clock, true);
    hours.textContent = opening ? formatSpecialOpeningHours(opening) :
      registeredHours ? withHoursNote(formatServiceHours(registeredHours, "～"), regular.hoursNote) : "確認中";

    closure.parentElement.hidden = !info.closure?.startDate;
    if (info.closure?.startDate) {
      const { startDate, endDate } = info.closure;
      closure.textContent = endDate === startDate ? startDate : `${startDate}～${endDate ?? "再開未定"}`;
    }
    refreshShopNotices(shopCard, clock);
  });
  applyFilters();
  window.dispatchEvent(new Event("kitakata:hours-updated"));
}
async function loadHolidays() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch("https://holidays-jp.github.io/api/v1/date.json", { signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Invalid holidays");
    const keys = Object.keys(data);
    if (!keys.length || !keys.every(key => /^\d{4}-\d{2}-\d{2}$/.test(key))) throw new Error("Invalid dates");
    holidayDates = keys;
    holidayState = "ready";
  } catch (error) { holidayDates = []; holidayState = "failed"; }
  finally { clearTimeout(timer); refreshHours(); }
}

const weekdayLabels = ["日", "月", "火", "水", "木", "金", "土"];

function regularClosureText(shop, fallback = "登録なし") {
  if (shop.closedDaysNote) return shop.closedDaysNote;
  const formatDays = days => days.map(day => weekdayLabels[day]).join("・") + "曜";
  const parts = [];
  if (shop.closedDays?.length) parts.push(formatDays(shop.closedDays));
  if (shop.firstWeekdayClosed !== undefined) parts.push(`第1${weekdayLabels[shop.firstWeekdayClosed]}曜`);
  if (shop.lastWeekdayClosed !== undefined) parts.push(`毎月最終${weekdayLabels[shop.lastWeekdayClosed]}曜日`);
  if (shop.winterClosedDays?.length) parts.push(`冬季は${formatDays(shop.winterClosedDays)}も休み`);
  if (shop.closedAfterHoliday) parts.push("祝日と重なる場合は翌日休");
  return parts.join(" / ") || (shop.closedDays?.length === 0 ? "なし" : fallback);
}

function appendShopDetail(details, label, text = "") {
  const row = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const value = document.createElement("dd");
  value.textContent = text;
  row.append(term, value);
  details.append(row);
  return value;
}

function getShopMapUrl(shop) {
  let query = `${shop.name} 福島県喜多方市`;
  if (shop.address) {
    const pos = window.shopLocations?.[shop.id];
    if (!Number.isFinite(pos?.lat) || !Number.isFinite(pos?.lng)) return null;
    query = `${pos.lat},${pos.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function renderVisitState({ card, visitButton, visitIcon, visitLabel }, isVisited) {
  card.classList.toggle("visited", isVisited);
  visitButton.setAttribute("aria-pressed", String(isVisited));
  visitIcon.textContent = isVisited ? "✓" : "○";
  visitLabel.textContent = isVisited ? "訪問済み" : "未訪問";
}

const shopCards = shopData.map(shop => {
  const card = document.createElement("article");
  card.className = "shop-card";
  card.dataset.shopId = String(shop.id);

  const header = document.createElement("div");
  header.className = "shop-card-header";
  const name = document.createElement("h2");
  name.className = `shop-name ${shop.color}`;
  name.textContent = shop.name;
  const status = document.createElement("span");
  status.className = "open-status";
  header.append(name, status);

  const details = document.createElement("dl");
  details.className = "shop-details";
  appendShopDetail(details, "地域", shop.area);
  if (shop.address) appendShopDetail(details, "住所", shop.address);
  const hours = appendShopDetail(details, "営業時間");
  const regularClosure = appendShopDetail(details, "定休日", regularClosureText(shop, "確認中"));
  const social = shop.id === 7
    ? { url: "https://x.com/fukushimaya_", label: "公式Xで営業日を確認" }
    : instagramSchedules[shop.id];
  let profile = null;
  if (social) {
    const link = document.createElement("a");
    link.href = social.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = social.label || "公式Instagram";
    profile = appendShopDetail(details, "店舗情報");
    profile.append(link);
  }
  const guide = hasNewYearGuide(shop.id) ? appendShopDetail(details, "年末年始") : null;
  const closure = appendShopDetail(details, "休業期間");
  let scheduleNotice = null;
  if (shopClosures[shop.id] || shopSpecialOpenings[shop.id]) {
    scheduleNotice = appendShopDetail(details, "特別営業・休業のお知らせ");
    scheduleNotice.parentElement.className = "shop-schedule-notice";
    scheduleNotice.parentElement.hidden = true;
  }

  const actions = document.createElement("div");
  actions.className = "shop-card-actions";
  const mapButton = document.createElement("button");
  mapButton.type = "button";
  mapButton.className = "map-button";
  mapButton.textContent = "地図を見る";
  mapButton.setAttribute("aria-label", `地図を見る：${shop.name}`);
  const mapUrl = getShopMapUrl(shop);
  mapButton.disabled = !mapUrl;
  mapButton.addEventListener("click", () => {
    if (!mapUrl) return;
    trackUsage('map_click');
    window.open(mapUrl, "_blank");
  });

  const visitButton = document.createElement("button");
  visitButton.type = "button";
  visitButton.className = "visit-button";
  visitButton.setAttribute("aria-label", `訪問記録：${shop.name}`);
  const visitIcon = document.createElement("span");
  visitIcon.className = "visit-icon";
  visitIcon.setAttribute("aria-hidden", "true");
  const visitLabel = document.createElement("span");
  visitButton.append(visitIcon, visitLabel);
  const shopCard = { shop, card, status, hours, regularClosure, profile, guide, closure, scheduleNotice, visitButton, visitIcon, visitLabel };
  renderVisitState(shopCard, visited.includes(shop.id));
  visitButton.addEventListener("click", () => toggleVisited(shopCard));

  actions.append(mapButton, visitButton);
  card.append(header, details, actions);
  shopsElement.append(card);
  return shopCard;
});

resetButton.addEventListener("click", () => {
  const confirmed = window.confirm("すべての訪問チェックを解除しますか？");

  if (!confirmed) return;

  visited = [];
  saveVisited();

  shopCards.forEach(shopCard => renderVisitState(shopCard, false));

  updateCount();
  applyFilters();
});

updateCount();
function setOpenFilter(enabled) {
  openFilter = enabled;
  filterOpenButton.classList.toggle("active", openFilter);
  filterOpenButton.setAttribute("aria-pressed", String(openFilter));
}
filterOpenButton.addEventListener("click", () => {
  setOpenFilter(!openFilter);
  applyFilters();
});
function setActiveFilter(activeButton) {
[filterAllButton, filterVisitedButton, filterUnvisitedButton].forEach((button) => {
  button.classList.remove("active");
});

  activeButton.classList.add("active");
}

const shopSearch = document.getElementById("shop-search");

const areaFilter = document.getElementById("area-filter");
let visitFilter = "all";
let openFilter = false;

function applyFilters() {
const selectedArea = areaFilter.value;
const keyword = shopSearch.value.trim().toLowerCase();
const now = new Date();
let visibleCount = 0;

shopCards.forEach(({ shop, card }) => {
  const matchesKeyword = shop.name.toLowerCase().includes(keyword);
  const matchesArea = selectedArea === "all" || shop.area === selectedArea;
  const matchesVisit = visitFilter === "all" || card.classList.contains("visited") === (visitFilter === "visited");
  const matchesOpen = !openFilter || isOpenNow(shop, now);
  card.hidden = !(matchesKeyword && matchesArea && matchesVisit && matchesOpen);
  if (!card.hidden) visibleCount++;
});
document.getElementById("result-count").textContent = `表示中 ${visibleCount}店`;
window.dispatchEvent(new Event("kitakata:filters-updated"));
}  

shopSearch.addEventListener("input", () => {
  if (shopSearch.value.trim()) {
    if (openFilter) setOpenFilter(false);
    window.dispatchEvent(new Event("kitakata:shop-search"));
  }
  applyFilters();
});
areaFilter.addEventListener("change", applyFilters);
filterAllButton.addEventListener("click", () => {
  visitFilter = "all";
  setOpenFilter(false);
  setActiveFilter(filterAllButton);
  applyFilters();
});
filterVisitedButton.addEventListener("click", () => {
visitFilter = "visited";
setActiveFilter(filterVisitedButton);
applyFilters();
});
filterUnvisitedButton.addEventListener("click", () => { 
  visitFilter = "unvisited";
    setActiveFilter(filterUnvisitedButton);
      applyFilters();
      });
      
const siteShareUrl = "https://kitakatara-men.com/";
const siteShareTitle = "喜多方ラーメン95";
const siteShareHashtag = "#喜多方ラーメン";
const siteIntroText = `🍜 ${siteShareTitle}\n\n探して、食べて、記録する。\n喜多方ラーメン巡りをもっと楽しく！`;

function setupShareDialog(kind, onOpen) {
  const trigger = document.getElementById(`open-${kind}-share`);
  const dialog = document.getElementById(`${kind}-share-dialog`);
  let scrollPosition;

  trigger.addEventListener("click", () => {
    scrollPosition = { left: window.scrollX, top: window.scrollY };
    onOpen();
    dialog.showModal();
    document.documentElement.classList.add("share-dialog-open");
  });

  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("share-dialog-open");
    trigger.focus({ preventScroll: true });
    if (window.scrollX !== scrollPosition.left || window.scrollY !== scrollPosition.top) {
      window.scrollTo({ ...scrollPosition, behavior: "instant" });
    }
  });
  return dialog;
}

async function copyShareText(dialog, field, status, label) {
  const text = field.value;
  try {
    await window.navigator.clipboard.writeText(text);
    if (dialog.open && field.value === text) status.textContent = `${label}をコピーしました。`;
  } catch {
    if (!dialog.open || field.value !== text) return;
    field.focus();
    field.select();
    status.textContent = `表示された${label}を選択してコピーしてください。`;
  }
}

const qrShareUrl = document.getElementById("qr-share-url");
const qrShareStatus = document.getElementById("qr-share-status");
const qrShareDialog = setupShareDialog("qr", () => { qrShareStatus.textContent = ""; });
qrShareUrl.value = siteShareUrl;
document.getElementById("qr-share-copy").addEventListener("click", () =>
  copyShareText(qrShareDialog, qrShareUrl, qrShareStatus, "URL"));

const shareTitle = document.getElementById("site-share-title");
const shareContent = document.getElementById("site-share-content");
const sharePurposePanel = document.getElementById("share-purpose-panel");
const shareDestinationPanel = document.getElementById("share-destination-panel");
const sharePreview = document.getElementById("site-share-preview");
const shareStatus = document.getElementById("site-share-status");
const shareBack = document.getElementById("site-share-back");
const facebookHelp = document.getElementById("share-facebook-help");
const facebookStatus = document.getElementById("share-facebook-status");
const lineShare = document.getElementById("share-line");
const introPurpose = document.getElementById("share-purpose-intro");
const visitsPurpose = document.getElementById("share-purpose-visits");
let shareDraft = null;

function showSharePurposes() {
  shareDraft = null;
  shareTitle.textContent = "紹介・投稿";
  sharePreview.value = "";
  delete sharePreview.dataset.purpose;
  shareStatus.textContent = "";
  facebookStatus.textContent = "";
  facebookHelp.hidden = true;
  lineShare.removeAttribute("href");
  shareDestinationPanel.hidden = true;
  shareBack.hidden = true;
  sharePurposePanel.hidden = false;
  shareContent.scrollTop = 0;
}

const siteShareDialog = setupShareDialog("site", showSharePurposes);

function showShareDestinations(includeVisits) {
  let text = siteIntroText;
  if (includeVisits) {
    const count = visited.length;
    const total = shopData.length;
    const percent = Math.round(count / total * 100);
    text = `${siteShareTitle}\n訪問済み ${count} / ${total}店\n制覇率 ${percent}%`;
  }

  text += `\n${siteShareHashtag}`;
  shareDraft = { includeVisits, text };
  shareTitle.textContent = includeVisits ? "自分の訪問実績を投稿する" : "喜多方ラーメン95を紹介する";
  sharePreview.dataset.purpose = includeVisits ? "visits" : "intro";
  sharePreview.rows = includeVisits ? 5 : 8;
  sharePreview.value = `${text}${includeVisits ? "\n" : "\n\n"}${siteShareUrl}`;
  sharePreview.scrollTop = 0;
  lineShare.href = `https://line.me/R/share?text=${encodeURIComponent(sharePreview.value)}`;
  sharePurposePanel.hidden = true;
  shareDestinationPanel.hidden = false;
  shareBack.hidden = false;
  shareContent.scrollTop = 0;
  shareTitle.focus({ preventScroll: true });
}

introPurpose.addEventListener("click", () => showShareDestinations(false));
visitsPurpose.addEventListener("click", () => showShareDestinations(true));
shareBack.addEventListener("click", () => {
  const previousPurpose = shareDraft?.includeVisits ? visitsPurpose : introPurpose;
  showSharePurposes();
  previousPurpose.focus({ preventScroll: true });
});

function openShare(url, eventName) {
  trackUsage(eventName);
  window.open(url, "_blank", "noopener,noreferrer");
}

document.getElementById("share-x").addEventListener("click", () => {
  if (!shareDraft) return;
  openShare(`https://x.com/intent/tweet?text=${encodeURIComponent(shareDraft.text)}&url=${encodeURIComponent(siteShareUrl)}`, "share_x_click");
});

document.getElementById("share-threads").addEventListener("click", () => {
  if (!shareDraft) return;
  openShare(`https://www.threads.com/intent/post?text=${encodeURIComponent(sharePreview.value)}`, "share_threads_click");
});

document.getElementById("share-facebook").addEventListener("click", () => {
  if (!shareDraft) return;
  facebookHelp.hidden = false;
  facebookHelp.focus();
});

document.getElementById("share-facebook-open").addEventListener("click", () => {
  if (shareDraft) openShare("https://www.facebook.com/", "share_facebook_click");
});

document.getElementById("share-facebook-copy").addEventListener("click", () => {
  if (shareDraft) return copyShareText(siteShareDialog, sharePreview, facebookStatus, "共有内容");
});

document.getElementById("site-share-copy").addEventListener("click", () => {
  if (shareDraft) return copyShareText(siteShareDialog, sharePreview, shareStatus, "共有内容");
});

document.getElementById("share-native").addEventListener("click", async () => {
  const draft = shareDraft;
  if (!draft) return;
  shareStatus.textContent = "";
  try {
    await window.navigator.share({ text: draft.text, url: siteShareUrl });
  } catch (error) {
    if (error.name !== "AbortError" && siteShareDialog.open && shareDraft === draft) {
      shareStatus.textContent = "共有メニューを開けませんでした。「共有内容をコピー」をお試しください。";
      sharePreview.focus();
    }
  }
});
refreshHours();
loadHolidays();
window.addEventListener("pageshow", () => updateRallyNotice(new Date()));
document.addEventListener?.("visibilitychange", () => updateRallyNotice(new Date()));
// 画面を開いた秒数にかかわらず、時刻の境界で一覧と地図を更新する。
let displayedMinute = Math.floor(Date.now() / 60000);
setInterval(() => {
  const minute = Math.floor(Date.now() / 60000);
  if (minute === displayedMinute) return;
  displayedMinute = minute;
  refreshHours();
}, 1000);
