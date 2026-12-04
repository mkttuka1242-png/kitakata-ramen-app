const assert = require('node:assert/strict');
const { boot } = require('./verify.cjs');

const source = 'https://ippei-kitakata.com/news/年末年始のお知らせ-3/';
let checks = 0;
function equal(actual, expected, label) {
  assert.equal(actual, expected, label);
  checks++;
}

(async () => {
  const app = await boot({ now: '2026-12-29T12:00:00+09:00' });
  const { run, get, setNow, storage } = app;
  run('const ippei = shopData.find(shop=>shop.id===2); const card=shopCards.find(entry=>entry.shop.id===2);');
  equal(run('ippei.hours'), '07:00-16:00', 'ordinary hours retained');
  equal(run('ippei.closedDays.join(",")'), '3', 'weekly closure retained');
  equal(run('shopData.length'), 95, '95 shops');
  get('filter-open').click();
  for (const [time, state, label] of [
    ['2026-12-29T15:59:00', 'possible', '営業時間内'],
    ['2026-12-29T23:59:59.999', 'closed', '営業時間外'],
    ['2026-12-30T00:00:00', 'closed', '年末年始休業'],
    ['2026-12-30T07:00:00', 'closed', '年末年始休業'],
    ['2026-12-31T12:00:00', 'closed', '年末年始休業'],
    ['2027-01-01T07:00:00', 'closed', '年末年始休業'],
    ['2027-01-01T23:59:59.999', 'closed', '年末年始休業'],
    ['2027-01-02T00:00:00', 'closed', '営業時間外'],
    ['2027-01-02T06:59:59.999', 'closed', '営業時間外'],
    ['2027-01-02T07:00:00', 'possible', '開店予定'],
    ['2027-01-02T07:00:59.999', 'possible', '開店予定'],
    ['2027-01-02T07:01:00', 'unknown', '閉店時刻未定'],
    ['2027-01-02T12:00:00', 'unknown', '閉店時刻未定'],
    ['2027-01-02T16:00:00', 'unknown', '閉店時刻未定'],
    ['2027-01-03T07:00:00', 'possible', '営業時間内'],
    ['2027-01-03T16:00:00', 'closed', '営業時間外'],
    ['2027-01-06T07:00:00', 'closed', '定休日'],
  ]) {
    setNow(time + '+09:00');
    run('refreshHours()');
    equal(run('card.status.dataset.state'), state, time + ' listing status');
    equal(run('card.status.textContent'), label, time + ' listing label');
    equal(run('card.card.hidden'), state !== 'possible', time + ' open filter');
    equal(run('diagnosisShopStatus(ippei,new Date(),true).status'), state, time + ' diagnosis status');
    equal(run('isOpenNow(ippei)'), state === 'possible', time + ' common open check');
  }
  setNow('2027-01-02T07:00:00+09:00');
  run('refreshHours()');
  equal(run('card.hours.textContent'), '07:00から（スープなくなり次第終了）', 'listing shows announcement without invented closing time');
  equal(run('diagnosisShopStatus(ippei,new Date(),false).label'), '営業時間：07:00から（スープなくなり次第終了）', 'date-only guidance');
  equal(run('diagnosisHoursDetails(ippei,new Date(),diagnosisShopStatus(ippei,new Date(),true))[1]'),
    '07:00から（スープなくなり次第終了）','diagnosis shows actual reopening terms');
  equal(run('getShopSpecialOpening(2,"2027-01-02").sourceUrl'), source, 'opening source');
  equal(run('getShopSpecialOpening(2,"2027-01-02").checkedOn'), '2026-12-04', 'opening checked date');
  equal(run('shopClosureOn(2,"2027-01-01").sourceUrl'), source, 'closure source');
  equal(run('shopClosureOn(2,"2027-01-01").checkedOn'), '2026-12-04', 'closure checked date');
  equal(storage.get('kitakata-ramen-visited-v1'), '[2]', 'visit record preserved');
  run('const bannai = shopData.find(shop=>shop.id===14); const bannaiCard=shopCards.find(entry=>entry.shop.id===14);');
  run('holidayDates.push("2027-02-11","2027-04-29","2027-05-05"); visitTiming="now"; diagnosisPurpose="bannai";');
  equal(run('bannai.hours'), '07:00-18:00', 'Bannai ordinary hours retained');
  equal(run('bannai.closedDays.join(",")'), '3,4', 'Bannai weekly closure retained');
  for (const [time, state, label] of [
    ['2026-12-30T06:59:59.999', 'closed', '営業時間外'],
    ['2026-12-30T07:00:00', 'possible', '営業時間内'],
    ['2026-12-30T17:59:59.999', 'possible', '営業時間内'],
    ['2026-12-30T18:00:00', 'closed', '営業時間外'],
    ['2026-12-31T07:00:00', 'possible', '営業時間内'],
    ['2026-12-31T14:59:59.999', 'possible', '営業時間内'],
    ['2026-12-31T15:00:00', 'closed', '営業時間外'],
    ['2027-01-01T07:00:00', 'closed', '年末年始休業'],
    ['2027-01-01T17:59:59.999', 'closed', '年末年始休業'],
    ['2027-01-02T07:00:00', 'possible', '営業時間内'],
    ['2027-02-10T12:00:00', 'closed', '定休日'],
    ['2027-02-11T07:00:00', 'possible', '営業時間内'],
    ['2027-02-11T18:00:00', 'closed', '営業時間外'],
    ['2027-04-29T12:00:00', 'closed', '特別休業'],
    ['2027-04-30T12:00:00', 'possible', '営業時間内'],
    ['2027-05-05T12:00:00', 'closed', '特別休業'],
  ]) {
    setNow(time + '+09:00');
    run('refreshHours()');
    equal(run('bannaiCard.status.textContent'), label, time + ' Bannai listing status');
    equal(run('bannaiCard.card.hidden'), state !== 'possible', time + ' Bannai open filter');
    equal(run('diagnosisShopStatus(bannai,new Date(),true).status'), state, time + ' Bannai diagnosis status');
    equal(run('pickRecommendedRamenShop().diagnosisClosed'), state === 'closed', time + ' Bannai requested result');
  }
  setNow('2026-12-31T12:00:00+09:00');
  run('refreshHours(); showDiagnosisResult(pickRecommendedRamenShop());');
  equal(run('bannaiCard.hours.textContent'), '07:00〜15:00', 'Bannai listing shows shortened hours');
  equal(run('diagnosisHoursDetails(bannai,new Date(),diagnosisShopStatus(bannai,new Date(),true))[1]'),
    '07:00〜15:00', 'Bannai diagnosis shows shortened hours');
  const bannaiSource = 'https://bannaisyokudou.jp/calander/';
  for (const day of ['2026-12-30', '2026-12-31', '2027-02-11']) {
    equal(run('getShopSpecialOpening(14,' + JSON.stringify(day) + ').sourceUrl'), bannaiSource, day + ' opening source');
    equal(run('getShopSpecialOpening(14,' + JSON.stringify(day) + ').checkedOn'), '2026-12-04', day + ' opening checked date');
  }
  for (const day of ['2027-01-01', '2027-04-29', '2027-05-05']) {
    equal(run('shopClosureOn(14,' + JSON.stringify(day) + ').sourceUrl'), bannaiSource, day + ' closure source');
    equal(run('shopClosureOn(14,' + JSON.stringify(day) + ').checkedOn'), '2026-12-04', day + ' closure checked date');
  }


  setNow('2026-12-04T12:00:00+09:00');
  run('refreshHours(); const noticeText=(element)=>[element.textContent,...element.children.flatMap(noticeText)];');
  equal(run('card.scheduleNotice.parentElement.hidden'), false, 'Ippei card shows upcoming schedule');
  equal(run('card.scheduleNotice.parentElement.children[0].textContent'), '特別営業・休業のお知らせ', 'notice heading');
  equal(run('noticeText(card.scheduleNotice).includes("2026年12月30日〜2027年1月1日")'), true, 'cross-year closure shows both years');
  equal(run('noticeText(card.scheduleNotice).includes("07:00から営業")'), true, 'opening time retained');
  equal(run('noticeText(card.scheduleNotice).includes("スープなくなり次第終了")'), true, 'unknown closing time is not filled in');
  equal(run('noticeText(card.scheduleNotice).includes("特別営業・休業情報の確認日：2026年12月4日")'), true, 'verification date is scoped to schedule');
  equal(run('card.scheduleNotice.querySelector(".shop-notice-source").children[0].href'), source, 'Ippei official source link');
  equal(run('Boolean(card.laterNotices)'), false, 'two entries need no foldout');
  equal(run('bannaiCard.scheduleNotice.children[0].children.length'), 3, 'Bannai shows earliest three entries without interaction');
  equal(run('bannaiCard.laterNotices.open'), false, 'later dates start collapsed');
  equal(run('bannaiCard.laterNotices.children[1].children.length'), 3, 'Bannai remaining three entries are expandable');
  equal(run('noticeText(bannaiCard.laterNotices).includes("2027年5月5日")'), true, 'latest holiday in foldout');
  equal(run('bannaiCard.scheduleNotice.querySelector(".shop-notice-source").children[0].href'), bannaiSource, 'Bannai official source link');
  equal(run('shopCards.find(item=>item.shop.id===1).scheduleNotice'), null, 'unaffected card has no notice');
  run('bannaiCard.laterNotices.open=true; const foldout=bannaiCard.laterNotices; refreshHours();');
  equal(run('foldout===bannaiCard.laterNotices && foldout.open'), true, 'routine refresh preserves open details');

  setNow('2026-12-31T14:59:59.999+09:00');
  run('refreshHours()');
  equal(run('noticeText(bannaiCard.scheduleNotice).includes("2026年12月31日")'), true, 'shortened opening remains before closing');
  setNow('2026-12-31T15:00:00+09:00');
  run('refreshHours()');
  equal(run('noticeText(bannaiCard.scheduleNotice).includes("2026年12月31日")'), false, 'shortened opening is removed at closing time');
  equal(run('bannaiCard.laterNotices.open'), true, 'foldout stays open when an entry expires');

  setNow('2027-01-01T23:59:59.999+09:00');
  run('refreshHours()');
  equal(run('noticeText(card.scheduleNotice).includes("2026年12月30日〜2027年1月1日")'), true, 'multi-day closure remains through its last day');
  setNow('2027-01-02T00:00:00+09:00');
  run('refreshHours()');
  equal(run('noticeText(card.scheduleNotice).includes("2026年12月30日〜2027年1月1日")'), false, 'ended closure disappears at JST midnight');
  equal(run('noticeText(card.scheduleNotice).includes("スープなくなり次第終了")'), true, 'undated closing remains visible on the reopening day');
  setNow('2027-01-03T00:00:00+09:00');
  run('refreshHours()');
  equal(run('card.scheduleNotice.parentElement.hidden'), true, 'Ippei block hides after last entry');
  setNow('2027-05-06T00:00:00+09:00');
  run('refreshHours()');
  equal(run('bannaiCard.scheduleNotice.parentElement.hidden'), true, 'Bannai block hides after last entry');
  equal(run('upcomingShopNotices(77,japanScheduleClock(new Date())).some(item=>item.endDate===null)'), true, 'ongoing closure with no end remains visible');

  run('shopSpecialOpenings[102]={"2027-05-06":{hours:"10:00-12:00,18:00-02:00"}};');
  setNow('2027-05-07T01:59:59.999+09:00');
  equal(run('upcomingShopNotices(102,japanScheduleClock(new Date())).length'), 1, 'split hours with midnight carryover remain until final closing');
  setNow('2027-05-07T02:00:00+09:00');
  equal(run('upcomingShopNotices(102,japanScheduleClock(new Date())).length'), 0, 'overnight notice expires at closing');

  const outage = await boot({ fail: true, now: '2027-01-06T09:00:00+09:00' });
  outage.run('const testShop={id:101,hours:"07:00-16:00",closedDays:[3],winterHours:"10:00-13:00"};' +
    'shopSpecialOpenings[101]={"2027-01-06":{hours:"09:00-11:00"},"2027-01-01":{hours:"08:00-09:00"}};');
  for (const [instant, state] of [
    ['2027-01-06T08:59:59.999', 'closed'], ['2027-01-06T09:00:00', 'possible'],
    ['2027-01-06T10:59:59.999', 'possible'], ['2027-01-06T11:00:00', 'closed'],
    ['2027-01-01T08:00:00', 'possible'], ['2027-01-01T09:00:00', 'closed'],
  ]) {
    outage.setNow(instant + '+09:00');
    equal(outage.run('shopHoursStatus(testShop,new Date()).status'), state, instant + ' override independent of regular hours and holiday lookup');
    equal(outage.run('diagnosisShopStatus(testShop,new Date(),true).status'), state, instant + ' diagnosis same priority');
  }
  outage.setNow('2027-01-06T09:00:00+09:00');
  outage.run('shopClosures[101]=[{startDate:"2027-01-06",endDate:"2027-01-06",label:"臨時休業"}];');
  equal(outage.run('shopHoursStatus(testShop,new Date()).label'), '臨時休業', 'closure takes priority over overlapping opening');
  equal(outage.run('diagnosisShopStatus(testShop,new Date(),true).label'), '臨時休業', 'diagnosis also prefers closure');
  console.log('PASS ' + checks + ' special opening and closure checks');
})().catch(error => { console.error(error); process.exitCode = 1; });
