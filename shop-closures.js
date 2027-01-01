// 開店時刻だけが告知された日は、通常の閉店時刻までを営業時間内とし、この一言を添える（2026-12-31決定）。
const usualCloseNote = "閉店は通常の時刻。早じまいの可能性あり";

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

// 各店の公式発信・公式サイトから確認したプロフィール。チェーン共通のものは区別する。
const korakuenProfile = { url: "https://www.instagram.com/kourakuen_pr/", label: "幸楽苑 公式Instagram" };
const instagramSchedules = {
  2: { url: "https://www.instagram.com/ippei_kitakata/" },
  19: { url: "https://www.instagram.com/kitakataramen_raimu/", label: "来夢 公式Instagram" },
  32: { url: "https://www.instagram.com/aizuinakaya/" },
  42: { url: "https://www.instagram.com/kitakata_kitaya/" },
  49: { url: "https://www.instagram.com/seseragi.syokudo/" },
  53: { url: "https://www.instagram.com/tonkatu_sakae/" },
  55: { url: "https://www.instagram.com/hasegawa_syouten_kitakata/" },
  // 舟場αの夜のラーメン提供は未確認。飲食店の夜営業時間を登録しない。
  60: { url: "https://www.instagram.com/funaba_kitakata/", label: "昼営業日は公式Instagramで確認" },
  62: { url: "https://www.instagram.com/lala_gottsuo/" },
  77: { url: "https://www.instagram.com/mendokoro_en/" },
  85: { url: "https://www.instagram.com/syunjituchichi0914/" },
  92: korakuenProfile,
  93: korakuenProfile,
  94: { url: "https://www.instagram.com/hamasushi_jp/", label: "はま寿司 公式Instagram" },
};

// 長谷川商店。営業日だけを確認済みで、営業時間と2027年1月1日以降の予定は未確認。
const hasegawaScheduleSource = {
  checkedOn: "2026-12-27", sourceName: "店舗公式Instagram",
  sourceUrl: instagramSchedules[55].url, profileLabel: "公式Instagram",
};
const hasegawaOpening = { hoursUnconfirmed: true, label: "営業日", note: "営業時間は確認中", ...hasegawaScheduleSource };

const lalaScheduleSource = {
  checkedOn: "2026-12-14",
  sourceName: "公式Instagram（2026年12月1日投稿）",
  sourceUrl: instagramSchedules[62].url, profileLabel: "公式Instagram",
};
const lalaOpening = { useRegularHours: true, ...lalaScheduleSource };

const shunjitsuDecember = {
  checkedOn: "2026-12-25",
  sourceName: "公式Instagram（2026年12月の営業予定）",
  sourceUrl: "https://www.instagram.com/p/DgYuKBoSX62/",
};
const shunjitsuJanuary = {
  checkedOn: "2026-12-25",
  sourceName: "公式Instagram（2027年1月の営業予定）",
  sourceUrl: "https://www.instagram.com/p/DgYuTxXS8Mp/",
};
// 月・火は通常定休。公式プロフィールで曜日を問わず記載のある昼の時間のみ適用。
const shunjitsuDecemberOpening = {
  hours: "11:00-14:00", ...shunjitsuDecember,
  noticeLabel: "営業予定 11:00〜14:00（30日は17:30〜19:30も営業予定）",
};
const shunjitsuLunch = { hours: "11:00-14:00", ...shunjitsuJanuary };

// 1月5日・6日は本文の定休日と画像の休印が一致せず、営業の有無も未確認。
const shunjitsuPending = { hoursUnconfirmed: true, scheduleUnconfirmed: true, note: "火・水曜定休の案内とカレンダーに相違あり", ...shunjitsuJanuary };

// 公式の年末年始案内と各店の通常時間を照合。元日は通常の祝日時間より公式の10時開店を優先。
function korakuenNewYear(weekdayHours, weekendHours) {
  const source = { checkedOn: "2026-12-26", sourceName: "幸楽苑公式サイト（年末年始の営業時間・店舗情報）" };
  const nine = { hours: weekendHours, ...source };
  return {
    "2026-12-27": nine,
    "2026-12-31": { hours: [{ range: "10:00-18:00", lastOrder: "17:45" }], ...source },
    "2027-01-01": { hours: weekdayHours, ...source },
    "2027-01-02": nine,
    "2027-01-03": nine,
  };
}

const hamaNewYear = {
  checkedOn: "2026-12-26", sourceName: "はま寿司公式サイト（年末年始の営業時間）",
  note: "L.O.未確認",
};

// 店舗IDと日本時間の日付で指定。閉店時刻が未定の場合は opensAt、営業時間が未確認の場合は hoursUnconfirmed を使う。
const shopSpecialOpenings = {
  2: {
    "2027-01-02": {
      hours: "07:00-16:00",
      note: "スープなくなり次第終了。" + usualCloseNote,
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
  55: {
    "2026-12-27": hasegawaOpening,
    "2026-12-28": hasegawaOpening,
    "2026-12-29": hasegawaOpening,
    "2026-12-30": hasegawaOpening,
  },
  62: {
    "2026-12-31": lalaOpening,
    "2027-01-01": lalaOpening,
    "2027-01-02": lalaOpening,
    "2027-01-03": lalaOpening,
  },
  75: {
    "2026-12-30": { useRegularHours: true, ...homareScheduleSource },
    "2027-01-03": { useRegularHours: true, ...homareScheduleSource },
  },
  85: {
    "2026-12-28": shunjitsuDecemberOpening,
    "2026-12-29": shunjitsuDecemberOpening,
    "2026-12-30": { ...shunjitsuDecemberOpening, hours: "11:00-14:00,17:30-19:30" },
    "2027-01-03": { ...shunjitsuLunch, note: "夜の営業時間は要確認" },
    "2027-01-04": shunjitsuLunch,
    "2027-01-05": shunjitsuPending,
    "2027-01-06": shunjitsuPending,
    "2027-01-11": shunjitsuLunch,
  },
  92: korakuenNewYear(korakuenKitakataWeekday, korakuenKitakataWeekend),
  93: korakuenNewYear(korakuenShiokawaWeekday, korakuenShiokawaWeekend),
  94: {
    "2026-12-31": { hours: [{ range: "10:00-21:00", lastEntry: "20:30" }], ...hamaNewYear },
    "2027-01-01": { hours: [{ range: "10:00-22:00", lastEntry: "21:30" }], ...hamaNewYear },
  },
};

// 予定を確認できていない店。協会表に日別の予定がないため、協会を出典として表示しない。
const unverifiedSchedule = {
  hoursUnconfirmed: true, scheduleUnconfirmed: true, label: "営業情報確認中",
  checkedOn: undefined, sourceName: undefined, sourceUrl: undefined,
};
// 指定日以降、営業を確認できるまで「営業情報確認中」とする店。確認できたら行を消す。
const unverifiedFrom = {
  23: "2027-01-12", // 食堂なまえ
};

function getShopSpecialOpening(shopId, day) {
  return shopSpecialOpenings[shopId]?.[day] ??
    (unverifiedFrom[shopId] <= day ? unverifiedSchedule : null);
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
      label: "元日休業",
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
      type: "temporary",
      label: "休業",
      startDate: "2026-12-31",
      endDate: "2026-12-31",
      ...hasegawaScheduleSource,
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
    regularDay: startDate === endDate && new Date(startDate).getUTCDay() === 3,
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
    {
      type: "temporary", label: "年末年始休業", startDate: "2026-12-31", endDate: "2027-01-02",
      ...shunjitsuDecember, additionalSource: shunjitsuJanuary,
    },
  ],
};

// 喜多方観光物産協会「市内ラーメン提供店年末年始営業カレンダー」全3頁。
// 〇のみで通常営業と一致する日、定休日のみの休み、既存の個別予定は再登録しない。
// 日別記載なし（店頭・SNS等の案内を含む）は未定と区別し、既存の判定を維持。
const newYearSource = {
  checkedOn: "2026-12-24",
  sourceName: "喜多方観光物産協会（12月23日更新）",
  sourceUrl: "https://www.instagram.com/p/DhT3rRsE8_D/",
};

// 日別欄がある69店にだけ、期間中の定休日を候補除外に使用する。
// 表にない店、問い合わせ案内だけの店、冬期休業の2店はそれぞれ従来の判定・休業情報を使う。
const newYearDatedShops = new Set([
  2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
  25, 26, 27, 28, 29, 30, 31, 32, 33, 35, 36, 37, 38, 40, 41, 43, 44, 45, 46, 50,
  51, 52, 53, 56, 58, 59, 61, 62, 63, 64, 65, 67, 69, 70, 71, 72, 73, 74, 75, 78,
  79, 80, 82, 83, 85, 90, 91,
]);

function registerNewYearCalendar() {
  // 12月26日〜1月11日と、協会表の備考にある1月12日・13日。日付を日本の暦日として扱い、端末の時差に依存しない。
  const days = Array.from({ length: 19 }, (_, i) =>
    new Date(Date.UTC(2026, 11, 26 + i)).toISOString().slice(0, 10));
  const pending = { hoursUnconfirmed: true, scheduleUnconfirmed: true, label: "営業未定" };
  const planned = { useRegularHours: true };
  const partial = { hoursUnconfirmed: true };
  const soup = "スープがなくなり次第終了";

  function register(id, from, to, opening, source = newYearSource) {
    const first = days.findIndex(day => day.endsWith(from));
    const last = days.findIndex(day => day.endsWith(to));
    if (first < 0 || last < first) throw new Error("年末年始の日付を確認してください");
    const startDate = days[first], endDate = days[last];
    for (const day of days.slice(first, last + 1)) {
      if (shopClosureOn(id, day) || getShopSpecialOpening(id, day)) {
        throw new Error("年末年始の予定が重複しています：" + id + " " + day);
      }
    }
    if (!opening) {
      (shopClosures[id] ??= []).push({
        type: "temporary", startDate, endDate, ...source,
        label: startDate < "2027-01-01" && endDate >= "2027-01-01" ? "年末年始休業" :
          startDate === "2027-01-01" && endDate === startDate ? "元日休業" :
          startDate === "2027-01-01" && endDate === "2027-01-03" ? "三が日休業" : "休業",
      });
      return;
    }
    const entries = shopSpecialOpenings[id] ??= {};
    const entry = { ...newYearSource, ...opening };
    for (const day of days.slice(first, last + 1)) entries[day] = entry;
  }
  const closed = (id, from, to = from, source) => register(id, from, to, null, source);
  const plan = (id, from, opening, to = from) => register(id, from, to, opening);

  // 生江食堂
  closed(3, "12-30", "01-03");
  // かど屋食堂
  closed(4, "12-31", "01-01");
  closed(4, "01-04", "01-05");
  plan(4, "01-11", planned);
  // ひさじや食堂
  plan(58, "12-26", planned, "12-30");
  closed(58, "12-31", "01-03");
  plan(58, "01-04", planned, "01-05");
  closed(58, "01-06");
  plan(58, "01-07", planned, "01-11");
  // ラーメンこうへい。閉店時刻だけの変更告知のため、開店は通常どおり11:00とする。
  plan(5, "12-31", { hours: "11:00-14:00", note: soup });
  closed(5, "01-01", "01-03");
  closed(5, "01-07", "01-08");
  // たまよし食堂
  plan(8, "12-29", { ...planned, label: "特別営業" });
  closed(8, "12-31", "01-05");
  // 蔵美
  closed(9, "01-01");
  // 蔵一番やまぐち
  plan(10, "12-29", planned, "12-30");
  closed(10, "01-04", "01-06");
  // こんどう食堂
  closed(11, "12-26");
  plan(11, "12-31", planned);
  plan(11, "01-01", { ...partial, scheduleUnconfirmed: true, label: "雪の場合は休業", note: soup });
  // 食堂 松
  closed(13, "12-27", "01-01");
  // たんぽぽ亭
  plan(16, "12-29", planned);
  closed(16, "12-31", "01-02");
  plan(16, "01-05", planned);
  // 大安食堂
  plan(17, "12-26", planned, "12-27");
  plan(17, "12-28", pending);
  plan(17, "12-29", planned, "01-04");
  closed(17, "01-05", "01-06");
  plan(17, "01-07", planned, "01-11");
  // ラーメンSHOPくるくる軒
  closed(18, "01-01", "01-02");
  // いそべ食堂
  plan(20, "12-26", pending, "12-29");
  closed(20, "12-30", "01-03");
  plan(20, "01-04", pending, "01-11");
  // 櫻井食堂
  plan(22, "12-31", { hours: "08:00-15:00" });
  plan(22, "01-01", { hours: "10:00-15:00" });
  // 食堂なまえ
  plan(23, "12-26", pending, "01-11");
  // 大喜
  closed(24, "01-01");
  // すがい食堂
  plan(25, "12-29", planned);
  closed(25, "12-31", "01-01");
  plan(25, "01-05", planned);
  plan(25, "01-07", pending, "01-08");
  // 老舗 上海
  closed(26, "12-31", "01-04");
  // すがい食堂バイパス店
  closed(27, "01-01");
  // あじ庵食堂
  plan(28, "12-26", { hours: "07:00-15:00" }, "12-27");
  plan(28, "12-29", { hours: "10:00-15:00,18:00-20:30" });
  plan(28, "12-30", { hours: "07:00-15:00" }, "12-31");
  closed(28, "01-01");
  plan(28, "01-02", { hours: "07:00-15:00" }, "01-05");
  closed(28, "01-06");
  plan(28, "01-07", { hours: "10:00-15:00,18:00-20:30" }, "01-08");
  plan(28, "01-09", { hours: "07:00-15:00" }, "01-11");
  // 農家レストラン 塩川屋
  plan(29, "12-30", { hours: "08:00-14:00", note: soup + "。" + usualCloseNote }, "01-03");
  plan(29, "01-10", { hours: "08:00-14:00", note: soup + "。" + usualCloseNote }, "01-11");
  // 備考「1/12は10時開店、1/13は休業」。
  plan(29, "01-12", { hours: "10:00-14:00", note: soup + "。" + usualCloseNote });
  closed(29, "01-13");
  // 麺や玄
  closed(30, "01-01", "01-02");
  // 中華そば 橙
  plan(31, "12-30", planned);
  closed(31, "12-31", "01-01");
  // 葵飯店
  plan(33, "12-30", planned);
  plan(33, "01-06", planned);
  // 食堂いとう
  plan(35, "12-29", pending);
  closed(35, "12-30", "01-03");
  // 食堂 ぽんぽこ
  plan(67, "12-29", planned);
  closed(67, "12-31", "01-01");
  // はせ川
  closed(64, "12-31", "01-01");
  plan(64, "01-06", planned);
  // 大三元
  plan(15, "12-26", { ...planned, note: "臨時休業の場合あり" }, "12-31");
  closed(15, "01-01");
  plan(15, "01-02", { ...planned, note: "臨時休業の場合あり" }, "01-03");
  closed(15, "01-04");
  plan(15, "01-05", { ...planned, note: "臨時休業の場合あり" }, "01-07");
  closed(15, "01-08");
  plan(15, "01-09", { ...planned, note: "臨時休業の場合あり" }, "01-11");
  // ラーメンうめ八
  plan(37, "12-31", { hours: "07:00-14:00", note: "早めに営業終了の案内あり。14:00は通常の閉店時刻" });
  closed(37, "01-01", "01-04");
  // きくすい
  plan(41, "12-30", planned);
  closed(41, "12-31", "01-01");
  // とりそばにこみ和
  closed(52, "12-31", "01-03");
  // 香福。1月の開店時刻は協会表。12/27の現地確認済みの時間帯は維持。
  plan(45, "01-02", { hours: "08:00-14:00", note: soup + "。" + usualCloseNote }, "01-03");
  plan(45, "01-10", { hours: "08:00-14:00", note: soup + "。" + usualCloseNote }, "01-11");
  // ちよもと
  plan(50, "12-26", planned);
  closed(50, "12-27");
  plan(50, "12-28", planned, "12-29");
  closed(50, "12-30", "01-03");
  plan(50, "01-04", planned, "01-07");
  plan(50, "01-08", pending, "01-09");
  closed(50, "01-10");
  plan(50, "01-11", planned);
  // ウリナム食堂
  closed(38, "12-30", "01-01");
  // ラーメン酒場 ばってん
  plan(56, "12-28", planned);
  plan(56, "01-11", planned);
  // けいこのぎょうざや
  plan(44, "12-26", planned, "12-30");
  closed(44, "12-31", "01-02");
  plan(44, "01-03", planned, "01-09");
  closed(44, "01-10");
  plan(44, "01-11", planned);
  // 喜多方ラーメン 心美
  plan(46, "01-02", pending);
  // 満喜（1/11は祝日でも定休）
  closed(61, "12-31", "01-01");
  plan(61, "01-02", pending, "01-03");
  plan(61, "01-04", planned);
  // さくら亭
  plan(72, "12-31", planned);
  closed(72, "01-01");
  // まつり亭。14:30閉店は協会表、10:30開店は店舗への直接確認（12月29日）。
  const matsuritei = {
    hours: "10:30-14:30", checkedOn: "2026-12-29",
    sourceName: "お店に直接確認（開店時刻）・喜多方観光物産協会（12月23日更新）",
  };
  plan(74, "12-31", matsuritei);
  closed(74, "01-01");
  plan(74, "01-02", matsuritei, "01-06");
  // 天高盛
  const tenkomori = { hours: [{ range: "10:00-13:30", lastOrder: "13:00", approximate: true }] };
  plan(73, "12-26", tenkomori, "12-28");
  closed(73, "12-29", "01-02");
  plan(73, "01-03", tenkomori, "01-04");
  plan(73, "01-07", tenkomori, "01-11");
  // 喜多方ラーメン専門店 喜鈴 喜多方店
  plan(43, "12-30", { hours: "10:00-16:00" });
  closed(43, "12-31", "01-01");
  // 純手揉み中華 れん
  closed(63, "12-31", "01-01");
  closed(63, "01-04", "01-07");
  // 道の駅喜多の郷 ふるさと亭
  // 運営会社の飲食施設の発表を優先。協会表の投稿を運営会社の出典として表示しない。
  const furusato = {
    checkedOn: "2026-12-25", sourceName: "喜多方市ふるさと振興（12月18日発表）",
    sourceUrl: undefined,
  };
  plan(65, "12-30", {
    ...furusato, sourceName: "喜多方市ふるさと振興・喜多方観光物産協会（L.O.）",
    hours: [{ range: "09:00-15:00", lastOrder: "14:30" }],
    note: "施設は9時開店。協会の案内は10時から。ラーメン提供開始は要確認",
  });
  closed(65, "12-31", "01-01", furusato);
  plan(65, "01-02", { ...furusato, hours: "09:00-18:00", note: "ラーメン提供開始は要確認" }, "01-03");
  // ひとつぶの麦
  closed(59, "12-28", "01-01");
  // 道頓堀
  plan(51, "12-26", planned, "12-30");
  closed(51, "12-31", "01-01");
  plan(51, "01-02", planned, "01-11");
  // 信喜亭
  closed(69, "12-30", "01-03");
  // とんかつ栄
  const sakaeLunch = {
    hours: "11:00-14:30", checkedOn: "2026-12-25", sourceName: "とんかつ栄 公式Instagram",
    sourceUrl: "https://www.instagram.com/p/Dg2zikvT0vK/", note: "昼のみ営業",
  };
  plan(53, "12-27", sakaeLunch);
  plan(53, "12-29", { ...sakaeLunch, note: "夜は予約制" }, "01-02");
  plan(53, "01-03", sakaeLunch);
  closed(53, "01-04", "01-07");
  // うえんで 喜多方店
  plan(36, "12-26", { opensAt: "07:30", closeUnconfirmed: true }, "12-30");
  closed(36, "12-31", "01-02");
  plan(36, "01-03", { hours: "07:30-15:00", note: usualCloseNote });
  plan(36, "01-04", { hours: "09:00-15:00", note: usualCloseNote });
  plan(36, "01-06", { hours: "09:00-15:00", note: usualCloseNote }, "01-11");
  // ごはんやカフェ おぐみ屋
  closed(78, "12-30", "01-03");
  closed(78, "01-06", "01-07");
  // アタミ食堂
  plan(79, "12-26", pending);
  closed(79, "01-01", "01-04");
  // 丸市食堂
  plan(80, "12-30", pending);
  closed(80, "12-31", "01-04");
  plan(80, "01-05", pending);
  closed(80, "01-10");
  // みさお食堂
  plan(82, "12-28", pending);
  closed(82, "12-31", "01-04");
  plan(82, "01-05", pending, "01-11");
  // 若竹
  closed(83, "12-31", "01-05");
  // 味処こまち
  plan(91, "12-30", planned);
  closed(91, "01-01");
  closed(91, "01-04", "01-06");
  // 吉田屋
  plan(90, "12-26", { ...partial, reservationRequired: true, note: "夜は要事前予約" }, "12-30");
  closed(90, "12-31", "01-03");
  plan(90, "01-04", { ...partial, reservationRequired: true, note: "夜は要事前予約" }, "01-11");

  // 福島屋。1/2から営業との告知で時間の案内はないため、普段の営業時間と定休日（水曜）に戻す。
  const fukushimaya = { checkedOn: "2027-01-01", sourceName: "福島屋 公式X（12月31日投稿）", sourceUrl: undefined };
  plan(7, "12-26", unverifiedSchedule, "12-31");
  closed(7, "01-01", "01-01", fukushimaya);
  plan(7, "01-02", { ...planned, ...fukushimaya });

  // せせらぎ食堂・喜多屋。1月1日に現地で確認。
  const onSite = { checkedOn: "2027-01-01", sourceName: "現地確認（1月1日）", sourceUrl: undefined };
  plan(49, "12-26", unverifiedSchedule, "12-31");
  closed(49, "01-01", "01-02", onSite);
  plan(49, "01-03", unverifiedSchedule, "01-11");
  // 喜多屋は「4日から営業」で時間の案内はないため、普段の営業時間とする。6日は通常の定休日（水曜）。
  plan(42, "12-26", unverifiedSchedule, "12-31");
  closed(42, "01-01", "01-03", onSite);
  const kitaya = { ...planned, ...onSite, note: "スープなくなり次第終了" };
  plan(42, "01-04", kitaya, "01-05");
  plan(42, "01-07", kitaya, "01-11");

  // 年末年始の予定を確認できていない11店。推測で営業中と案内せず、確認できた店から個別の予定に置き換える。
  for (const id of [
    47, // 台湾料理 広源
    57, // RAMEN SHOKUDO! ばぶるす
    68, // そば処 うちうみ
    76, // 大森食堂
    81, // 丸萬食堂
    84, // 御食事処 丸市
    86, // じんべい
    87, // ほがらか食堂
    88, // 山都そば処 萬長
    89, // 食堂たんぽぽ
    95, // カラオケレストラン グー喜多方店
  ]) plan(id, "12-26", unverifiedSchedule, "01-11");

  // 中華 栄豊。3月頃までとの案内で、開始日と再開日は指定されていない。
  shopClosures[39] = [{
    type: "winter", label: "冬期休業（3月頃まで）", startDate: null, endDate: null,
    announcedOn: "2026-12-24", ...newYearSource,
  }];
}
registerNewYearCalendar();

// 成人の日も協会の休印と通常定休日が一致。祝日の一般則より優先し、特別休業には載せない。
const closedOnComingOfAgeDay = new Set([8, 61, 62]);

// 協会表または店舗公式で元日〜3日が全て営業の店。雪の場合・時刻変更・予約条件は個別予定に従う。
const openFirstThreeDays = new Set([10, 11, 17, 21, 22, 29, 33, 53, 56, 62, 70, 71, 92, 93, 94]);
function hasNewYearGuide(id) {
  return openFirstThreeDays.has(id) || id === 46 || id === 49;
}
function newYearGuide(id, day) {
  if (day < "2026-12-24" || day > "2027-01-11") return "";
  if (id === 49) return "1/1・1/2は休み（現地確認）。1/3以降は未確認です。";
  const notes = [];
  if (id === 21) notes.push("年末年始も通常営業（通常定休日を除く）。12/30〜1/11は限定メニュー。");
  if (day <= "2027-01-03" && openFirstThreeDays.has(id)) {
    notes.push(id === 11 ? "三が日営業予定（元日は雪の場合休業）" :
      id === 53 ? "三が日も昼営業予定（1/1・2の夜は予約制）" : "元日を含む三が日営業予定");
  }
  if (id === 46 && day <= "2027-01-01") notes.push("元日営業予定。1/2は未定です。");
  return notes.join(" ");
}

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
