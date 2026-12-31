// 営業時間を確認できていない店と日付を一覧にする。知らせるだけで、公開は止めない。
// 使い方：node hours-report.cjs [開始日 YYYY-MM-DD]（省略時は日本時間の今日）。開始日から60日先まで調べる。
const { boot } = require('./verify.cjs');

const daysAhead = 60;
// 国民の祝日と振替休日。次の年の分が決まったら追加する。
const holidays = {
  2026: ['11-03', '11-23'],
  2027: ['01-01', '01-11', '02-11', '02-23', '03-21', '03-22', '04-29', '05-03', '05-04', '05-05',
    '07-19', '08-11', '09-20', '09-23', '10-11', '11-03', '11-23'],
};

function addDays(day, count) {
  return new Date(Date.parse(day + 'T00:00:00Z') + count * 86400000).toISOString().slice(0, 10);
}

// 連続する日を「2027年1月2日〜3日」のようにまとめる。間が定休日だけなら続けて書き、最後に添える。
function formatDays(days, regularHolidays = new Set()) {
  const ranges = [];
  let skipped = false;
  for (const day of days) {
    const last = ranges.at(-1);
    let next = last && addDays(last[1], 1);
    while (next < day && regularHolidays.has(next)) next = addDays(next, 1);
    if (next === day) {
      skipped ||= addDays(last[1], 1) !== day;
      last[1] = day;
    } else ranges.push([day, day]);
  }
  const text = ranges.map(([from, to]) => {
    const [y, m, d] = from.split('-').map(Number);
    const [toY, toM, toD] = to.split('-').map(Number);
    const start = `${y}年${m}月${d}日`;
    if (from === to) return start;
    return start + '〜' + (toY !== y ? `${toY}年` : '') + (toY !== y || toM !== m ? `${toM}月` : '') + `${toD}日`;
  }).join('、');
  return text + (skipped ? '（定休日を除く）' : '');
}

async function report(startDay) {
  const lastDay = addDays(startDay, daysAhead);
  for (const year of new Set([startDay.slice(0, 4), lastDay.slice(0, 4)])) {
    if (!holidays[year]) throw new Error(year + '年の祝日が hours-report.cjs に登録されていません');
  }
  const { run } = await boot({ now: startDay + 'T12:00:00+09:00' });
  const dates = Object.entries(holidays).flatMap(([year, days]) => days.map(day => year + '-' + day));
  run(`holidayDates.splice(0, holidayDates.length, ...${JSON.stringify(dates)})`);
  const { shopData, shopClosureOn, getShopSpecialOpening, scheduleForDate } =
    run('({ shopData, shopClosureOn, getShopSpecialOpening, scheduleForDate })');
  const lines = [];
  for (const shop of shopData) {
    const found = new Map();
    const regularHolidays = new Set();
    for (let i = 0; i <= daysAhead; i++) {
      const day = addDays(startDay, i);
      if (shopClosureOn(shop.id, day)) continue;
      const opening = getShopSpecialOpening(shop.id, day);
      let problem = null;
      if (opening) {
        if (opening.scheduleUnconfirmed) continue; // 営業するかどうかが未定の日は対象外
        if (opening.opensAt) problem = `${opening.opensAt}開店の予定ですが、閉店時刻は確認できておりません`;
        else if (opening.hoursUnconfirmed) problem = '営業予定ですが、営業時間は確認できておりません';
      } else {
        const { label } = scheduleForDate(shop, new Date(day + 'T00:00:00Z'), true);
        if (label === '定休日') regularHolidays.add(day);
        if (label === '営業時間不明') problem = '営業時間は確認できておりません';
      }
      if (!problem) continue;
      if (!found.has(problem)) found.set(problem, []);
      found.get(problem).push(day);
    }
    for (const [problem, days] of found) lines.push(`【お知らせ】${shop.name}：${formatDays(days, regularHolidays)} ${problem}`);
  }
  return { lines, lastDay };
}

if (require.main === module) {
  const startDay = process.argv[2] ?? new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDay) || Number.isNaN(Date.parse(startDay))) {
    console.error('開始日は YYYY-MM-DD の形で指定してください');
    process.exit(1);
  }
  report(startDay).then(({ lines, lastDay }) => {
    console.log(`営業時間を確認できていない店（${formatDays([startDay])}〜${formatDays([lastDay])}）`);
    console.log(lines.length ? lines.join('\n') : '確認できていない店はありません。');
  }).catch(error => { console.error('調べられませんでした：' + error.message); process.exitCode = 1; });
}

module.exports = { report, formatDays };
