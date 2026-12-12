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
    ['2027-01-03T12:00:00', 'possible', '営業時間内'],
    ['2027-01-04T12:00:00', 'possible', '営業時間内'],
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
  for (const day of ['2026-12-30', '2026-12-31']) {
    const opening = 'getShopSpecialOpening(14,' + JSON.stringify(day) + ')';
    equal(run(opening + '.sourceName'), '店頭カレンダー（現地確認）', day + ' storefront source');
    equal(run(opening + '.checkedOn'), '2026-12-12', day + ' storefront checked date');
    equal(run(opening + '.sourceUrl'), undefined, day + ' storefront source has no link');
  }
  equal(run('getShopSpecialOpening(14,"2027-02-11").sourceUrl'), bannaiSource, 'February opening source');
  equal(run('getShopSpecialOpening(14,"2027-02-11").checkedOn'), '2026-12-04', 'February opening checked date');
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
  for (const index of [0, 1]) {
    const notice = 'bannaiCard.scheduleNotice.children[0].children[' + index + ']';
    equal(run(notice + '.querySelector(".shop-notice-source").textContent'),
      '特別営業・休業情報の確認日：2026年12月12日。情報源：店頭カレンダー（現地確認）', 'Bannai storefront source on opening row');
  }
  const bannaiClosureRow = 'bannaiCard.scheduleNotice.children[0].children[2].querySelector(".shop-notice-source")';
  equal(run(bannaiClosureRow + '.textContent'), '特別営業・休業情報の確認日：2026年12月4日', 'Bannai closure keeps earlier checked date');
  equal(run(bannaiClosureRow + '.children[0].href'), bannaiSource, 'Bannai closure keeps official source link');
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
  const homareApp = await boot({ now: '2026-12-01T12:00:00+09:00', stored: '[2,75]', timers: true });
  const { run: homareRun, get: getHomareElement, setNow: setHomareNow } = homareApp;
  const homareMarkers = [];
  const visibleMarkers = new Set();
  const markerLayer = {
    addTo() { return this; },
    clearLayers() { visibleMarkers.clear(); },
  };
  homareApp.sandbox.L = {
    map: () => ({ setView() { return this; }, invalidateSize() {} }),
    tileLayer: () => ({ on() {}, addTo() {} }),
    layerGroup: () => markerLayer,
    marker() {
      const marker = {
        bindPopup(content) { this.popup = content; },
        setOpacity() {},
        addTo() { visibleMarkers.add(this); },
      };
      homareMarkers.push(marker);
      return marker;
    },
  };
  homareRun(require('node:fs').readFileSync(require('node:path').join(__dirname, 'map-view.js'), 'utf8'));
  getHomareElement('view-map').click();
  homareApp.runTimers();
  const homareMarker = homareMarkers.find(marker => marker.popup.children[0].textContent === 'ほまれ食堂');
  equal(Boolean(homareMarker), true, 'Homare has an existing map marker');
  const mapStatus = homareMarker.popup.children[2];
  homareRun(`const homare = shopData.find(shop => shop.id === 75);
    const homareCard = shopCards.find(entry => entry.shop.id === 75);
    const homareNoticeText = element => [element.textContent, ...element.children.flatMap(homareNoticeText)];
    const homareNotices = () => upcomingShopNotices(homare.id, japanScheduleClock(new Date()));
    const homareTimedStatus = () => diagnosisShopStatus(homare, new Date(), true);
    const homareRecommendation = day => {
      visitTiming = "later-dated";
      laterVisitDay = day;
      laterVisitSlot = "lunch";
      diagnosisPurpose = "quick";
      shopData.filter(shop => shop.id !== 75).forEach(shop => shownDiagnosisShops.add(shop.id));
      return pickRecommendedRamenShop()?.id;
    };`);
  equal(homareRun('homare.hours'), '10:30-16:00', 'Homare ordinary hours retained');
  equal(homareRun('homare.closedDays.join(",")'), '3', 'Homare weekly closure retained');

  const closedDays = [
    '2026-12-02', '2026-12-08', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-31',
    '2027-01-01', '2027-01-02', '2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27',
  ];
  const announcedOpenDays = ['2026-12-30', '2027-01-03'];
  const homareOpeningLabel = '営業予定（営業時間未確認）';
  const updateHomare = (time) => {
    setHomareNow(time + '+09:00');
    homareRun('refreshHours()');
  };
  for (let day = new Date('2026-12-01'); day <= new Date('2027-01-31'); day.setUTCDate(day.getUTCDate() + 1)) {
    const key = day.toISOString().slice(0, 10);
    equal(homareRun(`Boolean(shopClosureOn(75, "${key}"))`), closedDays.includes(key), key + ' exact closure coverage');
  }
  equal(homareRun('Object.keys(shopSpecialOpenings[75]).join(",")'), announcedOpenDays.join(','), 'two exact opening dates');
  equal(homareRun('homareNotices().length'), 12, 'all planned notices, including one three-day closure');
  equal(homareRun('homareNoticeText(homareCard.scheduleNotice).filter(text => text === "営業予定（営業時間未確認）").length'),
    2, 'both opening notices have the exact wording');
  equal(homareRun('homareNoticeText(homareCard.scheduleNotice).includes("2026年12月31日〜2027年1月2日")'),
    true, 'cross-year closure displays both dates');
  const homareSource = homareRun('homareCard.scheduleNotice.querySelector(".shop-notice-source")');
  equal(homareSource.textContent, '特別営業・休業情報の確認日：2026年12月7日。情報源：店内掲示の営業予定表', 'on-site verification source and date');
  equal(homareSource.children.length, 0, 'on-site source does not render a link');
  equal(homareRun('homareNotices().every(entry => entry.checkedOn === "2026-12-07" && entry.sourceName === "店内掲示の営業予定表" && !entry.sourceUrl)'),
    true, 'all Homare entries share the public source metadata');

  for (const day of closedDays) {
    updateHomare(day + 'T12:00:00');
    equal(homareRun('homareCard.status.textContent'), '休業', day + ' card closure');
    equal(homareRun('homareTimedStatus().status'), 'closed', day + ' diagnosis closure');
    equal(mapStatus.textContent, '休業', day + ' map popup closure');
    equal(visibleMarkers.has(homareMarker), true, day + ' marker visible without open filter');
    getHomareElement('filter-open').click();
    equal(homareRun('homareCard.card.hidden'), true, day + ' closed card excluded');
    equal(visibleMarkers.has(homareMarker), false, day + ' closed marker excluded');
    getHomareElement('filter-all').click();
  }

  for (const day of announcedOpenDays) {
    equal(homareRun(`Object.keys(getShopSpecialOpening(75, "${day}")).sort().join(",")`),
      'checkedOn,hoursUnconfirmed,sourceName', day + ' opening has no registered times');
    for (const time of ['00:00:00', '10:30:00', '12:00:00', '16:00:00', '23:59:59.999']) {
      updateHomare(day + 'T' + time);
      equal(homareRun('homareCard.status.dataset.state'), 'unknown', day + ' ' + time + ' timed state unknown');
      equal(homareRun('homareCard.status.textContent'), homareOpeningLabel, day + ' ' + time + ' card status');
      equal(homareRun('homareCard.hours.textContent'), homareOpeningLabel, day + ' ' + time + ' card hours');
      equal(homareRun('homareTimedStatus().status'), 'unknown', day + ' ' + time + ' diagnosis state');
      equal(homareRun('diagnosisOpeningMessage(homareTimedStatus(), new Date())'),
        homareOpeningLabel, day + ' ' + time + ' diagnosis wording');
      equal(homareRun('diagnosisHoursDetails(homare, new Date(), homareTimedStatus())[1]'),
        homareOpeningLabel, day + ' ' + time + ' diagnosis details');
      equal(mapStatus.hidden, false, day + ' ' + time + ' map popup displays status');
      equal(mapStatus.textContent, homareOpeningLabel, day + ' ' + time + ' map popup wording');
      equal(homareRun(`homareNotices().some(entry => entry.startDate === "${day}" && entry.hoursUnconfirmed)`),
        true, day + ' ' + time + ' notice remains visible');
      getHomareElement('filter-open').click();
      equal(homareRun('homareCard.card.hidden'), true, day + ' ' + time + ' open filter excludes card');
      equal(visibleMarkers.has(homareMarker), false, day + ' ' + time + ' open filter excludes marker');
      getHomareElement('filter-all').click();
      equal(visibleMarkers.has(homareMarker), true, day + ' ' + time + ' marker returns');
    }
    equal(homareRun('shopHoursStatus(homare, new Date(), false).status'), 'possible', day + ' day-only opening plan');
    equal(homareRun('shopHoursStatus(homare, new Date(), false).label'), homareOpeningLabel, day + ' day-only wording');
    equal(homareRun(`homareRecommendation("${day}")`), undefined, day + ' no time-specific automatic recommendation');
  }

  for (const [instant, expiredDay, nextStatus] of [
    ['2026-12-31T00:00:00', '2026-12-30', '休業'],
    ['2027-01-03T00:00:00', '2026-12-31', homareOpeningLabel],
    ['2027-01-04T00:00:00', '2027-01-03', '営業時間外'],
  ]) {
    updateHomare(instant);
    equal(homareRun(`homareNotices().some(entry => entry.startDate === "${expiredDay}")`), false, instant + ' ended notice expires at JST midnight');
    equal(homareRun('homareCard.status.textContent'), nextStatus, instant + ' next day status');
  }

  for (const [instant, label, showInOpenFilter] of [
    ['2026-12-29T23:59:59.999', '営業時間外', false],
    ['2027-01-27T23:59:59.999', '休業', false],
    ['2027-01-28T00:00:00', '営業時間外', false],
    ['2027-01-28T10:29:59.999', '営業時間外', false],
    ['2027-01-28T10:30:00', '営業時間内', true],
    ['2027-01-28T15:59:59.999', '営業時間内', true],
    ['2027-01-28T16:00:00', '営業時間外', false],
    ['2027-02-03T12:00:00', '定休日', false],
  ]) {
    updateHomare(instant);
    equal(homareRun('homareCard.status.textContent'), label, instant + ' surrounding date and regular schedule');
    equal(homareRun('homareTimedStatus().label'), label, instant + ' diagnosis agrees with regular schedule');
    getHomareElement('filter-open').click();
    equal(visibleMarkers.has(homareMarker), showInOpenFilter, instant + ' map open filter agrees');
    equal(homareRun('homareCard.card.hidden'), !showInOpenFilter, instant + ' card open filter agrees');
    getHomareElement('filter-all').click();
  }
  equal(homareRun('homareCard.scheduleNotice.parentElement.hidden'), true, 'notice block hides after final day');
  equal(mapStatus.hidden, true, 'map popup hides schedule override after final day');
  equal(homareRun('homareRecommendation("2027-02-04")'), 75, 'normal timed recommendation resumes');
  equal(homareApp.storage.get('kitakata-ramen-visited-v1'), '[2,75]', 'existing visit record retained');
  homareRun('homareCard.card.querySelector(".visit-button").click()');
  equal(homareApp.storage.get('kitakata-ramen-visited-v1'), '[2]', 'Homare visit can be removed');
  homareRun('homareCard.card.querySelector(".visit-button").click()');
  equal(homareApp.storage.get('kitakata-ramen-visited-v1'), '[2,75]', 'Homare visit can be saved again');

  outage.run('const homare = shopData.find(shop => shop.id === 75);');
  for (const [day, state, label] of [
    ['2026-12-30', 'unknown', homareOpeningLabel],
    ['2027-01-01', 'closed', '休業'],
    ['2027-01-03', 'unknown', homareOpeningLabel],
  ]) {
    outage.setNow(day + 'T12:00:00+09:00');
    equal(outage.run('shopHoursStatus(homare, new Date()).status'), state, day + ' known plan independent of holiday API');
    equal(outage.run('shopHoursStatus(homare, new Date()).label'), label, day + ' correct status label during holiday API outage');
  }

  console.log('PASS ' + checks + ' special opening and closure checks');
})().catch(error => { console.error(error); process.exitCode = 1; });
