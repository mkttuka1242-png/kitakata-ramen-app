const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot } = require('./verify.cjs');

const visitedKey = 'kitakata-ramen-visited-v1';
const saved = '[77,92]';
const source = 'https://www.instagram.com/p/DgH6c0wyuUi/';
let checks = 0;

function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}

function loadMap(app, shopName = 'めん処 縁') {
  const pins = [];
  const visible = new Set();
  const layer = { addTo: () => layer, clearLayers: () => visible.clear() };
  const map = { setView: () => map, invalidateSize() {} };
  app.sandbox.L = {
    map: () => map,
    tileLayer: () => ({ on() {}, addTo() {} }),
    layerGroup: () => layer,
    marker(coordinates) {
      const pin = {
        coordinates,
        bindPopup(content) { this.content = content; },
        setOpacity(opacity) { this.opacity = opacity; },
        addTo() { visible.add(this); },
      };
      pins.push(pin);
      return pin;
    },
  };
  for (const file of ['shop-locations.js', 'map-view.js']) {
    app.run(fs.readFileSync(path.join(__dirname, file), 'utf8'));
  }
  app.get('view-map').click();
  app.runTimers();
  const pin = pins.find(entry => entry.content.children[0].textContent === shopName);
  assert.ok(pin);
  return { pin, visible, status: pin.content.children[2] };
}

function panelText(node) {
  return [node.textContent, ...node.children.map(panelText)].join('\n');
}

async function verifyCurrentShopStatus() {
  const stored = '[1,12,54]';
  for (const [id, name, label, state, time] of [
    [1, '赤れんが', '臨時休業中・再開日未定', 'closed', '12:00'],
    [12, '中華料理 春園', '営業状況未確認', 'unknown', '12:00'],
    [54, 'ニーハオ', '営業状況未確認', 'unknown', '18:00'],
  ]) {
    const app = await boot({ stored, now: '2026-12-22T' + time + ':00+09:00', timers: true });
    const { run, get } = app;
    const card = run('const entry = shopCards[' + (id - 1) + ']; entry');
    equal(card.shop.id, id, name + ' listing order');
    equal(card.status.textContent, label, name + ' card');
    equal(card.status.dataset.state, state, name + ' state');
    equal(card.closure.parentElement.hidden, true, name + ' no inferred period');
    equal(card.hours.parentElement.hidden && card.regularClosure.parentElement.hidden, true, name + ' no stale schedule');
    const { pin, visible, status } = loadMap(app, name);
    equal(status.textContent, label, name + ' popup');
    equal(status.hidden, false, name + ' visible status');
    equal(pin.opacity, 1, name + ' visited marker');
    const search = get('shop-search');
    search.value = name;
    search.fire('input');
    equal(!card.card.hidden && visible.has(pin), true, name + ' searchable on list and map');
    for (const filtered of [false, true]) {
      if (filtered) get('filter-open').click();
      equal(run('getRouletteCandidates().some(s => s.id === entry.shop.id)'), false, name + ' roulette ' + filtered);
    }
    equal(card.card.hidden && !visible.has(pin), true, name + ' open filter excludes card and pin');
    equal(run('isOpenNow(entry.shop)'), false, name + ' open now');
    for (const timing of ['now', 'tomorrow-lunch', 'later']) {
      run('visitTiming = "' + timing + '"');
      equal(run('getDiagnosisCandidates().some(s => s.id === entry.shop.id)'), false, name + ' diagnosis ' + timing);
    }
    run('showDiagnosisResult(entry.shop)');
    equal(run('lastDiagnosisShop'), null, name + ' cannot restore a stale recommendation');
    equal(get('count').textContent, '訪問済み 3 / 95 店', name + ' visit count');
    equal(app.storage.get(visitedKey), stored, name + ' visit records unchanged');
    if (id === 1) {
      const notice = panelText(card.scheduleNotice);
      equal(run('getShopClosure(1).startDate'), null, 'no presumed start');
      equal(run('getShopClosure(1).endDate'), null, 'no presumed reopening');
      equal(notice.includes('2026年12月17日告知') && notice.includes('休業開始日不明'), true, 'announcement only');
      equal(/から|null|undefined|NaN/.test(notice), false, 'no false or invalid dates');
      const source = card.scheduleNotice.querySelector('.shop-notice-source');
      equal(source.textContent, '情報源：喜多方老麺会', 'source name only');
      equal(source.children.length, 0, 'no external source link');
      equal(run('getShopClosure(1).sourceUrl'), undefined, 'no external source URL in data');
      equal(run('getShopClosure(1).announcedOn'), '2026-12-17', 'announcement date kept separate');
      get('filter-open').click();
      for (const [instant, announced] of [
        ['2026-12-16T03:00:00Z', false],
        ['2026-12-16T14:59:59.999Z', false],
        ['2026-12-16T15:00:00Z', true],
        ['2026-12-17T03:00:00Z', true],
      ]) {
        app.setNow(instant);
        run('refreshHours()');
        equal(run('Boolean(getShopClosure(1))'), announced, instant + ' closure at JST boundary');
        equal(card.status.textContent === label, announced, instant + ' list status');
        equal(!card.scheduleNotice.parentElement.hidden, announced, instant + ' notice visibility');
        equal(panelText(card.scheduleNotice).includes('喜多方老麺会'), announced, instant + ' source visibility');
        equal(status.textContent, announced ? label : '', instant + ' map status');
        equal(run('getRouletteCandidates().some(s => s.id === 1)'), !announced, instant + ' roulette');
        equal(run('getDiagnosisCandidates().some(s => s.id === 1)'), !announced, instant + ' diagnosis');
        equal(run('getShopClosure(1)?.startDate ?? null'), null, instant + ' no inferred start');
        if (instant.endsWith('03:00:00Z')) {
          equal(run('isOpenNow(entry.shop)'), !announced, instant + ' regular noon hours before announcement');
        }
      }
      equal(run('getShopClosure(1, new Date(NaN))'), null, 'invalid date ignored');
      equal(run('getShopClosure(1, new Date("2027-06-01T12:00:00+09:00")).label'), label, 'open-ended closure');
      equal(run('shopClosures[3].every(p => p.startDate >= "2026-12-30")'), true, 'no expired Namae closure');
      run('shopClosures[1].push({startDate:"2027-02-01", endDate:"2027-02-02", label:"臨時休業"}); refreshHours()');
      equal(card.scheduleNotice.children[0].children.length, 2, 'undated and dated notices sort together');
      equal(panelText(card.scheduleNotice.children[0].children[0]).includes('休業開始日不明'), true, 'undated notice first');
    } else {
      equal(run('getShopClosure(entry.shop.id)'), null, name + ' not a closure');
      equal(run('scheduleForDate(entry.shop, new Date()).status'), 'unknown', name + ' no assumed schedule');
      if (id === 54) {
        equal(card.shop.hours, '17:00-23:00', 'ordinary Nihao hours preserved');
        equal(card.shop.closedDays.join(','), '1', 'ordinary Nihao holiday preserved');
      }
    }
  }
}

async function verifySearchFilters() {
  const app = await boot({ now: '2026-12-21T06:47:00+09:00', stored: '[14]', timers: true });
  const { get, run } = app;
  const { pin, visible } = loadMap(app, '坂内食堂');
  const open = get('filter-open');
  const input = get('shop-search');
  const panel = get('diagnosis-panel');
  const card = run('shopCards.find(c => c.shop.id === 14).card');
  const search = value => { input.value = value; input.fire('input'); };
  function checkState(enabled, found, label) {
    equal(run('openFilter'), enabled, label + ' filter');
    equal(open.classList.contains('active'), enabled, label + ' active button');
    equal(open.attributes['aria-pressed'], String(enabled), label + ' pressed state');
    equal(!card.hidden, found, label + ' card');
    equal(visible.has(pin), found, label + ' pin');
    equal(visible.size, Number(found), label + ' visible pins');
    equal(get('result-count').textContent, '表示中 ' + Number(found) + '店', label + ' count');
    equal(get('map-message').textContent.includes('位置確認済み ' + Number(found) + ' 店'), true, label + ' map count');
  }
  get('area-filter').value = '喜多方（市街地）';
  get('filter-visited').click();
  open.click();
  run('visitTiming = "now"; diagnosisPurpose = "bannai"; finishDiagnosis(pickRecommendedRamenShop())');
  search('　 ');
  checkState(true, false, 'blank input');
  equal(panel.hidden, false, 'blank input keeps guidance');
  search('坂内');
  checkState(false, true, 'search reveals shop before opening');
  equal(panel.hidden && panel.children.length === 0, true, 'entire result panel dismissed');
  equal(run('visitFilter'), 'visited', 'visit filter preserved');
  equal(get('area-filter').value, '喜多方（市街地）', 'area preserved');
  open.click();
  run('refreshHours()');
  checkState(true, false, 'explicit filter persists through refresh');
  search('');
  checkState(true, false, 'clearing search does not cancel explicit filter');
  equal(panel.hidden, true, 'result stays hidden');
  search('坂内食堂');
  checkState(false, true, 'next search');
  app.setNow('2026-12-21T07:00:00+09:00');
  run('refreshHours()');
  open.click();
  checkState(true, true, 'user can re-enable filter after opening');
}

(async () => {
  await verifyCurrentShopStatus();
  await verifySearchFilters();
  const app = await boot({ stored: saved, now: '2026-11-29T12:00:00+09:00', timers: true });
  const { run } = app;
  const card = app.shopCard(76);
  const status = card.querySelector('.open-status');
  run('const en = shopData.find(shop => shop.id === 77);');
  const closure = "(getShopClosure(77)?.label ?? '')";
  const recommendationHasEn = 'getDiagnosisCandidates().some(shop => shop.id === 77)';
  const rouletteHasEn = 'getRouletteCandidates().some(shop => shop.id === 77)';
  equal(run('shopData.length'), 95, 'registration count');
  equal(run('new Set(shopData.map(shop => shop.id)).size'), 95, 'unique shop IDs');
  equal(run('visited.includes(77)'), true, 'existing visit loaded');
  equal(run('shopClosures[77][0].type'), 'temporary', 'temporary closure category');
  equal(run('shopClosures[77][1].type'), 'winter', 'winter closure category');
  equal(run('shopClosures[77].every(period => period.sourceUrl === ' + JSON.stringify(source) + ')'), true, 'source metadata');
  equal(run('shopClosures[77].every(period => period.checkedOn === "2026-11-25")'), true, 'date checked metadata');
  equal(run('shopClosures[77][1].endDate'), null, 'reopening is unknown');
  equal(run('shopHoursStatus(en, new Date()).status'),
    run('shopHoursStatus({ ...en, id: 0 }, new Date()).status'), 'November 29 uses the ordinary schedule');
  equal(run(recommendationHasEn), true, 'diagnosis can consider ID 77 before closure');
  equal(run(rouletteHasEn), true, 'roulette can consider ID 77 before closure');

  const { pin, visible, status: popupStatus } = loadMap(app);
  equal(visible.has(pin), true, 'existing map pin visible');
  equal(popupStatus.hidden, true, 'no closure label before the closure');
  equal(pin.opacity, 1, 'visited pin retains its appearance');
  const search = app.get('shop-search');
  search.value = 'めん処 縁';
  search.fire('input');
  equal(app.get('result-count').textContent, '表示中 1店', 'shop searchable before closure');

  const periods = [
    ['2026-11-29T14:59:59.999Z', ''],
    ['2026-11-29T15:00:00.000Z', '休業'],
    ['2026-11-30T14:59:59.999Z', '休業'],
    ['2026-11-30T15:00:00.000Z', '冬期休業'],
    ['2026-12-31T15:00:00.000Z', '冬期休業'],
    ['2027-05-15T03:00:00.000Z', '冬期休業'],
  ];
  for (const [instant, label] of periods) {
    app.setNow(instant);
    run('refreshHours()');
    equal(run(closure), label, 'closure at ' + instant);
    equal(popupStatus.hidden, !label, 'popup visibility at ' + instant);
    equal(popupStatus.textContent, label, 'popup label at ' + instant);
    equal(visible.has(pin), true, 'pin remains in map search at ' + instant);
    equal(card.hidden, false, 'card remains in search at ' + instant);
    if (!label) continue;
    equal(status.textContent, label, 'card label at ' + instant);
    equal(run('isOpenNow(en)'), false, 'open now at ' + instant);
    equal(run('shopHoursStatus(en, new Date(), false).label'), label, 'date-only decision at ' + instant);
    equal(run(rouletteHasEn), false, 'roulette exclusion at ' + instant);
    app.get('filter-open').click();
    equal(card.hidden, true, 'open filter hides card at ' + instant);
    equal(visible.has(pin), false, 'open filter hides pin at ' + instant);
    app.get('filter-open').click();
    equal(visible.has(pin), true, 'clearing the open filter restores pin at ' + instant);
  }

  app.setNow('2026-11-29T12:00:00+09:00');
  run('visitTiming = "tomorrow-lunch"');
  equal(run(recommendationHasEn), false, 'tomorrow diagnosis excludes the coming closure');
  run('visitTiming = "later"');
  equal(run(recommendationHasEn), true, 'undated diagnosis before closure');
  app.setNow('2026-12-01T12:00:00+09:00');
  equal(run(recommendationHasEn), false, 'undated diagnosis during closure');
  equal(run('getDiagnosisCandidates().map((_, i, shops) => { Math.random = () => (i + 0.5) / shops.length; return pickRecommendedRamenShop().id; }).includes(77)'),
    false, 'all undated recommendation slots exclude ID 77');

  run('diagnosisNearbyNames.push(en.name); diagnosisRelatedNames.push(en.name);');
  for (const kind of ['nearby', 'related']) {
    run('showDiagnosisAlternatives(' + JSON.stringify(kind) + ')');
    equal(panelText(app.get('diagnosis-panel')).includes('めん処 縁'), false, kind + ' alternatives exclude closures');
  }
  run('const bannai = shopData.find(shop => shop.name === "坂内食堂");');
  run('shopClosures[bannai.id] = shopClosures[77]; diagnosisPurpose = "bannai";');
  equal(run('pickRecommendedRamenShop()?.diagnosisClosed'), true, 'requested closed shop is flagged for alternate guidance');
  equal(run('pickRecommendedRamenShop({ another: true })?.id === bannai.id'), false, 'alternate recommendation excludes a closed shop');
  run('showDiagnosisResult(bannai)');
  equal(panelText(app.get('diagnosis-panel')).includes('坂内食堂'), false, 'a stale result cannot reopen a closed recommendation');
  run('delete shopClosures[bannai.id]; diagnosisPurpose = null;');

  const rouletteButton = app.get('start-roulette');
  const panel = app.get('diagnosis-panel');
  run('const enCandidates = getRouletteCandidates(new Date("2026-11-29T14:59:59.999Z")); const enDraw = (enCandidates.findIndex(shop => shop.id === 77) + 0.5) / enCandidates.length; Math.random = () => enDraw;');
  rouletteButton.click();
  let spin;
  while ((spin = app.takeNextTimer())) {
    spin();
    equal(panelText(panel).includes('めん処 縁'), false, 'closed shop excluded from roulette frame and result');
  }
  equal(panelText(panel).includes('本日の運命のお店'), true, 'roulette completes');

  app.setNow('2026-11-29T14:59:59.999Z');
  equal(run('pickRandomRamenShop().id'), 77, 'original draw would select ID 77');
  rouletteButton.click();
  app.setNow('2026-11-29T15:00:00.000Z');
  while ((spin = app.takeNextTimer())) {
    spin();
    equal(panelText(panel).includes('めん処 縁'), false, 'a closure starting during the spin invalidates the original draw');
  }
  equal(panelText(panel).includes('本日の運命のお店'), true, 'roulette completes after the boundary');
  equal(rouletteButton.disabled, false, 'roulette can run again');

  const outage = await boot({ fail: true, now: '2026-12-01T03:00:00Z' });
  equal(outage.shopCard(76).querySelector('.open-status').textContent, '冬期休業', 'closure takes precedence when holiday data fails');
  run('shopClosures[77][1].endDate = "2027-03-31"');
  app.setNow('2027-03-31T14:59:59.999Z');
  equal(run(closure), '冬期休業', 'known end date is inclusive');
  app.setNow('2027-03-31T15:00:00.000Z');
  run('refreshHours()');
  equal(run(closure), '', 'normal decision resumes the day after the end date');
  equal(popupStatus.hidden, true, 'map no longer shows a closure after reopening');
  equal(run(rouletteHasEn), true, 'reopened shop returns to roulette');
  equal(app.get('count').textContent, '訪問済み 2 / 95 店', 'visit count and denominator unchanged');
  equal(app.get('shops').children.length, 95, 'all cards retained');
  equal(card.classes.has('visited'), true, 'visit state remains visible');
  equal(app.storage.get(visitedKey), saved, 'storage value is unchanged');
  const relocation = await boot({ stored: '[55,92]', now: '2026-12-26T14:59:59.999Z', timers: true });
  const relocatedName = '長谷川商店';
  const openingLabel = '営業予定（営業時間は確認中）';
  const address = '福島県喜多方市字町田8257-5';
  const mapQuery = '37.6455887,139.8684592';
  const relocatedCard = relocation.shopCard(54);
  const row = label => relocatedCard.querySelector('.shop-details').children
    .find(detail => detail.children[0].textContent === label);
  equal(relocatedCard.dataset.shopId, '55', 'relocated shop keeps ID 55');
  equal(relocatedCard.querySelector('.shop-name').textContent, relocatedName, 'official shop name');
  equal(row('住所').children[1].textContent, address, 'new address on card');
  equal(relocation.run('getShopClosure(55)'), null, 'relocation preparation is no longer registered');
  const relocatedMap = loadMap(relocation, relocatedName);
  equal(relocatedMap.pin.coordinates.join(','), mapQuery, 'pin uses verified coordinates');
  equal(relocatedMap.pin.content.children[1].textContent, address, 'new address on pin');
  const popupUrl = new URL(relocatedMap.pin.content.children[3].href);
  equal(popupUrl.searchParams.get('query'), mapQuery, 'popup uses coordinates');
  equal(popupUrl.searchParams.has('query_place_id'), false, 'popup does not resolve stale place ID');
  relocatedCard.querySelector('.map-button').click();
  equal(relocation.sandbox.opened[0][0], popupUrl.href, 'card and popup open the same link');
  equal(relocation.run('delete window.shopLocations[55]; getShopMapUrl(shopData[54])'), null, 'missing coordinates never fall back to name search');
  equal(relocation.get('count').textContent, '訪問済み 2 / 95 店', 'previous visit remains counted');
  equal(relocation.get('shops').children.length, 95, 'relocated shop keeps the listing count');
  equal(relocatedMap.pin.opacity, 1, 'prior visit carries over to new pin');
  equal(relocation.storage.get(visitedKey), '[55,92]', 'previous visits need no migration');

  const relocatedStatus = relocatedCard.querySelector('.open-status');
  for (const [instant, label, state] of [
    ['2026-12-27T00:00:00', openingLabel, 'open'], ['2026-12-28T12:00:00', openingLabel, 'open'],
    ['2026-12-30T23:59:59', openingLabel, 'open'], ['2026-12-31T00:00:00', '休業', 'closed'],
    ['2026-12-31T23:59:59', '休業', 'closed'], ['2027-01-01T00:00:00', '営業情報確認中', 'unknown'],
    ['2027-01-12T12:00:00', '営業情報確認中', 'unknown'],
  ]) {
    relocation.setNow(new Date(instant + '+09:00').toISOString());
    relocation.run('refreshHours()');
    equal(relocatedStatus.textContent, label, instant + ' status on card');
    equal(relocatedMap.status.textContent, state === 'unknown' ? '' : label, instant + ' status on pin');
    equal(relocatedMap.status.hidden, state === 'unknown', instant + ' pin notice');
    equal(row('営業時間').hidden, false, instant + ' hours row shown');
    equal(row('営業時間').children[1].textContent, state === 'open' ? openingLabel : '確認中', instant + ' hours stay unconfirmed');
    equal(relocation.run('Boolean(getShopClosure(55))'), state === 'closed', instant + ' closed only on December 31');
    equal(relocation.run('isOpenNow(shopData[54])'), false, instant + ' never confirmed as open');
    equal(relocation.run('getRouletteCandidates(new Date(), true).some(shop => shop.id === 55)'), false, instant + ' excluded from open-only roulette');
    equal(relocation.run('getRouletteCandidates(new Date(), false).some(shop => shop.id === 55)'), state !== 'closed', instant + ' roulette without the open filter');
    relocation.run('visitTiming = "now"');
    equal(relocation.run('getDiagnosisCandidates().some(shop => shop.id === 55)'), state !== 'closed', instant + ' diagnosis candidate');
    relocation.get('filter-open').click();
    equal(relocatedCard.hidden, true, instant + ' open filter hides the shop');
    equal(relocatedMap.visible.has(relocatedMap.pin), false, instant + ' open filter hides the pin');
    relocation.get('filter-open').click();
    equal(relocatedCard.hidden, false, instant + ' all shops filter restores the shop');
    equal(relocatedMap.visible.has(relocatedMap.pin), true, instant + ' all shops filter restores the pin');
  }
  // 移転準備の登録がなくなっても、今後の移転に使う表示の仕組みを検査し続ける。
  relocation.run('shopClosures[55].push({ type: "relocation", label: "移転準備の検査", startDate: "2027-02-01", endDate: "2027-02-02" })');
  relocation.setNow('2027-02-01T03:00:00.000Z');
  relocation.run('refreshHours()');
  equal(relocatedStatus.textContent, '移転準備の検査', 'relocation type on card');
  equal(relocatedMap.status.textContent, '移転準備の検査', 'relocation type on pin');
  equal(row('営業時間').hidden, true, 'hours hidden during relocation');
  equal(row('定休日').hidden, true, 'regular holidays hidden during relocation');
  equal(relocation.run('getRouletteCandidates(new Date(), false).some(shop => shop.id === 55)'), false, 'relocating shop excluded from roulette');
  for (const timing of ['now', 'tomorrow-lunch', 'later']) {
    relocation.run('visitTiming = "' + timing + '"');
    equal(relocation.run('getDiagnosisCandidates().some(shop => shop.id === 55)'), false, 'relocating shop excluded from ' + timing + ' diagnosis');
  }
  relocation.setNow('2027-02-02T15:00:00.000Z');
  relocation.run('refreshHours()');
  equal(relocation.run('getShopClosure(55)'), null, 'relocation ends at midnight JST');
  equal(row('営業時間').hidden, false, 'hours return after relocation');
  equal(relocation.storage.get(visitedKey), '[55,92]', 'visit retained after relocation');
  console.log('PASS ' + checks + ' closure and relocation checks (Node VM + DOM/Leaflet stubs)');
})().catch(error => { console.error(error); process.exitCode = 1; });
