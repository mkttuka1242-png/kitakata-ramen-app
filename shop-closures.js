const ippeiNewYearSource = {
  checkedOn: "2026-12-04",
  sourceUrl: "https://ippei-kitakata.com/news/年末年始のお知らせ-3/",
};

const bannaiCalendarSource = {
  checkedOn: "2026-12-04",
  sourceUrl: "https://bannaisyokudou.jp/calander/",
};

const bannaiStorefrontCalendarSource = {
  checkedOn: "2026-12-12",
  sourceName: "店頭カレンダー（現地確認）",
};

const homareScheduleSource = {
  checkedOn: "2026-12-07",
  sourceName: "店内掲示の営業予定表",
};

// 来夢 喜多方本店の通常営業時間・L.O.・定休日
const raimuHoursSource = {
  checkedOn: "2026-12-08",
  sourceName: "来夢公式サイト",
  sourceUrl: "https://www.umai-kitakata.co.jp/shop/",
};

const kofukuSundayOpening = {
  hours: "08:00-14:00",
  note: kofukuHoursNote,
  ...kofukuHoursSource,
};

const lalaScheduleSource = {
  checkedOn: "2026-12-14",
  sourceName: "公式Instagram（2026年12月1日投稿）",
  sourceUrl: "https://www.instagram.com/lala_gottsuo/",
};
const lalaOpening = { hoursUnconfirmed: true, ...lalaScheduleSource };

const shunjitsuDecember = {
  checkedOn: "2026-12-17",
  sourceName: "公式Instagram（2026年12月の営業予定）",
  sourceUrl: "https://www.instagram.com/p/DgYuKBoSX62/",
};
const shunjitsuJanuary = {
  checkedOn: "2026-12-17",
  sourceName: "公式Instagram（2027年1月の営業予定）",
  sourceUrl: "https://www.instagram.com/p/DgYuTxXS8Mp/",
};
const shunjitsuDecemberOpening = { hoursUnconfirmed: true, ...shunjitsuDecember };
// 1月5日・6日は本文の定休日と画像の休印が一致せず、営業の有無も未確認。
const shunjitsuPending = { hoursUnconfirmed: true, scheduleUnconfirmed: true, ...shunjitsuJanuary };

// 店舗IDと日本時間の日付で指定。閉店時刻が未定の場合は opensAt、営業時間が未確認の場合は hoursUnconfirmed を使う。
const shopSpecialOpenings = {
  2: {
    "2027-01-02": {
      opensAt: "07:00",
      note: "スープなくなり次第終了",
      ...ippeiNewYearSource,
    },
  },
  14: {
    "2026-12-30": { hours: "07:00-18:00", ...bannaiStorefrontCalendarSource },
    "2026-12-31": { hours: "07:00-15:00", ...bannaiStorefrontCalendarSource },
    "2027-02-11": { hours: "07:00-18:00", ...bannaiCalendarSource },
  },
  45: {
    "2026-12-20": kofukuSundayOpening,
    "2026-12-27": kofukuSundayOpening,
  },
  62: {
    "2026-12-31": lalaOpening,
    "2027-01-01": lalaOpening,
    "2027-01-02": lalaOpening,
    "2027-01-03": lalaOpening,
  },
  75: {
    "2026-12-30": { hoursUnconfirmed: true, ...homareScheduleSource },
    "2027-01-03": { hoursUnconfirmed: true, ...homareScheduleSource },
  },
  85: {
    "2026-12-28": shunjitsuDecemberOpening,
    "2026-12-29": shunjitsuDecemberOpening,
    "2026-12-30": shunjitsuDecemberOpening,
    "2027-01-03": { hoursUnconfirmed: true, ...shunjitsuJanuary },
    "2027-01-05": shunjitsuPending,
    "2027-01-06": shunjitsuPending,
  },
};

function getShopSpecialOpening(shopId, day) {
  return shopSpecialOpenings[shopId]?.[day] ?? null;
}

// 営業状況が確認できるまでは通常営業データを保持したまま、案内の候補から外す。
const unconfirmedShopIds = new Set([12, 54]); // 中華料理 春園、ニーハオ

// 休業区分は temporary（臨時）、winter（冬期）、long-term（長期）、relocation（移転準備）。
// 開始日と終了日を含む。終了日が null のときは再開確認まで継続する。
// 開始日不明の継続中の休業は startDate を null とし、告知日を開始日に代用しない。
const shopClosures = {
  1: [
    {
      type: "temporary",
      label: "臨時休業中・再開日未定",
      startDate: null,
      endDate: null,
      announcedOn: "2026-12-17",
      sourceName: "喜多方老麺会",
    },
  ],
  2: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2026-12-30",
      endDate: "2027-01-01",
      ...ippeiNewYearSource,
    },
  ],
  14: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2027-01-01",
      endDate: "2027-01-01",
      ...bannaiCalendarSource,
    },
    {
      type: "temporary",
      label: "特別休業",
      startDate: "2027-04-29",
      endDate: "2027-04-29",
      ...bannaiCalendarSource,
    },
    {
      type: "temporary",
      label: "特別休業",
      startDate: "2027-05-05",
      endDate: "2027-05-05",
      ...bannaiCalendarSource,
    },
  ],
  19: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2026-12-31",
      endDate: "2027-01-01",
      ...raimuHoursSource,
      sourceUrl: "https://www.umai-kitakata.co.jp/news/310/",
    },
  ],
  32: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2026-12-31",
      endDate: "2027-01-01",
      checkedOn: "2026-12-21",
      sourceName: "会津田舎家公式サイト（店舗情報）",
      sourceUrl: "https://aizu-inakaya.com/about",
    },
  ],
  40: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2026-12-30",
      endDate: "2027-01-03",
      checkedOn: "2026-12-21",
      sourceName: "喜一公式サイト（営業カレンダー）",
      sourceUrl: "https://kiichi.co/",
    },
  ],
  45: [
    {
      type: "temporary",
      label: "年末年始休業",
      startDate: "2026-12-31",
      endDate: "2027-01-01",
      ...kofukuHoursSource,
    },
  ],
  55: [
    {
      type: "relocation",
      label: "移転準備中、営業再開日未定",
      startDate: "2026-11-29",
      endDate: null,
      sourceUrl: "https://www.instagram.com/hasegawa_syouten_kitakata/",
    },
  ],
  62: [
    {
      type: "temporary",
      label: "休業",
      startDate: "2027-01-04",
      endDate: "2027-01-06",
      ...lalaScheduleSource,
    },
  ],
  75: [
    ["2026-12-02"],
    ["2026-12-08"],
    ["2026-12-09"],
    ["2026-12-16"],
    ["2026-12-23"],
    ["2026-12-31", "2027-01-02"],
    ["2027-01-06"],
    ["2027-01-13"],
    ["2027-01-20"],
    ["2027-01-27"],
  ].map(([startDate, endDate = startDate]) => ({
    type: "temporary",
    label: "休業",
    startDate,
    endDate,
    ...homareScheduleSource,
  })),
  77: [
    {
      type: "temporary",
      label: "休業",
      startDate: "2026-11-30",
      endDate: "2026-11-30",
      checkedOn: "2026-11-25",
      sourceUrl: "https://www.instagram.com/p/DgH6c0wyuUi/",
    },
    {
      type: "winter",
      label: "冬期休業",
      startDate: "2026-12-01",
      endDate: null,
      checkedOn: "2026-11-25",
      sourceUrl: "https://www.instagram.com/p/DgH6c0wyuUi/",
    },
  ],
  85: [
    { type: "temporary", label: "年末年始休業", startDate: "2026-12-31", endDate: "2026-12-31", ...shunjitsuDecember },
    { type: "temporary", label: "年末年始休業", startDate: "2027-01-01", endDate: "2027-01-02", ...shunjitsuJanuary },
    { type: "temporary", label: "休業", startDate: "2027-01-12", endDate: "2027-01-13", ...shunjitsuJanuary },
    { type: "temporary", label: "休業", startDate: "2027-01-19", endDate: "2027-01-20", ...shunjitsuJanuary },
    { type: "temporary", label: "休業", startDate: "2027-01-26", endDate: "2027-01-27", ...shunjitsuJanuary },
  ],
};

const closureDateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function closureDateKey(date) {
  const parts = closureDateFormat.formatToParts(date);
  const part = (type) => parts.find((entry) => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// 告知日より前は休業と判定せず、お知らせにも出さない。開始日が判明している予定は事前に表示する。
function isClosureNoticeVisible({ announcedOn, endDate }, day) {
  return (!announcedOn || announcedOn <= day) && (endDate === null || day <= endDate);
}

function shopClosureOn(shopId, day) {
  return shopClosures[shopId]?.find(period =>
    isClosureNoticeVisible(period, day) && (period.startDate === null || period.startDate <= day)
  ) ?? null;
}

function getShopClosure(shopId, date = new Date()) {
  if (!shopClosures[shopId] || !date || Number.isNaN(date.getTime())) return null;
  return shopClosureOn(shopId, closureDateKey(date));
}
