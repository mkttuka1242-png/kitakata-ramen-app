const assert = require('node:assert/strict');
const { boot } = require('./verify.cjs');

const source = 'https://ippei-kitakata.com/news/年末年始のお知らせ-3/';
let checks = 0;
function equal(actual, expected, label) {
  assert.equal(actual, expected, label);
  checks++;
}

// 実行時に読み飛ばされる不正な登録も、公開前には店舗と時間帯を特定して失敗させる。
function validateRegisteredHours(shops, openings, servicePeriods) {
  function validateSlots(slots, path) {
    if (!Array.isArray(slots)) return; // 従来の営業時間文字列は対象外
    assert.ok(slots.length, path + ' 営業時間帯がありません');
    const periods = slots.map((slot, index) => {
      const [period] = servicePeriods([slot]);
      const field = `${path}[${index}]`;
      assert.ok(period, field + ' 営業時間帯が不正です');
      if (Object.hasOwn(slot, 'lastOrder')) {
        assert.ok(period.cutoff > period.start && period.cutoff <= period.close,
          `${field}.lastOrder が不正です（${slot.lastOrder} / ${slot.range}）`);
      }
      if (Object.hasOwn(slot, 'lastEntry')) {
        assert.ok(period.entryCutoff > period.start && period.entryCutoff < period.close,
          field + '.lastEntry は開店後、閉店前の時刻を指定');
        assert.ok(period.cutoff === undefined || period.entryCutoff <= period.cutoff,
          field + '.lastEntry がL.O.より後です');
      }
      return period;
    });
    // 開店順に並べたコピーで、最終枠と翌日の先頭枠も比較する。閉店と次の開店の一致は許可。
    periods.sort((a, b) => a.start - b.start);
    for (const [i, period] of periods.entries()) {
      const next = periods[i + 1] ?? periods[0];
      const nextStart = next.start + (i + 1 === periods.length ? 1440 : 0);
      assert.ok(period.close <= nextStart, `${path} 営業時間帯が重複しています（${period.range} / ${next.range}）`);
    }
  }

  for (const shop of shops) {
    const path = `店舗ID ${shop.id}`;
    if (Object.hasOwn(shop, 'lastWeekdayClosed')) {
      const day = shop.lastWeekdayClosed;
      assert.ok(Number.isInteger(day) && day >= 0 && day <= 6,
        path + '.lastWeekdayClosed は0〜6の整数で指定してください');
    }
    for (const key of ['hours', 'hoursWeekday', 'hoursWeekend', 'winterHours', 'winterHoursWeekday',
      'winterHoursWeekend', 'springToAutumnWeekendHours']) {
      validateSlots(shop[key], path + '.' + key);
    }
    for (const [day, hours] of Object.entries(shop.hoursByDay ?? {})) {
      validateSlots(hours, `${path}.hoursByDay[${day}]`);
    }
    for (const [day, hours] of Object.entries(shop.revisedSchedule?.hoursByDay ?? {})) {
      validateSlots(hours, path + '.revisedSchedule.hoursByDay[' + day + ']');
    }
    for (const [i, period] of (shop.hoursPeriods ?? []).entries()) {
      validateSlots(period.hours, `${path}.hoursPeriods[${i}].hours`);
    }
  }
  for (const [id, days] of Object.entries(openings)) {
    for (const [day, opening] of Object.entries(days)) {
      const path = `店舗ID ${id}.shopSpecialOpenings[${day}]`;
      if (opening.scheduleUnconfirmed) {
        assert.equal(opening.hoursUnconfirmed, true, path + '.hoursUnconfirmed は scheduleUnconfirmed の場合に true が必要です');
        for (const key of ['hours', 'opensAt', 'closesAt', 'lastOrder']) {
          assert.ok(!Object.hasOwn(opening, key), `${path}.${key} は scheduleUnconfirmed と併記できません`);
        }
      }
      for (const key of ['opensAt','closesAt','lastOrder']) {
        if (Object.hasOwn(opening,key)) assert.match(opening[key], /^(?:[01]\d|2[0-3]):[0-5]\d$/, path + '.' + key);
      }
      if (opening.closesAt) {
        assert.ok(opening.hoursUnconfirmed && !opening.hours && !opening.opensAt, path + '.closesAt は閉店のみ確認した場合に指定');
      }
      if (opening.lastOrder) assert.ok(opening.lastOrder <= opening.closesAt, path + '.lastOrder は閉店以前');
      if (opening.closeUnconfirmed) assert.ok(opening.opensAt && !opening.hours, path + '.opensAt が必要');
      validateSlots(opening.hours, path + '.hours');
    }
  }
}

function verifyRegisteredHours(run) {
  const validate = (shops, openings = {}) => validateRegisteredHours(shops, openings, run('servicePeriods'));
  validate(run('shopData'), run('shopSpecialOpenings'));
  checks++;

  const invalid = (shops, openings, error) => {
    assert.throws(() => validate(shops, openings), error);
    checks++;
  };
  for (const lastEntry of ['20:60','09:59','10:00','20:46','21:00']) {
    invalid([{id: 101, hours: [{range:'10:00-21:00',lastEntry,lastOrder:'20:45'}]}], {}, /lastEntry/);
  }
  const pending = { scheduleUnconfirmed: true, hoursUnconfirmed: true };
  const special = opening => ({ 101: { '2027-01-01': opening } });
  for (const opening of [{ scheduleUnconfirmed: true }, { ...pending, hoursUnconfirmed: false },
    { ...pending, hoursUnconfirmed: 'true' }]) {
    invalid([], special(opening), /店舗ID 101\.shopSpecialOpenings\[2027-01-01\]\.hoursUnconfirmed/);
  }
  for (const hours of ['11:00-14:00', [{ range: '11:00-14:00' }]]) {
    invalid([], special({ ...pending, hours }), /店舗ID 101\.shopSpecialOpenings\[2027-01-01\]\.hours /);
  }
  invalid([], special({ ...pending, opensAt: '11:00' }), /店舗ID 101\.shopSpecialOpenings\[2027-01-01\]\.opensAt/);
  invalid([], special({ hoursUnconfirmed:true, closesAt:'14:00', lastOrder:'14:01' }), /lastOrder/);
  invalid([], special({ hoursUnconfirmed:true, closesAt:'14:75' }), /closesAt/);
  invalid([], special({ closeUnconfirmed:true }), /opensAt/);
  for (const lastWeekdayClosed of [-1, 7, 1.5, '0', false, null, undefined, NaN]) {
    invalid([{ id: 101, lastWeekdayClosed }], {}, /店舗ID 101\.lastWeekdayClosed/);
  }
  validate([{ id: 101, lastWeekdayClosed: 0 }, { id: 102, lastWeekdayClosed: 6 }], special(pending));
  checks++;

  for (const lastOrder of ['12:75', '24:00', '10:59', '11:00', '14:01', '', null, 1230]) {
    invalid([{ id: 101, hours: [{ range: '11:00-14:00', lastOrder }] }], {}, /店舗ID 101\.hours\[0\]\.lastOrder/);
  }
  const overlap = [{ range: '13:00-15:00' }, { range: '11:00-14:00', lastOrder: '12:30' }];
  invalid([{ id: 101, hours: overlap }], {}, /hours .*重複/);
  invalid([{ id: 101, hoursByDay: { 2: overlap } }], {}, /hoursByDay\[2\] .*重複/);
  invalid([{ id: 101, hoursPeriods: [{ hours: overlap }] }], {}, /hoursPeriods\[0\]\.hours .*重複/);
  invalid([{ id: 101, winterHoursWeekend: [{ range: '18:00-02:00', lastOrder: '02:01' }] }], {}, /lastOrder/);
  invalid([], { 101: { '2027-01-01': { hours: [{ range: '18:00-02:00' }, { range: '01:00-03:00' }] } } },
    /shopSpecialOpenings\[2027-01-01\]\.hours .*重複/);
  validate([{ id: 101, hours: [{ range: '18:00-02:00', lastOrder: '01:30' }, { range: '02:00-04:00' }] }]);
  checks++;

  const regular = run('raimuHoursSource');
  equal(regular.sourceUrl, 'https://www.umai-kitakata.co.jp/shop/', 'Raimu ordinary hours source');
  const holiday = run('shopClosureOn(19, "2026-12-31")');
  equal(holiday.sourceUrl, 'https://www.umai-kitakata.co.jp/news/310/', 'Raimu holiday closure source');
  for (const record of [regular, holiday]) {
    equal(record.checkedOn, '2026-12-08', 'Raimu verification date ' + record.sourceUrl);
    equal(record.sourceName, '来夢公式サイト', 'Raimu source name ' + record.sourceUrl);
  }
}

function openTestMap(app) {
  const markers = [];
  const visibleMarkers = new Set();
  const markerLayer = {
    addTo() { return this; },
    clearLayers() { visibleMarkers.clear(); },
  };
  app.sandbox.L = {
    map: () => ({ setView() { return this; }, invalidateSize() {} }),
    tileLayer: () => ({ on() {}, addTo() {} }),
    layerGroup: () => markerLayer,
    marker() {
      const marker = {
        bindPopup(content) { this.popup = content; },
        setOpacity() {},
        addTo() { visibleMarkers.add(this); },
      };
      markers.push(marker);
      return marker;
    },
  };
  app.run(require('node:fs').readFileSync(require('node:path').join(__dirname, 'map-view.js'), 'utf8'));
  app.get('view-map').click();
  app.runTimers();
  const markerFor = name => markers.find(marker => marker.popup.children[0].textContent === name);
  return { markerFor, visibleMarkers };
}

async function verifyNewYearClosures() {
  const app = await boot({ now: '2026-12-21T12:00:00+09:00', timers: true });
  const { get, run, setNow } = app;
  const { markerFor, visibleMarkers } = openTestMap(app);
  for (const [id, hours, sourceUrl, before, days, after] of [
    [32, '11:00-14:00,17:00-22:00', 'https://aizu-inakaya.com/about', '2026-12-30',
      ['2026-12-31', '2027-01-01'], '2027-01-02'],
    [40, '09:00-14:00', 'https://kiichi.co/', '2026-12-29',
      ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], '2027-01-04'],
  ]) {
    const card = run('shopCards.find(c => c.shop.id === ' + id + ')');
    const marker = markerFor(card.shop.name);
    const period = run('shopClosures[' + id + '][0]');
    equal(card.shop.hours, hours, id + ' ordinary hours unchanged');
    equal(period.checkedOn, '2026-12-21', id + ' verification date');
    equal(period.sourceUrl, sourceUrl, id + ' official source');
    equal(period.type, 'temporary', id + ' temporary closure');
    setNow(before + 'T23:59:59.999+09:00');
    run('refreshHours()');
    equal(run('getShopClosure(' + id + ')'), null, id + ' before first midnight');
    const link = card.scheduleNotice.querySelector('.shop-notice-source').children[0];
    equal(link.href, sourceUrl, id + ' notice link');
    equal(link.rel, 'noopener noreferrer', id + ' isolated link');
    get('filter-open').click();
    for (const day of days) {
      equal(run(`getShopSpecialOpening(${id}, "${day}")`), null, id + ' no special hours ' + day);
      for (const time of ['00:00:00', '12:00:00', '23:59:59.999']) {
        const instant = day + 'T' + time + '+09:00';
        setNow(instant);
        run('refreshHours()');
        equal(card.status.textContent, '年末年始休業', id + ' label ' + instant);
        equal(card.card.hidden, true, id + ' open filter ' + instant);
        equal(visibleMarkers.has(marker), false, id + ' map filter ' + instant);
        equal(run(`getDiagnosisCandidates().some(s => s.id === ${id})`), false, id + ' diagnosis ' + instant);
      }
    }
    setNow(after + 'T00:00:00+09:00');
    run('refreshHours()');
    equal(run('getShopClosure(' + id + ')'), null, id + ' after last midnight');
    equal(card.scheduleNotice.parentElement.hidden, true, id + ' expired notice');
    setNow(after + 'T12:00:00+09:00');
    run('refreshHours()');
    equal(card.card.hidden, false, id + ' ordinary service resumes');
    equal(visibleMarkers.has(marker), true, id + ' marker restored');
    get('filter-all').click();
  }
}

async function verifyShunjitsuName() {
  const key = 'kitakata-ramen-visited-v1';
  const stored = '[2,85]';
  const app = await boot({ stored, now: '2026-12-17T12:00:00+09:00', timers: true });
  const { get, run, storage } = app;
  const { markerFor, visibleMarkers } = openTestMap(app);
  const name = '彩麺 春日遅遅';
  const card = run('shopCards.find(c => c.shop.id === 85)');
  equal(card.card.querySelector('.shop-name').textContent, name, 'ID85 listing name');
  equal(card.visitLabel.textContent, '訪問済み', 'ID85 visit restored by ID');
  equal(storage.get(key), stored, 'rename preserves previous storage');
  const marker = markerFor(name);
  const link = marker.popup.children[3];
  equal(link.href, 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name + ' 福島県喜多方市'), 'updated map query');
  equal(link.rel, 'noopener noreferrer', 'new tab isolation');
  get('filter-visited').click();
  const search = get('shop-search');
  for (const keyword of ['春日遅遅', name, '彩麺']) {
    search.value = keyword;
    search.fire('input');
    equal(get('result-count').textContent, '表示中 1店', keyword + ' visited matches');
    equal(card.card.hidden, false, keyword + ' finds ID85');
    equal(visibleMarkers.size, 1, keyword + ' one map result');
    equal(visibleMarkers.has(marker), true, keyword + ' updated map name');
  }
  card.visitButton.click();
  equal(storage.get(key), '[2]', 'remove only ID85');
  get('filter-all').click();
  card.visitButton.click();
  equal(storage.get(key), stored, 'save ID85 again');
  const restored = await boot({ stored: storage.get(key) });
  equal(restored.run('shopCards.find(c => c.shop.id === 85).visitLabel.textContent'), '訪問済み', 'saved visit survives reload');
}

async function verifyShunjitsu(fail) {
  const app = await boot({ fail, now: '2026-12-17T12:00:00+09:00', timers: true });
  const { run, get, setNow } = app;
  const { markerFor, visibleMarkers } = openTestMap(app);
  const card = run('const shunjitsu = shopData.find(s => s.id === 85); shopCards.find(c => c.shop === shunjitsu)');
  const marker = markerFor(card.shop.name);
  equal(visibleMarkers.has(marker), true, 'Shunjitsu marker initially visible');
  equal(card.shop.closedDays.join(), '1,2', 'ordinary closed days unchanged');
  const notices = run('upcomingShopNotices(85, japanScheduleClock(new Date()))');
  equal(notices.length, 6, 'only special periods, no regular January closures');
  equal(notices[0].startDate, '2026-12-28', 'group December opening');
  equal(notices[0].endDate, '2026-12-30', 'through Wednesday');
  equal(notices[1].endDate, '2027-01-02', 'combined closure');
  equal(notices[1].additionalSource.sourceUrl, 'https://www.instagram.com/p/DgYuTxXS8Mp/', 'January closure source retained');
  for (const entry of notices) {
    const post = entry.startDate.startsWith('2026') ? 'DgYuKBoSX62' : 'DgYuTxXS8Mp';
    equal(entry.sourceUrl, 'https://www.instagram.com/p/' + post + '/', entry.startDate + ' monthly calendar');
  }
  for (const [days, kind] of [
    [['12-28', '12-29', '12-30', '01-03', '01-04', '01-11'], 'open'],
    [['12-31', '01-01', '01-02'], '年末年始休業'],
    [['01-05', '01-06'], '営業情報確認中（火・水曜定休の案内とカレンダーに相違あり）'],
    [['01-12', '01-13', '01-19', '01-20', '01-26', '01-27'], '定休日'],
  ]) {
    for (const day of days) {
      const date = (day.startsWith('12') ? '2026-' : '2027-') + day;
      for (const time of ['00:00:00', '12:00:00', '18:00:00', '23:59:59']) {
        const instant = date + 'T' + time + '+09:00';
        setNow(instant);
        run('refreshHours()');
        const open = kind === 'open' && (time === '12:00:00' || (day === '12-30' && time === '18:00:00'));
        const label = kind === 'open' ? (open ? '営業時間内' : '営業時間外') : kind;
        const state = kind.startsWith('営業情報') ? 'unknown' : open ? 'possible' : 'closed';
        equal(card.status.textContent, label, instant + ' listing');
        equal(marker.popup.children[2].textContent, kind === 'open' || kind === '定休日' ? '' : label, instant + ' popup');
        equal(run('diagnosisShopStatus(shunjitsu, new Date(), true).status'), state, instant + ' timed');
        equal(run('diagnosisShopStatus(shunjitsu, new Date()).status'), kind === 'open' ? 'possible' : state, instant + ' date only');
        get('filter-open').click();
        equal(card.card.hidden, !open, instant + ' filtered listing');
        equal(visibleMarkers.has(marker), open, instant + ' map filter');
        equal(run('getRouletteCandidates().some(s => s.id === 85)'), open, instant + ' filtered roulette');
        get('filter-all').click();
      }
    }
  }
  for (const day of ['2026-12-27', '2027-01-07', '2027-01-28']) {
    setNow(day + 'T12:00:00+09:00');
    run('refreshHours()');
    equal(card.status.textContent, fail ? '判定できません' : '営業時間内', day + ' ordinary schedule');
  }
  equal(card.scheduleNotice.parentElement.hidden, true, 'last Shunjitsu notice expires');
}

async function verifyDecemberUpdates() {
  const app = await boot({ now: '2026-12-16T23:59:59.999+09:00', timers: true });
  const { get, run, setNow } = app;
  const notice = get('rally-notice');
  equal(notice.hidden, true, 'rally hidden before first JST midnight');
  setNow('2026-12-16T15:00:00Z');
  run('refreshHours()');
  equal(notice.hidden, false, 'rally visible from Dec 17 JST');
  setNow('2027-02-17T23:59:59.999+09:00');
  run('refreshHours()');
  equal(notice.hidden, false, 'rally visible through Feb 17 JST');
  setNow('2027-02-17T15:00:00Z');
  run('window.dispatchEvent(new Event("pageshow"))');
  equal(notice.hidden, true, 'expired rally hidden on page restoration');
  run('refreshHours()');
  equal(notice.hidden, true, 'rally hidden at Feb 18 JST midnight');

  const { markerFor, visibleMarkers } = openTestMap(app);
  const kitaya = run('shopCards.find(c => c.shop.id === 42)');
  const miyoshi = run('shopCards.find(c => c.shop.id === 48)');
  equal(kitaya.regularClosure.textContent, '水曜 / 毎月最終日曜日', 'Kitaya closure text');
  equal(miyoshi.regularClosure.textContent, '確認中', 'Miyoshi has no assumed closure');
  get('filter-open').click();
  for (const [instant, closed] of [
    ['2026-12-17T12:00:00', false], ['2026-12-23T12:00:00', true],
    ['2026-12-25T12:00:00', false], ['2026-12-25T23:59:59', false],
    ['2026-12-26T00:00:00', false], ['2026-12-26T12:00:00', false],
    ['2026-12-26T23:59:59', false], ['2026-12-27T00:00:00', true],
    ['2026-12-27T23:59:59', true], ['2026-12-28T00:00:00', false],
    ['2026-12-31T12:00:00', false], ['2027-01-01T12:00:00', false],
    ['2027-01-11T23:59:59', false], ['2027-01-12T00:00:00', false],
    ['2027-01-12T12:00:00', false], ['2027-01-13T12:00:00', true],
    ['2027-01-24T12:00:00', false], ['2027-01-31T12:00:00', true],
    ['2027-02-21T12:00:00', false], ['2027-02-28T12:00:00', true],
  ]) {
    setNow(instant + '+09:00');
    run('refreshHours()');
    for (const card of [kitaya, miyoshi]) {
      const {id, name} = card.shop;
      const context = name + ' ' + instant;
      // 喜多屋は、12/31までは予定を確認できておらず、1/1〜1/3は現地確認による休業。
      const unverified = card === kitaya && instant >= '2026-12-26' && instant < '2027-01-01';
      const newYearClosed = card === kitaya && instant >= '2027-01-01' && instant < '2027-01-04';
      const known = card === kitaya && !unverified;
      const isClosed = known && (closed || newYearClosed);
      const open = known && !isClosed && instant.includes('T12:');
      const state = !known ? 'unknown' : open ? 'possible' : 'closed';
      equal(card.status.textContent, !known ? '営業情報確認中' : newYearClosed ? '三が日休業' : isClosed ? '定休日' : open ? '営業時間内' : '営業時間外', context);
      equal(card.hours.textContent.replace('〜','～'), known ? '11:00～14:30（スープなくなり次第終了）' : unverified ? '営業情報確認中' : '確認中', context + ' profile hours');
      equal(card.card.hidden, !open, context + ' filtered card');
      equal(visibleMarkers.has(markerFor(name)), open, context + ' filtered map');
      equal(run('getRouletteCandidates().some(s => s.id === ' + id + ')'), open, context + ' filtered roulette');
      for (const timed of [false, true]) {
        equal(run('diagnosisShopStatus(shopData.find(s => s.id === ' + id + '), new Date(), ' + timed + ').status'),
          !timed && known && !isClosed ? 'possible' : state, context + ' diagnosis timed=' + timed);
      }
    }
  }
}

async function verifyNewYearHours(fail) {
  const stored = '[19,45,62]';
  const app = await boot({ fail, now: '2026-12-15T12:00:00+09:00', stored, timers: true });
  const { run, get, setNow, storage } = app;
  const { markerFor, visibleMarkers } = openTestMap(app);
  run(`const cardFor = id => shopCards.find(entry => entry.shop.id === id);
    const recommendOnly = id => {
      visitTiming = "now";
      diagnosisPurpose = "quick";
      shownDiagnosisShops.clear();
      shopData.filter(shop => shop.id !== id).forEach(shop => shownDiagnosisShops.add(shop.id));
      return pickRecommendedRamenShop()?.id;
    };`);
  const cardFor = id => run(`cardFor(${id})`);
  const sourceFor = id => cardFor(id).scheduleNotice.querySelector('.shop-notice-source');
  const kofuku = cardFor(45), raimu = cardFor(19), lala = cardFor(62);
  const lalaHours = '10:00〜15:00（L.O. 14:30）';
  const soup = 'スープがなくなり次第終了';
  const onSite = '店頭・店内メニュー（現地確認）';
  equal(kofuku.shop.hoursSource.checkedOn, '2026-12-10', 'Kofuku regular hours verification');
  equal(kofuku.shop.hoursSource.sourceName, onSite, 'Kofuku regular hours source');
  equal(sourceFor(45).textContent, '特別営業・休業情報の確認日：2026年12月10日。情報源：' + onSite, 'Kofuku source');
  equal(sourceFor(19).textContent, '特別営業・休業情報の確認日：2026年12月8日。情報源：来夢公式サイト', 'Raimu verified source');
  equal(sourceFor(19).children[0].href, 'https://www.umai-kitakata.co.jp/news/310/', 'Raimu notice');
  equal(sourceFor(62).children[0].href, 'https://www.instagram.com/lala_gottsuo/', 'Lala schedule link');
  equal(sourceFor(62).textContent, '特別営業・休業情報の確認日：2026年12月14日。情報源：公式Instagram（2026年12月1日投稿）', 'Lala source');
  for (const id of [19, 62]) equal(sourceFor(id).children[0].rel, 'noopener noreferrer', 'source link isolation');
  equal(run('Object.keys(shopSpecialOpenings[45]).join()'), '2026-12-20,2026-12-27,2027-01-02,2027-01-03,2027-01-10,2027-01-11', 'Kofuku dated openings');
  equal(run('shopClosureOn(45, "2026-12-14")'), null, 'no expired Kofuku closure');
  equal(kofuku.regularClosure.textContent, '火曜', 'Kofuku weekly closure');
  for (const card of [raimu, cardFor(32)]) {
    equal(card.regularClosure.textContent, 'なし（年末年始・臨時休業を除く）', card.shop.name + ' closure notice');
  }
  equal(cardFor(17).regularClosure.textContent, '確認中', 'unknown closure keeps wording');
  equal(cardFor(17).hours.textContent, '確認中', 'unknown hours keep wording');
  if (!fail) equal(cardFor(17).status.textContent, '営業情報確認中', 'unknown status keeps wording');

  function check(id, instant, state, label, popup = false) {
    setNow(instant + '+09:00');
    run('refreshHours()');
    const context = id + ' ' + instant + (fail ? ' offline' : '');
    const card = cardFor(id);
    const marker = markerFor(card.shop.name);
    equal(card.status.dataset.state, state, context + ' state');
    equal(card.status.textContent, label, context + ' listing');
    equal(visibleMarkers.has(marker), true, context + ' unfiltered marker');
    equal(marker.popup.children[2].textContent, popup ? label : '', context + ' popup');
    const info = run(`diagnosisShopStatus(cardFor(${id}).shop, new Date(), true)`);
    equal(info.status, state, context + ' timed diagnosis');
    equal(info.label, label, context + ' diagnosis label');
    equal(run(`recommendOnly(${id})`), state === 'possible' ? id : undefined, context + ' quick pick');
    get('filter-open').click();
    equal(run(`getRouletteCandidates().some(shop => shop.id === ${id})`), state === 'possible', context + ' filtered roulette');
    equal(card.card.hidden, state !== 'possible', context + ' filtered card');
    equal(visibleMarkers.has(marker), state === 'possible', context + ' filtered marker');
    get('filter-all').click();
  }
  function regular(id, instant, label) {
    if (fail) return check(id, instant, 'unknown', '判定できません');
    if (label === 'ラストオーダー終了') return check(id, instant, 'last-order-ended', label, true);
    check(id, instant, label === '営業時間内' ? 'possible' : 'closed', label);
  }

  regular(45, '2026-12-15T12:00:00', '定休日');
  for (const day of ['2026-12-20', '2026-12-27']) {
    for (const [time, open] of [
      ['07:59:59.999', false], ['08:00:00', true], ['13:59:59.999', true], ['14:00:00', false],
    ]) {
      check(45, day + 'T' + time, open ? 'possible' : 'closed', open ? '営業時間内' : '営業時間外');
      equal(kofuku.scheduleNotice.dataset.entries.includes(day), time !== '14:00:00', day + ' notice expiry');
    }
    equal(kofuku.hours.textContent, '08:00〜14:00（' + soup + '）', day + ' special hours');
    equal(run('diagnosisShopStatus(cardFor(45).shop, new Date()).label'), '営業時間：' + kofuku.hours.textContent, day + ' day only');
  }
  for (const id of [19, 45]) {
    for (const instant of ['2026-12-31T00:00:00', '2026-12-31T12:00:00', '2026-12-31T20:45:00',
      '2027-01-01T00:00:00', '2027-01-01T20:50:00', '2027-01-01T23:59:59.999']) {
      check(id, instant, 'closed', '年末年始休業', true);
      equal(run(`diagnosisShopStatus(cardFor(${id}).shop, new Date()).label`), '年末年始休業', instant + ' date-only closure');
    }
    equal(cardFor(id).scheduleNotice.parentElement.hidden, false, 'notice through Jan 1');
    if (id === 45) check(id, '2027-01-02T00:00:00', 'closed', '営業時間外');
    else regular(id, '2027-01-02T00:00:00', '営業時間外');
    equal(cardFor(id).scheduleNotice.parentElement.hidden, id === 19, 'only Kofuku has upcoming notices');
  }
  for (const day of ['2026-12-30', '2027-01-04']) {
    for (const [time, label] of [
      ['07:29:59.999', '営業時間外'], ['07:30:00', '営業時間内'],
      ['13:59:59.999', '営業時間内'], ['14:00:00', '営業時間外'],
    ]) regular(45, day + 'T' + time, label);
    equal(kofuku.hours.textContent, '07:30～14:00（' + soup + '）', 'normal hours on Dec 30 and Jan 4');
    equal(run('usualDiagnosisHours(cardFor(45).shop)'), '07:30〜14:00（' + soup + '）', day + ' diagnosis soup note');
  }
  for (const day of ['2026-12-30', '2027-01-02']) {
    for (const [time, label] of [
      ['10:59:59', '営業時間外'], ['10:59:59.999', '営業時間外'], ['11:00:00', '営業時間内'],
      ['20:44:59', '営業時間内'], ['20:44:59.999', '営業時間内'], ['20:45:00', 'ラストオーダー終了'],
      ['20:59:59', 'ラストオーダー終了'], ['20:59:59.999', 'ラストオーダー終了'], ['21:00:00', '営業時間外'],
    ]) regular(19, day + 'T' + time, label);
    equal(raimu.hours.textContent, '11:00～21:00（L.O. 20:45）', 'Raimu last order');
    equal(run('diagnosisHoursDetails(cardFor(19).shop, new Date(), diagnosisShopStatus(cardFor(19).shop, new Date(), true))[1]'),
      '11:00〜21:00（L.O. 20:45）', 'Raimu diagnosis last order');
  }

  const lalaChecks = [
    ['00:00:00', 'closed', '営業時間外'], ['10:00:00', 'possible', '営業時間内'],
    ['12:00:00', 'possible', '営業時間内'], ['14:29:00', 'possible', '営業時間内'],
    ['14:29:59.999', 'possible', '営業時間内'], ['14:30:00', 'last-order-ended', 'ラストオーダー終了'],
    ['14:59:00', 'last-order-ended', 'ラストオーダー終了'], ['14:59:59.999', 'last-order-ended', 'ラストオーダー終了'],
    ['15:00:00', 'closed', '営業時間外'], ['23:59:59.999', 'closed', '営業時間外'],
  ];
  for (const day of ['2026-12-30', '2027-01-07']) {
    for (const [time, , label] of lalaChecks) regular(62, day + 'T' + time, label);
    equal(lala.hours.textContent, '10:00～15:00（L.O. 14:30）', day + ' Lala last order');
    equal(run('usualDiagnosisHours(cardFor(62).shop)'), lalaHours, day + ' Lala diagnosis last order');
  }
  const days = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  equal(run('Object.keys(shopSpecialOpenings[62]).join()'), days.join(), 'exact Lala dates');
  for (const day of days) {
    for (const [time, state, label] of lalaChecks) {
      check(62, day + 'T' + time, state, label, state === 'last-order-ended');
      equal(lala.hours.textContent, lalaHours, day + ' ordinary hours shown');
      equal(run('diagnosisHoursDetails(cardFor(62).shop, new Date(), diagnosisShopStatus(cardFor(62).shop, new Date(), true))[1]'),
        lalaHours, day + ' ordinary hours in diagnosis');
    }
    const plan = run('diagnosisShopStatus(cardFor(62).shop, new Date())');
    equal(plan.status, 'possible', day + ' date-only plan');
    equal(plan.label, '営業時間：' + lalaHours, day + ' date-only wording');
    equal(run('upcomingShopNotices(62, japanScheduleClock(new Date()))[0].startDate') > day, true, day + ' notice expired');
  }
  for (const instant of ['2027-01-04T00:00:00', '2027-01-04T12:00:00', '2027-01-05T12:00:00', '2027-01-06T23:59:59.999']) {
    check(62, instant, 'closed', '休業', true);
    equal(lala.scheduleNotice.dataset.entries.includes('hoursUnconfirmed'), false, 'no expired announcements');
  }
  regular(62, '2027-01-07T00:00:00', '営業時間外');
  equal(lala.scheduleNotice.parentElement.hidden, true, 'Jan 11 weekly closure omitted');
  check(62, '2027-01-11T12:00:00', 'closed', '定休日');
  regular(62, '2027-01-12T12:00:00', '営業時間内');
  equal(lala.scheduleNotice.parentElement.hidden, true, 'Lala closure notice expired');
  regular(62, '2027-01-07T10:00:00', '営業時間内');
  regular(62, '2027-01-07T15:00:00', '営業時間外');
  regular(62, '2027-01-18T12:00:00', '定休日');
  equal(storage.get('kitakata-ramen-visited-v1'), stored, 'visits unchanged');
}

async function verifyAssociationCalendar() {
  const stored = '[1,3,4,5,13,36,45,65,85]';
  const { run, setNow, storage, get } = await boot({ now: '2026-12-25T12:00:00+09:00', stored });
  const { shopData, shopClosureOn, getShopSpecialOpening, shopHoursStatus, isOpenNow,
    getRouletteCandidates, getDiagnosisCandidates, diagnosisShopStatus, formatSpecialOpeningHours } =
    run('({shopData,shopClosureOn,getShopSpecialOpening,shopHoursStatus,isOpenNow,getRouletteCandidates,getDiagnosisCandidates,diagnosisShopStatus,formatSpecialOpeningHours})');
  const shop = id => shopData.find(s => s.id === id);
  const at = instant => new Date(instant + '+09:00');
  equal(shopData.map(s => s.id).join(), Array.from({length:95}, (_,i) => i+1).join(), 'all IDs retained');
  equal(run('newYearDatedShops.size'), 69, '85 rows less 14 referrals and two winter closures');
  // 26〜31日、1〜11日。○は営業予定で、営業時間内であることまでは意味しない。
  const priority = [
    [3,  '○○○○休休休休休○○○休○○○○'],
    [4,  '○○休○○休休○○休休○○○○○○'],
    [5,  '○○○○○○休休休○○○休休○○○'],
    [13, '○休休休休休休○○○休休○○○○○'],
    [36, '○○○○○休休休○○休○○○○○○'],
  ];
  for (const [id, url] of [
    [7,'https://x.com/fukushimaya_'], [49,'https://www.instagram.com/seseragi.syokudo/'],
    [60,'https://www.instagram.com/funaba_kitakata/'],
  ]) {
    const link = run('shopCards.find(c => c.shop.id === ' + id + ').card.querySelector(".shop-details").children.find(row => row.children[0].textContent === "店舗情報").children[1].children[0]');
    equal(link.href, url, id + ' official profile');
    equal(link.target, '_blank', id + ' separate tab');
    equal(link.rel, 'noopener noreferrer', id + ' profile link isolation');
  }
  const closures = run('shopClosures');
  for (let i = 0; i < 17; i++) {
    const day = new Date(Date.UTC(2026,11,26+i)).toISOString().slice(0,10);
    const date = at(day + 'T12:00');
    const all = getRouletteCandidates(date, false);
    const open = getRouletteCandidates(date, true);
    const suggestions = getDiagnosisCandidates(date);
    for (const [id, row] of priority) {
      const s = shop(id), context = s.name + day, closed = row[i] === '休';
      equal(shopHoursStatus(s,date,false).status, closed ? 'closed' : 'possible', context + ' plan');
      equal(all.includes(s), !closed, context + ' roulette');
      equal(suggestions.includes(s), !closed, context + ' diagnosis pool');
      equal(open.includes(s), isOpenNow(s,date), context + ' open filter');
      if (closed) equal(isOpenNow(s,date), false, context + ' closed');
    }
    for (const s of shopData) {
      const periods = closures[s.id] ?? [];
      const active = periods.filter(p => (!p.startDate || p.startDate <= day) && (!p.endDate || day <= p.endDate));
      equal(active.length + Number(Boolean(getShopSpecialOpening(s.id,day))) <= 1, true, s.name + day + ' no duplicate');
    }
    equal(shopClosureOn(1,day).label, '臨時休業中・再開日未定', day + ' Akarenga');
    equal(isOpenNow(shop(1),date), false, day + ' Akarenga excluded');
  }
  for (const [id, instant, state, label] of [
    [8,'2026-12-29T10:59','closed'], [8,'2026-12-29T11:00','possible'], [8,'2026-12-29T15:00','closed'],
    [11,'2026-12-26T12:00','closed'], [11,'2026-12-31T18:29','possible'], [11,'2026-12-31T18:30','closed'],
    [21,'2027-01-01T07:00','possible'], [21,'2027-01-05T12:00','closed','定休日'],
    [42,'2027-01-14T14:29','possible'], [42,'2027-01-14T14:30','closed'],
    [43,'2026-12-30T10:00','possible'], [43,'2026-12-30T16:00','closed'],
    [49,'2026-12-25T14:00','closed'], [49,'2027-01-16T14:59','possible'], [49,'2027-01-16T15:00','closed'],
    [53,'2027-01-08T20:29','possible'], [53,'2027-01-09T20:30','closed'], [53,'2027-01-10T19:30','closed'],
    [53,'2027-01-12T18:00','closed'], [53,'2027-01-13T12:00','closed','定休日'],
    [60,'2027-01-03T12:00','closed','定休日'], [60,'2027-01-04T19:00','unknown'],
    [61,'2027-01-11T12:00','closed','定休日'], [85,'2027-01-18T12:00','possible'],
    [3, '2026-12-29T12:00','possible'], [3,'2026-12-30T00:00','closed'],
    [3, '2027-01-04T11:00','possible'], [4,'2027-01-11T12:00','unknown','営業予定'],
    [5,'2026-12-31T10:59','closed'], [5,'2026-12-31T11:00','possible'],
    [5,'2026-12-31T13:59','possible'], [5,'2026-12-31T14:00','closed'], [5,'2027-01-01T12:00','closed'],
    [6, '2027-01-03T12:00','unknown','営業時間不明'], [13,'2027-01-02T10:00','possible'],
    [28,'2026-12-29T15:00','closed'], [28,'2026-12-29T18:00','possible'],
    [28,'2026-12-29T20:30','closed'], [36,'2026-12-29T07:29','closed'],
    [36,'2026-12-29T07:30','possible','開店予定'], [36,'2026-12-29T07:31','unknown','閉店時刻未確認'],
    [36,'2027-01-03T07:29','closed'], [36,'2027-01-03T07:30','possible','営業時間内'],
    [36,'2027-01-03T14:59','possible'], [36,'2027-01-03T15:00','closed'],
    [36,'2027-01-09T08:59','closed'], [36,'2027-01-09T09:00','possible','営業時間内'],
    [36,'2027-01-09T14:59','possible'], [36,'2027-01-09T15:00','closed'],
    [37,'2026-12-31T06:59','closed'], [37,'2026-12-31T07:00','possible','営業時間内'],
    [37,'2026-12-31T13:59','possible'], [37,'2026-12-31T14:00','closed'], [37,'2027-01-01T12:00','closed'],
    [29,'2026-12-31T07:59','closed'], [29,'2026-12-31T08:00','possible','営業時間内'],
    [29,'2027-01-03T13:59','possible'], [29,'2027-01-03T14:00','closed'],
    [29,'2027-01-11T08:00','possible'], [29,'2027-01-11T14:00','closed'],
    [36,'2027-01-12T12:00','closed','定休日'], [36,'2027-01-13T12:00','possible'],
    [65,'2026-12-30T09:00','possible'], [65,'2026-12-30T14:29','possible'],
    [65,'2026-12-30T14:30','last-order-ended'], [65,'2026-12-30T15:00','closed'],
    [65,'2027-01-02T09:00','possible'], [65,'2027-01-03T18:00','closed'],
    [73,'2027-01-03T12:59','possible'], [73,'2027-01-03T13:00','unknown','L.O. 13:00頃（要確認）'],
    [73,'2027-01-03T13:30','closed'], [73,'2027-01-14T13:01','possible'],
    [74,'2026-12-31T10:29','closed'], [74,'2026-12-31T10:30','possible'],
    [74,'2026-12-31T14:29','possible'], [74,'2026-12-31T14:30','closed'],
    [74,'2027-01-01T12:00','closed'], [74,'2027-01-02T10:30','possible'],
    [74,'2027-01-06T14:29','possible'], [74,'2027-01-06T14:30','closed'], [74,'2027-01-07T12:00','closed'],
    [90,'2027-01-04T12:00','unknown'], [90,'2027-01-12T12:00','possible'],
  ]) {
    const date = at(instant), s = shop(id), context = s.name + instant;
    const result = shopHoursStatus(s,date);
    equal(result.status,state,context);
    if (label) equal(result.label,label,context + ' label');
    equal(getRouletteCandidates(date,true).includes(s),state === 'possible',context + ' filtered roulette');
    if (getShopSpecialOpening(id,instant.slice(0,10))) {
      equal(diagnosisShopStatus(s,date,true).status,state,context + ' timed diagnosis');
    }
  }
  for (const day of ['2027-01-02','2027-01-03','2027-01-10','2027-01-11']) {
    const entry = getShopSpecialOpening(45,day);
    equal(entry.hours, '08:00-14:00', day + ' association opening to usual closing');
    equal(entry.note, 'スープがなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり', day + ' closing time is a guide');
    equal(isOpenNow(shop(45),at(day+'T07:30')),false,day+' regular start suppressed');
    equal(isOpenNow(shop(45),at(day+'T08:00')),true,day+' open from announced time');
    equal(isOpenNow(shop(45),at(day+'T13:59')),true,day+' open until usual closing');
    equal(isOpenNow(shop(45),at(day+'T14:00')),false,day+' closed at usual closing');
  }
  equal(formatSpecialOpeningHours(getShopSpecialOpening(65,'2026-12-30')).includes('ラーメン提供開始は要確認'), true, 'both sources visible');
  for (const id of [1,12,39,54,77,90]) {
    const date = at('2027-01-04T12:00');
    equal(getRouletteCandidates(date,false).includes(shop(id)),false,id+' unavailable for walk-in roulette');
    equal(getDiagnosisCandidates(date).includes(shop(id)),false,id+' unavailable for walk-in suggestions');
  }
  for (const day of ['2026-12-27','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']) {
    for (const [time,open] of [['10:59',false],['11:00',true],['14:29',true],['14:30',false],['18:00',false]]) {
      const t = at(day + 'T' + time), s = shop(53);
      equal(isOpenNow(s,t),open,day + time + ' Sakae open');
      equal(getRouletteCandidates(t,true).includes(s),open,day + time + ' Sakae roulette');
      equal(diagnosisShopStatus(s,t,true).status,open ? 'possible' : 'closed',day + time + ' Sakae diagnosis');
    }
  }
  for (const id of [8,61,62]) equal(shopClosureOn(id,'2027-01-11'),null,'no duplicate Monday closure ' + id);
  // 予定を確認できていない11店は、12/26〜1/11の全日で営業中・候補に出さず、前後の日は従来どおり。
  for (const id of [47,57,68,76,81,84,86,87,88,89,95]) {
    const s = shop(id);
    for (let i = 0; i < 17; i++) {
      const day = new Date(Date.UTC(2026,11,26+i)).toISOString().slice(0,10);
      const entry = getShopSpecialOpening(id,day);
      equal(entry.sourceName || entry.sourceUrl || entry.checkedOn, undefined, s.name + day + ' no borrowed source');
      for (const time of ['00:00','01:00','12:00','18:00','23:59']) {
        const date = at(day + 'T' + time), context = s.name + day + time;
        const info = shopHoursStatus(s,date);
        equal(info.status, 'unknown', context + ' unverified');
        equal(info.label, '営業情報確認中', context + ' wording');
        equal(getRouletteCandidates(date,true).includes(s), false, context + ' not open');
        equal(getRouletteCandidates(date,false).includes(s), false, context + ' no roulette');
        equal(getDiagnosisCandidates(date).includes(s), false, context + ' no diagnosis');
      }
    }
    for (const day of ['2026-12-25','2027-01-12']) {
      equal(getShopSpecialOpening(id,day), null, s.name + day + ' ordinary schedule');
      equal(getRouletteCandidates(at(day+'T12:00'),false).includes(s), true, s.name + day + ' candidate');
    }
  }
  // 福島屋：元日は休業、1/2から普段の営業時間と定休日（水曜）。
  for (const [instant, state, label] of [
    ['2026-12-31T12:00','unknown','営業情報確認中'],
    ['2027-01-01T00:00','closed','元日休業'], ['2027-01-01T12:00','closed','元日休業'], ['2027-01-01T23:59','closed','元日休業'],
    ['2027-01-02T00:00','closed'], ['2027-01-02T10:59','closed'], ['2027-01-02T11:00','possible'], ['2027-01-02T14:29','possible'], ['2027-01-02T14:30','closed'],
    ['2027-01-03T12:00','possible'], ['2027-01-05T12:00','possible'], ['2027-01-06T12:00','closed','定休日'],
    ['2027-01-07T12:00','possible'], ['2027-01-11T12:00','possible'], ['2027-01-12T12:00','possible'], ['2027-01-13T12:00','closed','定休日'],
  ]) {
    const s = shop(7), date = at(instant), info = shopHoursStatus(s,date);
    equal(info.status,state,instant + ' Fukushimaya');
    if (label) equal(info.label,label,instant + ' Fukushimaya label');
    equal(isOpenNow(s,date),state === 'possible',instant + ' Fukushimaya open filter');
    equal(getRouletteCandidates(date,true).includes(s),state === 'possible',instant + ' Fukushimaya open roulette');
  }
  for (const entry of [shopClosureOn(7,'2027-01-01'), getShopSpecialOpening(7,'2027-01-02')]) {
    equal(entry.checkedOn + entry.sourceName + entry.sourceUrl,'2027-01-01福島屋 公式X（12月31日投稿）undefined','Fukushimaya own source');
  }
  // 現地確認の2店と、協会表の備考にある塩川屋の1/12・1/13。境界の前後と候補を確かめる。
  for (const [id, instant, state, label] of [
    [49,'2026-12-31T12:00','unknown','営業情報確認中'], [49,'2027-01-01T00:00','closed','休業'], [49,'2027-01-01T12:00','closed','休業'],
    [49,'2027-01-02T12:00','closed','休業'], [49,'2027-01-02T23:59','closed','休業'], [49,'2027-01-03T00:00','unknown','営業情報確認中'],
    [49,'2027-01-03T12:00','unknown','営業情報確認中'], [49,'2027-01-11T23:59','unknown','営業情報確認中'], [49,'2027-01-12T12:00','possible','営業時間内'],
    [42,'2026-12-31T23:59','unknown','営業情報確認中'], [42,'2027-01-01T12:00','closed','三が日休業'], [42,'2027-01-03T23:59','closed','三が日休業'],
    [42,'2027-01-04T10:59','closed'], [42,'2027-01-04T11:00','possible','営業時間内'], [42,'2027-01-04T14:29','possible'], [42,'2027-01-04T14:30','closed'],
    [42,'2027-01-05T12:00','possible'], [42,'2027-01-06T12:00','closed','定休日'], [42,'2027-01-07T12:00','possible'], [42,'2027-01-10T12:00','possible'],
    [42,'2027-01-11T12:00','possible'], [42,'2027-01-12T12:00','possible'], [42,'2027-01-13T12:00','closed','定休日'],
    [29,'2027-01-12T09:59','closed'], [29,'2027-01-12T10:00','possible','営業時間内'], [29,'2027-01-12T13:59','possible'], [29,'2027-01-12T14:00','closed'],
    [29,'2027-01-13T12:00','closed','休業'], [29,'2027-01-14T10:59','closed'], [29,'2027-01-14T11:00','possible','営業時間内'],
  ]) {
    const s = shop(id), date = at(instant), info = shopHoursStatus(s,date), context = s.name + instant;
    equal(info.status,state,context); if (label) equal(info.label,label,context + ' label');
    equal(isOpenNow(s,date),state === 'possible',context + ' open filter');
    equal(getRouletteCandidates(date,true).includes(s),state === 'possible',context + ' open roulette');
    if (state !== 'possible' && label && label !== '営業時間内') {
      equal(getRouletteCandidates(date,false).includes(s),label === '定休日' && instant > '2026',context + ' roulette');
    }
  }
  for (const entry of [shopClosureOn(49,'2027-01-02'),shopClosureOn(42,'2027-01-03'),getShopSpecialOpening(42,'2027-01-04'),getShopSpecialOpening(42,'2027-01-11')]) {
    equal(entry.checkedOn + entry.sourceName + entry.sourceUrl,'2027-01-01現地確認（1月1日）undefined','on-site source');
  }
  equal(formatSpecialOpeningHours(getShopSpecialOpening(42,'2027-01-04')).includes('スープなくなり次第終了'),true,'Kitaya soup note');
  equal(getShopSpecialOpening(29,'2027-01-12').note,'スープがなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり','Shiokawaya closing time is a guide');
  equal(run('newYearGuide(49,"2027-01-02")'),'1/1・1/2は休み（現地確認）。1/3以降は未確認です。','Seseragi guide');
  // あづまさ：不定休。通年11:00〜16:00で、1/1から普段の表示。休みかどうかまでは診断で判定しない。
  const azumasa = run('shopCards.find(c => c.shop.id === 34)');
  equal(azumasa.shop.name,'蔵屋敷 あづまさ','Azumasa name');
  for (const day of ['2027-01-01','2027-01-11','2027-01-12','2027-02-28','2027-03-01','2027-07-04','2027-11-30']) {
    for (const [time, open] of [['10:59',false],['11:00',true],['15:59',true],['16:00',false],['16:30',false]]) {
      const date = at(day + 'T' + time), context = day + time + ' Azumasa';
      setNow(date.getTime());
      run('refreshHours()');
      equal(azumasa.status.textContent,open ? '営業時間内' : '営業時間外',context + ' status');
      equal(azumasa.hours.textContent,'11:00～16:00（予約が入った日などは営業時間が変わることがあります）',context + ' hours');
      equal(azumasa.regularClosure.textContent,'不定休',context + ' closure');
      equal(isOpenNow(azumasa.shop,date),open,context + ' open filter');
      equal(getRouletteCandidates(date,true).includes(azumasa.shop),open,context + ' open roulette');
      equal(getDiagnosisCandidates(date).includes(azumasa.shop),true,context + ' diagnosis');
      if (open) equal(run('diagnosisShopStatus')(azumasa.shop,date,true).status,'unknown',context + ' closure unknown');
    }
  }
  // 食堂なまえ：協会表の期間が終わっても、営業を確認できるまで営業中・候補に出さない。
  const namae = run('shopCards.find(c => c.shop.id === 23)');
  for (const [day, label] of [['2027-01-01','営業未定'],['2027-01-11','営業未定'],['2027-01-12','営業情報確認中'],['2027-02-01','営業情報確認中'],['2028-01-12','営業情報確認中']]) {
    for (const time of ['00:00','10:00','12:00','23:59']) {
      const date = at(day + 'T' + time), info = shopHoursStatus(namae.shop,date), context = day + time + ' Namae';
      equal(info.status,'unknown',context); equal(info.label,label,context + ' label');
      equal(isOpenNow(namae.shop,date),false,context + ' not open');
      equal(getRouletteCandidates(date,false).includes(namae.shop),false,context + ' no roulette');
      equal(getDiagnosisCandidates(date).includes(namae.shop),false,context + ' no diagnosis');
    }
  }
  equal(getShopSpecialOpening(23,'2026-12-25'),null,'Namae ordinary before the calendar');
  setNow(at('2027-01-12T12:00').getTime());
  run('refreshHours()');
  equal(namae.hours.textContent,'営業情報確認中','Namae hides the regular hours');
  equal(namae.scheduleNotice.parentElement.hidden,true,'Namae has no expired notice');
  equal(getShopSpecialOpening(85,'2027-01-04').hours,'11:00-14:00','official Monday opening');
  equal(getShopSpecialOpening(6,'2027-01-04'), null, 'Maruya ordinary display');
  for (const day of ['2027-01-12','2027-01-13','2027-01-19','2027-01-20']) {
    equal(shopClosureOn(85,day),null,'no special closure on ' + day);
    equal(getRouletteCandidates(at(day+'T12:00'),false).includes(shop(85)),false,'weekly closure outside association period');
  }
  for (const day of ['2027-01-05','2027-01-06']) {
    equal(getShopSpecialOpening(85,day).scheduleUnconfirmed,true,'calendar conflicts with caption');
    equal(getRouletteCandidates(at(day+'T12:00'),false).includes(shop(85)),false,day+' no uncertain recommendation');
  }
  equal(getShopSpecialOpening(45,'2026-12-27').checkedOn,'2026-12-10','preserve existing Kofuku evidence');
  equal(shopClosureOn(39,'2027-01-12').endDate,null,'winter reopening remains unknown');
  // 吉田屋：年末年始は予約条件を「夜は要事前予約」と表示し、通常営業に戻ったら夜の予約制を表示する。
  const yoshida = run('shopCards.find(c => c.shop.id === 90)');
  for (const [instant, text] of [
    ['2026-12-26T12:00','営業予定（夜は要事前予約）'], ['2027-01-11T18:00','営業予定（夜は要事前予約）'],
    ['2027-01-12T12:00','11:00～14:00 / 17:00～21:00（夜は事前予約制）'],
    ['2027-01-12T18:00','11:00～14:00 / 17:00～21:00（夜は事前予約制）'],
  ]) {
    setNow(at(instant).getTime());
    run('refreshHours()');
    equal(yoshida.hours.textContent, text, instant + ' Yoshida reservation note');
  }
  setNow(at('2026-12-31T12:00').getTime());
  run('refreshHours()');
  get('filter-open').click();
  for (const id of [3,4,13,36]) {
    equal(run('shopCards.find(c=>c.shop.id===' + id + ').card.hidden'),true,id+' not shown as open');
  }
  equal(run('shopCards.find(c=>c.shop.id===5).card.hidden'),false,'5 shown as open at its usual opening time');
  equal(run('shopCards.find(c=>c.shop.id===5).hours.textContent'),'11:00〜14:00（スープがなくなり次第終了）','5 hours without an unconfirmed note');
  equal(storage.get('kitakata-ramen-visited-v1'),stored,'visit records unchanged');
}

async function verifyChainHoursAndProfiles() {
  const stored = '[2,19,32,55,60,92,93,94]';
  const app = await boot({ now: '2026-12-26T12:00:00+09:00', stored });
  const { run, setNow, get, storage } = app;
  const { markerFor, visibleMarkers } = openTestMap(app);
  const { shopCards, shopHoursStatus, diagnosisShopStatus, getRouletteCandidates, getDiagnosisCandidates, getShopSpecialOpening } =
    run('({shopCards, shopHoursStatus, diagnosisShopStatus, getRouletteCandidates, getDiagnosisCandidates, getShopSpecialOpening})');
  const card = id => shopCards.find(c => c.shop.id === id);
  const profiles = {
    2: 'ippei_kitakata', 19: 'kitakataramen_raimu', 32: 'aizuinakaya', 42: 'kitakata_kitaya',
    49: 'seseragi.syokudo', 53: 'tonkatu_sakae', 55: 'hasegawa_syouten_kitakata', 60: 'funaba_kitakata',
    62: 'lala_gottsuo', 77: 'mendokoro_en', 85: 'syunjituchichi0914', 92: 'kourakuen_pr',
    93: 'kourakuen_pr', 94: 'hamasushi_jp',
  };
  for (const {shop, profile} of shopCards) {
    const id = shop.id;
    const url = id === 7 ? 'https://x.com/fukushimaya_' :
      profiles[id] ? 'https://www.instagram.com/' + profiles[id] + '/' : null;
    equal(Boolean(profile), Boolean(url), 'official account checked for ' + id);
    if (!url) continue;
    const link = profile.children[0];
    equal(link.href, url, id + ' verified profile');
    equal(link.target, '_blank', id + ' separate tab');
    equal(link.rel, 'noopener noreferrer', id + ' isolate external profile');
    equal(profile.parentElement.hidden, id === 55 || id === 62, id + ' avoid duplicate profile links');
  }
  equal(card(60).profile.textContent, '', 'no internal note exposed');
  equal(card(60).hours.textContent, '確認中', 'Funaba hours stay unknown');
  equal(card(60).regularClosure.textContent, '日曜', 'Funaba weekly closure');
  for (const id of [19,32]) {
    equal(card(id).regularClosure.textContent,'なし（年末年始・臨時休業を除く）','no weekly closure ' + id);
    for (const day of ['2026-12-31','2027-01-01']) {
      equal(shopHoursStatus(card(id).shop,new Date(day+'T12:00:00+09:00')).status,'closed',id+' holiday takes precedence');
    }
  }
  get('filter-open').click();
  for (const [instant, expected] of [
    ['2026-12-26T23:59:59','営業情報確認中'],
    ['2026-12-27T00:00:00','営業日（営業時間は確認中）'], ['2026-12-28T12:00:00','営業日（営業時間は確認中）'],
    ['2026-12-30T23:59:59','営業日（営業時間は確認中）'], ['2026-12-31T00:00:00','休業'],
    ['2026-12-31T23:59:59','休業'], ['2027-01-01T00:00:00','営業情報確認中'],
  ]) {
    setNow(instant + '+09:00');
    run('refreshHours()');
    equal(card(55).status.textContent, expected, instant + ' relocation label');
    equal(card(55).card.hidden, true, instant + ' no confirmed time');
    equal(visibleMarkers.has(markerFor(card(55).shop.name)), false, instant + ' excluded on map');
    equal(card(55).profile.parentElement.hidden, !instant.startsWith('2027'), instant + ' profile after notice');
  }

  function boundary(id, instant, expected) {
    const date = new Date(instant + '+09:00');
    setNow(date.getTime());
    run('refreshHours()');
    const c = card(id), marker = markerFor(c.shop.name);
    const open = expected === 'possible';
    const key = id + ' ' + instant;
    equal(shopHoursStatus(c.shop,date).status,expected,key + ' service state');
    equal(c.card.hidden,!open,key + ' open filter');
    equal(visibleMarkers.has(marker),open,key + ' map filter');
    equal(getRouletteCandidates(date,true).includes(c.shop),open,key + ' roulette filter');
    get('filter-all').click();
    equal(visibleMarkers.has(marker),true,key + ' unfiltered marker');
    equal(marker.popup.children[2].textContent,expected === 'last-entry-ended' ? '最終入店終了' :
      expected === 'last-order-ended' ? 'ラストオーダー終了' : '',key + ' map status');
    get('filter-open').click();
    if (id === 94) equal(diagnosisShopStatus(c.shop,date,true).status,expected,key + ' diagnosis');
    else equal(getDiagnosisCandidates(date).includes(c.shop),false,key + ' existing chain exclusion');
  }
  for (const id of [92,93]) {
    for (const day of ['2026-12-26','2026-12-27','2026-12-28','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04','2027-01-11']) {
      const early = ['2026-12-26','2026-12-27','2027-01-02','2027-01-03','2027-01-11'].includes(day);
      const evening = day === '2026-12-31' ? 17 : id === 92 ? 23 : 22;
      const at = time => day + 'T' + time;
      boundary(id,at(early ? '08:59:59' : '09:59:59'),'closed');
      boundary(id,at(early ? '09:00:00' : '10:00:00'),'possible');
      boundary(id,at(evening+':44:59'),'possible');
      boundary(id,at(evening+':45:00'),'last-order-ended');
      boundary(id,at(evening+':59:59'),'last-order-ended');
      if (evening < 23) boundary(id,at((evening+1)+':00:00'),'closed');
      else boundary(id,new Date(Date.parse(day)+86400000).toISOString().slice(0,10)+'T00:00:00','closed');
    }
  }
  for (const [day,hour] of [['2026-12-30',23],['2026-12-31',20],['2027-01-01',21],['2027-01-02',23]]) {
    const at = time => day + 'T' + time;
    boundary(94,at('09:59:59'),'closed');
    boundary(94,at('10:00:00'),'possible');
    boundary(94,at(hour+':29:59'),'possible');
    boundary(94,at(hour+':30:00'),'last-entry-ended');
    equal(card(94).hours.textContent.includes('最終入店 '+hour+':30'),true,day+' final admission');
    if (hour === 23) {
      equal(card(94).hours.textContent.includes('L.O. 23:45'),true, day+' ordinary L.O.');
      boundary(94,at('23:44:59'),'last-entry-ended');
      boundary(94,at('23:45:00'),'last-order-ended');
      boundary(94,at('23:59:59'),'last-order-ended');
      boundary(94,new Date(Date.parse(day)+86400000).toISOString().slice(0,10)+'T00:00:00','closed');
    } else {
      equal(getShopSpecialOpening(94,day).hours[0].lastOrder,undefined,day+' no assumed L.O.');
      equal(card(94).hours.textContent.includes('L.O.未確認'),true,day+' unknown L.O.');
      boundary(94,at(hour+':45:00'),'last-entry-ended');
      boundary(94,at(hour+':59:59'),'last-entry-ended');
      boundary(94,at((hour+1)+':00:00'),'closed');
    }
  }
  setNow('2027-01-07T12:00:00+09:00');
  run('refreshHours()');
  equal(card(62).profile.parentElement.hidden,false,'Lala profile after notices expire');
  equal(storage.get('kitakata-ramen-visited-v1'),stored,'visits preserved across date boundaries');
}

async function verifyLastOrderPeriods() {
  const { run, setNow, get, runTimers } = await boot({ timers: true, now: '2027-01-02T20:44:59+09:00' });
  const at = instant => { setNow(instant + '+09:00'); run('refreshHours()'); };
  const raimu = run('shopCards.find(entry => entry.shop.id === 19)');
  equal(run('Object.hasOwn(shopData.find(shop => shop.id === 19), "hoursNote")'), false, 'no duplicate L.O. note');
  get('filter-open').click();
  run(`const pool = getRouletteCandidates();
    const draw = (pool.findIndex(shop => shop.id === 19) + 0.5) / pool.length;
    Math.random = () => draw;`);
  equal(run('pickRandomRamenShop().id'), 19, 'filtered draw before cutoff');
  get('start-roulette').click();
  at('2027-01-02T20:45:00');
  runTimers();
  const texts = get('diagnosis-panel').children.map(element => element.textContent);
  const result = texts.find(text => text.includes('本日の運命のお店')) ?? '';
  equal(result.includes('本日の運命のお店'), true, 'filtered roulette finishes');
  equal(result.includes('来夢'), false, 'redraw when L.O. passes during spin');
  equal(texts.includes('今の営業状況：営業時間内'), true, 'filtered roulette shows an open shop');
  equal(texts.some(text => text.includes('お察しください')), false, 'no closed-shop note with the open filter');
  at('2027-01-03T03:30:00');
  equal(get('diagnosis-panel').children.some(element => element.textContent === '今の営業状況：営業時間内'), false,
    'roulette status follows the clock');
  equal(run('getRouletteCandidates().some(shop => shop.id === 19)'), false, 'filtered roulette after cutoff');
  equal(run('getDiagnosisCandidates().some(shop => shop.id === 19)'), true, 'filter does not restrict undated candidates');
  run(`shownDiagnosisShops.clear();
    shopData.filter(shop => shop.id !== 19).forEach(shop => shownDiagnosisShops.add(shop.id));
    diagnosisPurpose = "quick"; visitTiming = "later-dated"; laterVisitDay = "2027-01-03";
    laterVisitSlot = "night";`);
  equal(run('pickRecommendedRamenShop()?.id'), 19, 'future time before L.O. independent of open filter');
  run('shopSpecialOpenings[19] = {"2027-01-03": {hours: [{range: "11:00-20:00", lastOrder: "19:00"}]}};');
  equal(run('pickRecommendedRamenShop()?.id'), undefined, 'dated recommendation excluded at special L.O.');
  run('delete shopSpecialOpenings[19]; visitTiming = "undecided"; diagnosisPurpose = "new";');
  equal(run('pickRecommendedRamenShop()?.id'), 19, 'undated recommendation after L.O.');
  equal(run('usualDiagnosisHours(shopData.find(shop => shop.id === 19))'), '11:00〜21:00（L.O. 20:45）', 'undated L.O. display');
  get('filter-all').click();
  equal(raimu.card.hidden, false, 'unfiltered list after L.O.');
  equal(run('getRouletteCandidates().some(shop => shop.id === 19)'), true, 'ordinary draw remains unrestricted');
  equal(raimu.hours.textContent, '11:00～21:00（L.O. 20:45）', 'closing time still visible');

  // Test-only schedules cover different slots, including an overnight L.O. on either side of midnight.
  run(`const sample = {
    id: 110, closedDays: [],
    hours: [{ range: "11:00-14:00", lastOrder: "13:30" }, { range: "17:00-21:00", lastOrder: "20:15" }],
    hoursByDay: {
      1: [{ range: "18:00-02:00", lastOrder: "01:30" }],
      2: [{ range: "18:00-02:00", lastOrder: "23:45" }],
      3: [{ range: "11:00-14:00" }, { range: "17:00-21:00", lastOrder: "20:30" }]
    }
  };
  shopSpecialOpenings[sample.id] = {
    "2027-01-07": { hours: "11:00-22:00" },
    "2027-01-08": { hours: [{ range: "11:00-18:00", lastOrder: "17:15" }] },
    "2027-01-09": { hoursUnconfirmed: true },
    "2027-01-10": { hours: [{ range: "18:00-02:00", lastOrder: "01:00" }] }
  };
  const sampleStatus = () => shopHoursStatus(sample, new Date());
  const sampleDetails = () => diagnosisHoursDetails(sample, new Date(), sampleStatus())[1];`);
  for (const [instant, state] of [
    ['01-03T13:29:59', 'possible'], ['01-03T13:30:00', 'last-order-ended'],
    ['01-03T14:00:00', 'closed'], ['01-03T17:00:00', 'possible'],
    ['01-03T20:15:00', 'last-order-ended'], ['01-03T21:00:00', 'closed'],
    ['01-04T23:59:59', 'possible'], ['01-05T01:29:59', 'possible'],
    ['01-05T01:30:00', 'last-order-ended'], ['01-05T02:00:00', 'closed'],
    ['01-05T23:45:00', 'last-order-ended'], ['01-06T00:00:00', 'last-order-ended'],
    ['01-06T02:00:00', 'closed'], ['01-06T13:59:59', 'possible'],
    ['01-06T20:15:00', 'possible'], ['01-06T20:30:00', 'last-order-ended'],
    ['01-07T20:15:00', 'possible'], ['01-07T21:59:59', 'possible'],
    ['01-08T17:14:59', 'possible'], ['01-08T17:15:00', 'last-order-ended'],
    ['01-08T18:00:00', 'closed'], ['01-09T20:15:00', 'unknown'],
    ['01-11T00:59:59', 'possible'], ['01-11T01:00:00', 'last-order-ended'],
    ['01-11T02:00:00', 'closed'],
  ]) {
    setNow('2027-' + instant + '+09:00');
    equal(run('sampleStatus().status'), state, instant + ' scheduled status');
    equal(run('diagnosisShopStatus(sample, new Date(), true).status'), state, instant + ' timed diagnosis');
    equal(run('isOpenNow(sample)'), state === 'possible', instant + ' open filter');
  }
  for (const [instant, expected] of [
    ['01-03T13:30', '11:00〜14:00（L.O. 13:30） / 17:00〜21:00（L.O. 20:15）'],
    ['01-05T01:30', '18:00〜02:00（L.O. 01:30）'],
    ['01-06T13:30', '11:00〜14:00 / 17:00〜21:00（L.O. 20:30）'],
    ['01-07T20:30', '11:00〜22:00'], ['01-08T17:30', '11:00〜18:00（L.O. 17:15）'],
    ['01-09T20:30', '営業予定'], ['01-11T01:00', '18:00〜02:00（L.O. 01:00）'],
  ]) {
    setNow('2027-' + instant + ':00+09:00');
    equal(run('sampleDetails()'), expected, instant + ' actual service hours');
  }
  equal(run('upcomingShopNotices(110, japanScheduleClock(new Date())).length'), 1, 'notice survives L.O.');
  setNow('2027-01-11T02:00:00+09:00');
  equal(run('upcomingShopNotices(110, japanScheduleClock(new Date())).length'), 0, 'notice expires at close');
  setNow('2027-01-03T20:30:00+09:00');
  equal(run('diagnosisShopStatus({...sample, closedDays: undefined}, new Date(), true).status'), 'unknown', 'missing closure data wins');
  equal(run('formatServiceHours([{range:"11:00-13:00", lastOrder:"14:45"}])'), '11:00〜13:00', 'ignore out-of-range cutoff');
  equal(run('formatServiceHours([{range:"11:00-13:00", lastOrder:"12:75"}])'), '11:00〜13:00', 'ignore invalid cutoff');
}

(async () => {
  const app = await boot({ now: '2026-12-29T12:00:00+09:00' });
  const { run, get, setNow, storage } = app;
  verifyRegisteredHours(run);
  await verifyNewYearClosures();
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
    ['2027-01-02T07:00:00', 'possible', '営業時間内'],
    ['2027-01-02T12:00:00', 'possible', '営業時間内'],
    ['2027-01-02T15:59:59.999', 'possible', '営業時間内'],
    ['2027-01-02T16:00:00', 'closed', '営業時間外'],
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
  equal(run('card.hours.textContent'), '07:00〜16:00（スープなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり）', 'listing says the closing time is the usual one');
  equal(run('diagnosisShopStatus(ippei,new Date(),false).label'), '営業時間：07:00〜16:00（スープなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり）', 'date-only guidance');
  equal(run('diagnosisHoursDetails(ippei,new Date(),diagnosisShopStatus(ippei,new Date(),true))[1]'),
    '07:00〜16:00（スープなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり）','diagnosis shows actual reopening terms');
  // 登録のなくなった「開店時刻だけ」の形も、判定の仕組みとして確認を続ける。
  for (const [time, state, label] of [['06:59','closed','営業時間外'], ['07:00','possible','開店予定'], ['07:01','unknown','閉店時刻未定']]) {
    const result = run(`specialOpeningStatus({opensAt:"07:00"}, japanScheduleClock(new Date("2027-01-02T${time}:00+09:00")), true)`);
    equal(result.status + result.label, state + label, time + ' opening time only');
  }
  equal(run('formatSpecialOpeningHours({opensAt:"07:00", note:"例"})'), '07:00から（例）', 'opening time only text');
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
    ['2027-01-01T07:00:00', 'closed', '元日休業'],
    ['2027-01-01T17:59:59.999', 'closed', '元日休業'],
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
  equal(run('noticeText(card.scheduleNotice).includes("07:00〜16:00（スープなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり）")'), true, 'notice says the closing time is the usual one');
  equal(run('shopNoticeOutcome({opensAt:"07:00"})'), '07:00から営業', 'opening time only notice');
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
  equal(run('shopCards.find(item=>item.shop.id===48).scheduleNotice'), null, 'unaffected card has no notice');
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
  setNow('2027-01-02T15:59:59.999+09:00');
  run('refreshHours()');
  equal(run('noticeText(card.scheduleNotice).includes("07:00〜16:00（スープなくなり次第終了。閉店は通常の時刻。早じまいの可能性あり）")'), true, 'reopening notice remains until usual closing');
  setNow('2027-01-02T16:00:00+09:00');
  run('refreshHours()');
  equal(run('card.scheduleNotice.parentElement.hidden'), true, 'reopening notice ends at usual closing');
  equal(run('new Date(specialOpeningEndsAt("2027-01-02",{opensAt:"07:00"},2)).toISOString()'), '2027-01-03T00:00:00.000Z', 'opening time only notice remains all day');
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
  const { markerFor, visibleMarkers } = openTestMap(homareApp);
  const homareMarker = markerFor('ほまれ食堂');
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
  const homareOpeningLabel = '10:30〜16:00';
  const updateHomare = (time) => {
    setHomareNow(time + '+09:00');
    homareRun('refreshHours()');
  };
  for (let day = new Date('2026-12-01'); day <= new Date('2027-01-31'); day.setUTCDate(day.getUTCDate() + 1)) {
    const key = day.toISOString().slice(0, 10);
    equal(homareRun(`Boolean(shopClosureOn(75, "${key}"))`), closedDays.includes(key), key + ' exact closure coverage');
  }
  equal(homareRun('Object.keys(shopSpecialOpenings[75]).join(",")'), announcedOpenDays.join(','), 'two exact opening dates');
  equal(homareRun('homareNotices().length'), 4, 'exclude ordinary Wednesday closures');
  equal(homareRun('homareNoticeText(homareCard.scheduleNotice).filter(text => text === "営業予定 10:30〜16:00").length'),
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
    equal(homareRun('getShopSpecialOpening(75,"' + day + '").hours'), '10:30-16:00', day + ' normal hours');
    for (const time of ['00:00:00', '10:30:00', '12:00:00', '16:00:00', '23:59:59.999']) {
      updateHomare(day + 'T' + time);
      const open = time >= '10:30' && time < '16:00';
      const state = open ? 'possible' : 'closed';
      equal(homareRun('homareCard.status.dataset.state'), state, day + time);
      equal(homareRun('homareCard.status.textContent'), open ? '営業時間内' : '営業時間外', 'Homare status');
      equal(homareRun('homareCard.hours.textContent'), homareOpeningLabel, 'Homare card hours');
      equal(homareRun('homareTimedStatus().status'), state, 'Homare timed diagnosis');
      equal(homareRun('diagnosisHoursDetails(homare, new Date(), homareTimedStatus())[1]'), homareOpeningLabel, 'Homare details');
      equal(mapStatus.hidden, true, 'no unknown-hours warning');
      equal(homareRun('homareNotices().some(entry => entry.startDate === "' + day + '")'), time < '16:00', 'expire at closing');
      getHomareElement('filter-open').click();
      equal(homareRun('homareCard.card.hidden'), !open, 'Homare open filter');
      equal(visibleMarkers.has(homareMarker), open, 'Homare map');
      getHomareElement('filter-all').click();
      equal(visibleMarkers.has(homareMarker), true, 'marker returns');
    }
    equal(homareRun('shopHoursStatus(homare, new Date(), false).status'), 'possible', day + ' date only');
    equal(homareRun('shopHoursStatus(homare, new Date(), false).label'), '営業時間：' + homareOpeningLabel, day + ' date label');
    equal(homareRun('homareRecommendation("' + day + '")'), 75, day + ' lunch recommendation');
  }

  for (const [instant, expiredDay, nextStatus] of [
    ['2026-12-31T00:00:00', '2026-12-30', '休業'],
    ['2027-01-03T00:00:00', '2026-12-31', '営業時間外'],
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
    ['2026-12-30', 'possible', '営業時間内'],
    ['2027-01-01', 'closed', '休業'],
    ['2027-01-03', 'possible', '営業時間内'],
  ]) {
    outage.setNow(day + 'T12:00:00+09:00');
    equal(outage.run('shopHoursStatus(homare, new Date()).status'), state, day + ' known plan independent of holiday API');
    equal(outage.run('shopHoursStatus(homare, new Date()).label'), label, day + ' correct status label during holiday API outage');
  }

  await verifyNewYearHours(false);
  await verifyNewYearHours(true);
  await verifyAssociationCalendar();
  await verifyChainHoursAndProfiles();
  await verifyLastOrderPeriods();
  await verifyDecemberUpdates();
  await verifyShunjitsuName();
  await verifyShunjitsu(false);
  await verifyShunjitsu(true);
  console.log('PASS ' + checks + ' special opening and closure checks');
})().catch(error => { console.error(error); process.exitCode = 1; });
