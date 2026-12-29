const assert = require('node:assert/strict');
const { boot } = require('./verify.cjs');

const profileKey = 'kitakata-ramen-diagnosis-profile-v1';
const visitKey = 'kitakata-ramen-visited-v1';
const skipped = '{"visits":null,"ramen":null}';
const notice = '営業時間内でも、混雑状況によっては入店までお待ちいただく場合があります。待ち時間や空席状況はわかりません。臨時休業や売り切れにより、営業状況が異なる場合があります。';
const finalComments = {
  bannai: '食べたいときに、食べたいお店で食べられる。それもまた、旅の幸運。',
  morning: '朝からラーメン？ 喜多方では珍しくありません。',
  classic: '喜多方ラーメンに王道はあれど、正解は一つにあらず。',
  quick: 'ラーメンは逃げません。売り切れることはありますが。',
  queue: '行列を避けて入ってみたお店が、実は自分の好みに合っていた……なんてこともあります。',
};
const now = '2026-12-01T12:00:00+09:00';
let checks = 0;

function equal(actual, expected, label) {
  assert.deepEqual(actual, expected, label);
  checks++;
}

function check(value, label) {
  assert.ok(value, label);
  checks++;
}

function diagnosisUI(app) {
  const panel = app.get('diagnosis-panel');
  const click = (selector, dataset) => panel.fire('click', {
    target: { closest: name => name === selector ? { dataset } : null },
  });
  const action = (diagnosisAction, diagnosisValue) =>
    click('button[data-diagnosis-action]', { diagnosisAction, diagnosisValue });
  const timing = visitTiming => click('button[data-visit-timing]', { visitTiming });
  return {
    panel, action, timing,
    submitLater: (day, slot) => panel.fire('submit', {
      preventDefault() {},
      target: { id: 'diagnosis-later-form', elements: { day: { value: day }, slot: { value: slot } } },
    }),
    start: () => app.get('start-diagnosis').click(),
    purpose: value => {
      if (value === 'classic' || value === 'bannai') {
        action('purpose', 'classic');
        action('classic-shop', value);
      } else {
        action('purpose', value);
      }
    },
    condition: (diagnosisCondition, checked) => panel.fire('change', {target: {dataset: {diagnosisCondition}, checked}}),
    press: text => {
      const button = panel.children.find(child => child.textContent === text);
      assert.ok(button, text + ' is present');
      button.click();
    },
    html: () => panel.innerHTML,
    texts: () => {
      const contents = element => [element.textContent, ...element.children.flatMap(contents)];
      return panel.children.flatMap(contents);
    },
  };
}

async function verifyOpeningGuidance() {
  const app = await boot({ now: '2026-12-21T06:29:00+09:00', profile: skipped, stored: '[14,40]' });
  const { run, get, setNow } = app;
  const ui = diagnosisUI(app);
  ui.start();
  ui.timing('now');
  ui.purpose('bannai');
  get('filter-open').click();
  const card = run('shopCards.find(c => c.shop.id === 14)');
  for (const [time, text, open] of [
    ['06:29:59.999', 'ご希望の時間は営業時間外です。', false],
    ['06:30:00', 'まもなく開店（あと30分）', false],
    ['06:47:00', 'まもなく開店（あと13分）', false],
    ['06:59:59.999', 'まもなく開店（あと1分）', false],
    ['07:00:00', '現在、営業時間内です。', true],
  ]) {
    setNow('2026-12-21T' + time + '+09:00');
    run('refreshHours()');
    check(ui.texts().includes(text) && ui.texts().includes(notice), time + ' live guidance and disclaimer');
    equal(card.card.hidden, !open, time + ' listing filter unchanged');
    equal(card.status.textContent, open ? '営業時間内' : '営業時間外', time + ' listing label');
    equal(run('getRouletteCandidates().some(s => s.id === 14)'), open, time + ' filtered roulette');
  }
  equal(app.analyticsEvents.filter(([event]) => event === 'diagnosis_result').length, 1, 'refresh does not submit diagnosis again');

  setNow('2026-12-21T06:47+09:00');
  ui.start();
  ui.timing('now');
  ui.purpose('classic');
  check(ui.texts().includes('まもなく開店（あと13分）') && !ui.texts().includes('あなたにおすすめのお店'),
    'no open classic match gives opening guidance only');
  check(run('lastDiagnosisShop.diagnosisOpeningSoon && !isOpenNow(lastDiagnosisShop)'), 'guidance is not an open match');
  const previousId = run('lastDiagnosisShop.id');
  ui.press('同じ条件で別のお店を探す');
  check(run('lastDiagnosisShop.diagnosisOpeningSoon') && run('lastDiagnosisShop.id') !== previousId,
    'next guidance avoids repeats');
  ui.start();
  ui.timing('now');
  ui.purpose('local');
  equal(run('lastDiagnosisShop.id'), 2, 'local guidance respects local evidence');
  ui.start();
  ui.timing('now');
  ui.purpose('quick');
  check(run('isOpenNow(lastDiagnosisShop)'), 'available open shops still have priority');

  const message = (id, time, timing = 'now') => {
    setNow(time + '+09:00');
    return run(`diagnosisOpeningMessage(diagnosisShopStatus(shopData.find(s => s.id === ${id}), new Date(), true), new Date(), "${timing}")`);
  };
  equal(message(14, '2026-12-23T06:47'), 'ご希望の日は定休日です。', 'weekly closure');
  equal(message(14, '2027-01-01T06:47'), '本日は元日休業です。', 'holiday closure');
  equal(message(14, '2026-12-30T06:47'), 'まもなく開店（あと13分）', 'special opening overrides weekly closure');
  equal(message(45, '2026-12-27T07:15'), 'ご希望の時間は営業時間外です。', 'no fallback to regular opening');
  equal(message(45, '2026-12-27T07:45'), 'まもなく開店（あと15分）', 'special start wins');
  equal(message(2, '2027-01-02T06:47'), 'まもなく開店（あと13分）', 'known start with unknown close');
  equal(message(4, '2026-12-23T10:45'), 'まもなく開店（あと15分）', 'second service');
  equal(message(14, '2026-12-21T06:47', 'later'), 'ご希望の時間は営業時間外です。', 'date lookup is not now');
  equal(message(62, '2026-12-31T09:45'), 'まもなく開店（あと15分）', 'Lala regular hours apply');
  for (const [id, time] of [[85, '2027-01-06T10:45'],
    [6, '2026-12-21T10:45'], [1, '2026-12-21T10:45'], [14, '2030-12-02T06:47']]) {
    check(!message(id, time).includes('まもなく'), id + ' unconfirmed information ' + time);
  }
  setNow('2026-12-27T07:45+09:00');
  run('showDiagnosisAlternatives("related")');
  check(ui.texts().includes('香福 — まもなく開店（あと15分）'), 'related shop opening');
  const input = get('shop-search');
  input.value = '香福';
  input.fire('input');
  check(ui.panel.hidden && !ui.panel.children.length, 'search closes alternatives');
  input.value = '';
  input.fire('input');
  run('refreshHours()');
  check(ui.panel.hidden && !ui.panel.children.length, 'empty search and hours refresh cannot revive a result');
  equal(run('lastDiagnosisShop === null && lastDiagnosisComment === null && shownDiagnosisShops.size === 0'), true, 'old result cleared');
  equal(app.storage.get(visitKey), '[14,40]', 'search preserves visit data');
  equal(app.storage.get(profileKey), skipped, 'search preserves profile');
  ui.start();
  input.value = '喜一';
  input.fire('input');
  check(!ui.panel.hidden && ui.html().includes('data-visit-timing'), 'search leaves new questions intact');
  ui.timing('now');
  ui.purpose('auto');
  check(!ui.panel.hidden && ui.texts().includes('あなたにおすすめのお店'), 'fresh result after search');
  input.value = '坂内';
  input.fire('input');
  check(ui.panel.hidden && !ui.panel.children.length, 'search closes ordinary result');
  run('showDiagnosisResult(null)');
  input.fire('input');
  check(ui.panel.hidden && !ui.panel.children.length, 'search closes no-match result');
  get('start-roulette').click();
  input.fire('input');
  check(!ui.panel.hidden, 'search preserves unrelated roulette');
}

(async () => {
  await verifyOpeningGuidance();
  const app = await boot({ now, stored: '[2,14,92]' });
  const ui = diagnosisUI(app);
  ui.start();
  check(ui.html().includes('喜多方市を訪れたこと'), 'first visit question');
  check(ui.html().includes('地元・近隣に住んでいる') && ui.html().includes('今回が初めて'), 'all visit options offered');
  check(ui.html().includes('初回だけ2つの質問をします。') && ui.html().includes('あとから変更できます。'), 'small intro and local storage explanation');
  check(ui.html().includes('質問 1/2') && /<progress[^>]*value="1" max="2"/.test(ui.html()), 'first step progress');
  check(ui.html().includes('2つの質問を省略して診断へ進む') && !ui.html().includes('一つ前に戻る'), 'first question can skip all and has no dead back');
  ui.action('visits', 'first');
  check(ui.html().includes('喜多方ラーメンを食べたこと'), 'food experience asked separately');
  equal(app.storage.has(profileKey), false, 'first answer is still a draft');
  check(ui.html().includes('質問 2/2') && /<progress[^>]*value="2" max="2"/.test(ui.html()), 'second step progress');
  check(ui.html().includes('この質問に答えずに進む') && !ui.html().includes('2つの質問を省略して診断へ進む'), 'second step only skips that answer');
  ui.action('profile-visits');
  check(ui.html().includes('data-diagnosis-value="first" aria-pressed="true"'), 'back retains draft');
  ui.action('visits', 'frequent');
  ui.action('ramen', 'many');
  equal(JSON.parse(app.storage.get(profileKey)), { visits: 'frequent', ramen: 'many' }, 'two answers saved separately');
  check(ui.html().includes('data-visit-timing="now"'), 'timing follows the profile');
  ui.action('profile-ramen');
  check(ui.html().includes('data-diagnosis-value="many" aria-pressed="true"'), 'initial timing screen can go back to food experience');
  ui.action('ramen', 'many');
  ui.start();
  check(ui.html().includes('初回の回答を変更する'), 'repeat diagnosis skips onboarding');
  check(!ui.html().includes('一つ前に戻る'), 'repeat timing has no dead back');
  ui.action('profile');
  ui.action('visits', 'local');
  ui.action('profile-visits');
  ui.action('cancel-profile');
  equal(JSON.parse(app.storage.get(profileKey)).visits, 'frequent', 'cancelling edit preserves prior answers');
  ui.action('profile');
  ui.action('visits');
  ui.action('ramen', 'outside');
  equal(JSON.parse(app.storage.get(profileKey)), { visits: null, ramen: 'outside' }, 'individual skip and edits saved');
  equal(app.storage.get(visitKey), '[2,14,92]', 'profile never overwrites visit storage');
  const reloaded = diagnosisUI(await boot({ now, profile: app.storage.get(profileKey) }));
  reloaded.start();
  check(reloaded.html().includes('data-visit-timing="now"'), 'persisted profile skips onboarding after reload');

  const firstRun = await boot({ now, profile: '{"visits":"invalid","ramen":null}' });
  const skip = diagnosisUI(firstRun);
  skip.start();
  check(skip.html().includes('2つの質問を省略して診断へ進む'), 'malformed profile prompts again');
  skip.action('skip-profile');
  equal(firstRun.storage.get(profileKey), skipped, 'skip remembered');
  skip.start();
  check(skip.html().includes('初回の回答を変更する'), 'skipping is not asked again');
  const partial = await boot({ now });
  const partialUI = diagnosisUI(partial);
  partialUI.start();
  partialUI.action('visits', 'first');
  partialUI.action('ramen');
  equal(JSON.parse(partial.storage.get(profileKey)), { visits: 'first', ramen: null }, 'skipping second question keeps first answer');
  const blocked = await boot({ now, blocked: true });
  const blockedUI = diagnosisUI(blocked);
  blockedUI.start();
  blockedUI.action('skip-profile');
  check(blockedUI.html().includes('端末に保存できなかった'), 'unavailable persistence explained');
  blockedUI.start();
  check(blockedUI.html().includes('data-visit-timing="now"'), 'diagnosis continues with in-memory profile');

  ui.timing('tomorrow');
  ui.timing('tomorrow-lunch');
  ui.condition('children', true);
  ui.action('back-from-purpose');
  check(ui.html().includes('tomorrow-lunch'), 'back returns to tomorrow time');
  ui.action('timing');
  check(ui.html().includes('data-visit-timing="tomorrow"'), 'back from tomorrow returns to timing');
  ui.timing('later');
  ui.timing('undecided');
  check(ui.html().includes('data-diagnosis-condition="children" checked'), 'conditions survive back navigation');
  equal((ui.html().match(/data-diagnosis-action="purpose"/g) || []).length, 6, 'six purpose choices');
  check(!ui.html().includes('坂内食堂に行きたい'), 'top-level choices omit Bannai');
  for (const label of ['お店選びの希望条件（任意）','複数選べます','行列や待ち時間が長いのは避けたい','子ども連れで利用したい','まだ行ったことのないお店に行きたい']) {
    check(ui.html().includes(label), 'purpose and conditions text: ' + label);
  }
  check(!ui.html().includes('犬連れ'), 'dog condition hidden in winter');
  ui.condition('children', false);

  for (const [instant, shown] of [
    ['2026-11-30T23:59:59', true], ['2026-12-01T00:00:00', false], ['2027-01-15T12:00:00', false],
    ['2027-02-28T23:59:59', false], ['2027-03-01T00:00:00', true], ['2027-07-01T12:00:00', true],
    ['2027-12-01T00:00:00', false], ['2028-02-29T23:59:59', false], ['2028-03-01T00:00:00', true],
  ]) {
    const season = await boot({ now: instant + '+09:00', profile: skipped });
    const s = diagnosisUI(season);
    s.start();
    s.timing('undecided');
    equal(s.html().includes('犬連れで利用したい'), shown, instant + ' dog condition choice');
    for (const label of ['子ども連れで利用したい', '行列や待ち時間が長いのは避けたい']) {
      check(s.html().includes(label), instant + ' keeps ' + label);
    }
    s.condition('dog', true);
    s.action('back-from-purpose');
    s.timing('undecided');
    equal(s.html().includes('data-diagnosis-condition="dog" checked'), shown, instant + ' dog choice after back navigation');
    s.purpose('auto');
    equal(s.texts().some(text => text.includes('犬と一緒に入れるかはわかりません')), shown, instant + ' dog notice in result');
  }

  const classicFlow = await boot({ now, profile: skipped });
  const c = diagnosisUI(classicFlow);
  classicFlow.run('Math.random=()=>0.8');
  c.start();
  c.timing('now');
  c.condition('queue', true);
  c.action('purpose','bannai');
  check(c.html().includes('どんなお店をお探しですか？') && classicFlow.run('lastDiagnosisShop===null'), 'Bannai is not a top-level purpose');
  c.action('purpose','classic');
  check(c.html().includes('行きたいお店は決まっていますか？'), 'classic opens the follow-up');
  check(c.html().includes('坂内食堂に行きたい') && c.html().includes('特に決まっていない・おまかせ'), 'follow-up shows both choices');
  equal(classicFlow.analyticsEvents.map(event=>event[0]), ['diagnosis_start'], 'no result or result event until a choice is made');
  c.action('back-from-classic');
  check(c.html().includes('data-diagnosis-condition="queue" checked') && classicFlow.run('visitTiming==="now"'), 'back retains conditions and timing');
  c.action('purpose','classic');
  c.action('classic-shop','classic');
  check([2,14,26].includes(classicFlow.run('lastDiagnosisShop.id')) && classicFlow.run('diagnosisPurpose==="classic"'), 'undecided shop uses classic selection');
  equal(classicFlow.analyticsEvents.filter(event=>event[0]==='diagnosis_result').length, 1, 'classic completion records only one result');

  const expiring = await boot({ now:'2026-12-01T14:59:59+09:00', profile: skipped });
  const expiringUI = diagnosisUI(expiring);
  expiringUI.start();
  expiringUI.timing('today-lunch');
  expiringUI.action('purpose','classic');
  expiring.setNow('2026-12-01T15:00:00+09:00');
  expiringUI.action('classic-shop','bannai');
  check(expiringUI.html().includes('いつラーメンを食べに行きますか？') &&
    !expiring.analyticsEvents.some(event=>event[0]==='diagnosis_result'), 'expired time is reselected during the follow-up');

  const choices = await boot({ now, profile: skipped, stored: '[2,14,92]' });
  const flow = diagnosisUI(choices);
  choices.run('Math.random=()=>0.8');
  flow.start();
  flow.timing('now');
  flow.purpose('new');
  const first = choices.run('lastDiagnosisShop.id');
  check(![2,14,92].includes(first), 'new purpose avoids recorded visits');
  check(flow.texts().some(text => text.includes('訪問記録にまだない')), 'new purpose explains reasoning');
  check(flow.texts().includes('あなたにおすすめのお店'), 'shop heading');
  check(flow.texts().includes('希望日時') && flow.texts().includes('営業予定') &&
    flow.texts().includes('現在、営業時間内です。'), 'shows requested timing and current schedule');
  check(flow.texts().includes('営業時間'), 'shows hours');
  check(flow.texts().includes('定休日'), 'shows regular closure');
  check(flow.texts().includes('このお店をおすすめした理由'), 'recommendation reason separate from hours');
  equal(flow.texts().filter(text => text === notice).length, 1, 'shows one hours notice');
  equal(flow.panel.children.at(-1).textContent, notice, 'notice is last');
  check(flow.texts().indexOf('同じ条件で別のお店を探す') < flow.texts().indexOf('条件を変更する'), 'same-conditions action appears first');
  equal(flow.panel.children.find(el => el.textContent === 'Googleマップで見る').href,
    choices.run('getShopMapUrl(lastDiagnosisShop)'), 'map is the existing shop link');
  flow.press('Googleマップで見る');
  equal(choices.analyticsEvents.at(-1), ['map_click'], 'map counted without sending shop details');
  flow.press('同じ条件で別のお店を探す');
  const second = choices.run('lastDiagnosisShop.id');
  check(second !== first && ![2,14,92].includes(second), 'another recommendation uses same criteria without repeats');
  equal(choices.run('visitTiming'), 'now', 'draw again preserves timing');
  flow.press('条件を変更する');
  check(flow.html().includes('data-visit-timing="now"'), 'change returns to timing');
  equal(choices.storage.get(visitKey), '[2,14,92]', 'selection never changes visit data');

  flow.timing('now');
  flow.purpose('classic');
  check([2,14,26].includes(choices.run('lastDiagnosisShop.id')), 'classic relies on attributed stores');
  check(!flow.texts().includes('推薦理由の出典を見る'), 'source link hidden from customer');
  check(choices.run('lastDiagnosisShop.diagnosisSource.startsWith("https://")'), 'source preserved internally');
  flow.press('条件を変更する');
  flow.timing('now');
  flow.purpose('local');
  check([2,3].includes(choices.run('lastDiagnosisShop.id')), 'local filters by evidence and known hours');
  flow.press('条件を変更する');
  flow.timing('now');
  flow.purpose('crawl');
  check(choices.run('diagnosisShopDistance(lastDiagnosisShop,lastDiagnosisShop.diagnosisCompanion) <= 800'), 'crawl shops have nearby coordinates');
  equal(flow.texts().filter(t => t === 'Googleマップで見る').length, 2, 'both crawl shops have maps');
  check(flow.texts().some(t => t.includes('直線距離') && t.includes('移動経路')), 'crawl distinguishes straight-line distance and route');
  check(choices.run('[lastDiagnosisShop,lastDiagnosisShop.diagnosisCompanion].every(s=>diagnosisShopStatus(s,getVisitDate(),true).status==="possible")'),
    'both crawl shops eligible for chosen time');

  const quick = await boot({ now: '2026-12-01T10:00:00+09:00', profile: skipped });
  const q = diagnosisUI(quick);
  quick.run('Math.random=()=>0.8');
  q.start();
  q.timing('today-lunch');
  q.condition('children', true);
  q.condition('dog', true);
  q.condition('queue', true);
  q.purpose('quick');
  check(quick.run('diagnosisShopStatus(lastDiagnosisShop,new Date(),true).status==="possible"'), 'quick prefers already-open stores that also match selected time');
  check(q.texts().some(text => text.includes('待ち時間や空席状況はわかりません')), 'queue uncertainty reported');
  check(q.texts().some(text => text.includes('お子さま連れで利用できるかはわかりません')), 'child conditions reported');
  check(!q.texts().some(text => text.includes('犬と一緒に')), 'dog notice hidden in winter');
  q.press('条件を変更する');
  q.timing('later');
  q.timing('undecided');
  q.purpose('quick');
  equal(quick.run('lastDiagnosisShop'), null, 'quick with no date does not pretend a shop is open');
  check(q.texts().some(text => text.includes('今から食べに行く')), 'quick with no date guides user to current time');
  equal(quick.analyticsEvents.every(event => event.length === 1), true, 'no profile, companion or conditions passed to analytics');

  const automatic = await boot({ now, profile: '{"visits":"first","ramen":"none"}', stored: '[2,14,26]' });
  const a = diagnosisUI(automatic);
  automatic.run('Math.random=()=>0.7');
  a.start();
  a.timing('now');
  a.purpose('auto');
  check([2,14,26].includes(automatic.run('lastDiagnosisShop.id')), 'auto uses first-time profile to prefer classic');
  automatic.run('diagnosisProfile = {visits:"local",ramen:"many"}; shownDiagnosisShops.clear();');
  check(![2,14,26].includes(automatic.run('pickRecommendedRamenShop().id')), 'auto uses broad food experience to prefer unrecorded');
  automatic.run('diagnosisProfile = {visits:"frequent",ramen:"some"};');
  check([2,3].includes(automatic.run('pickRecommendedRamenShop().id')), 'auto uses visit experience and local evidence');

  const bannai = await boot({ now: '2026-12-02T12:00:00+09:00', profile: skipped });
  const b = diagnosisUI(bannai);
  bannai.run('Math.random=()=>0');
  b.start();
  b.timing('now');
  b.purpose('bannai');
  equal(bannai.run('lastDiagnosisShop.id'), 14, 'requested Bannai prioritized');
  check(bannai.run('lastDiagnosisShop.diagnosisClosed'), 'Bannai weekly closure flagged');
  equal(b.panel.children.filter(element => element.dataset.diagnosisAlternative).length, 3, 'Bannai alternatives retained');
  equal(b.panel.children.filter(element => element.className === 'diagnosis-comment').length, 0, 'closed result omits jokes');
  b.press('同じ条件で別のお店を探す');
  check(bannai.run('lastDiagnosisShop.id !== 14'), 'Bannai alternate uses other shops');
  const unavailable = await boot({ now, fail: true, profile: skipped });
  const n = diagnosisUI(unavailable);
  unavailable.run('Math.random=()=>0');
  n.start();
  n.timing('now');
  n.purpose('bannai');
  check(unavailable.run('lastDiagnosisShop.diagnosisUnknown'), 'failed holiday data keeps Bannai unknown');
  check(n.texts().includes('営業予定を確認できませんでした。') && n.texts().some(t => t.includes('お店へお尋ね')), 'unknown result offers practical guidance');
  equal(n.panel.children.filter(element => element.className === 'diagnosis-comment').length, 0, 'unknown result omits jokes');
  n.press('条件を変更する');
  n.timing('now');
  n.purpose('auto');
  equal(unavailable.run('lastDiagnosisShop'), null, 'unknown shops are not automatically recommended');
  equal(n.panel.children.filter(element => element.className === 'diagnosis-comment').length, 0, 'empty result omits jokes');

  const morning = await boot({ now: '2026-12-01T08:00:00+09:00', profile: skipped });
  const m = diagnosisUI(morning);
  const commentTexts = () => m.panel.children.filter(el => el.className === 'diagnosis-comment').map(el => el.textContent);
  const commentLine = key => '🌶️ ピリ辛コメント：' + finalComments[key];
  function runCommentFlow(purpose, queue = false) {
    m.start();
    m.timing('now');
    m.condition('queue', queue);
    morning.run('Math.random=()=>0.299999');
    m.purpose(purpose);
  }

  runCommentFlow('auto');
  equal(commentTexts(), [commentLine('morning')], 'morning comment for an eligible schedule');
  runCommentFlow('bannai');
  equal(commentTexts(), [commentLine('bannai')], 'explicit Bannai beats morning');
  runCommentFlow('classic');
  equal(commentTexts(), [commentLine('classic')], 'explicit classic beats morning');
  runCommentFlow('quick');
  equal(commentTexts(), [commentLine('quick')], 'explicit quick beats morning');
  runCommentFlow('auto', true);
  equal(commentTexts(), [commentLine('queue')], 'explicit queue preference beats morning');
  check(m.texts().includes(notice), 'queue comment keeps the practical warning');

  runCommentFlow('bannai', true);
  equal(commentTexts(), [commentLine('queue')], 'queue and purpose tie can select queue');
  morning.run('const draws = [0.299999, 0.999999]; Math.random=()=>draws.shift();');
  equal(morning.run('chooseDiagnosisComment(lastDiagnosisShop)'), finalComments.bannai, 'same tie can select purpose');
  morning.run('Math.random=()=>0.3; showDiagnosisResult(lastDiagnosisShop);');
  equal(commentTexts(), [commentLine('queue')], 'redisplay preserves one comment without rerolling');
  equal(morning.run('chooseDiagnosisComment(lastDiagnosisShop)'), null, '30% boundary excludes equal value');
  morning.run('Math.random=()=>0.300001;');
  equal(morning.run('chooseDiagnosisComment(lastDiagnosisShop)'), null, 'probability above threshold suppresses comment');
  morning.run('diagnosisConditions.clear();');
  equal(morning.run('Array.from({length:100},(_,i)=>{ Math.random=()=>(i+0.5)/100; return chooseDiagnosisComment(lastDiagnosisShop); }).filter(Boolean).length'),
    30, '30 of 100 eligible draws show a comment');

  morning.run('Math.random=()=>0; visitTiming="later";');
  equal(morning.run('chooseDiagnosisComment(lastDiagnosisShop)'), null, 'undated visit shows no comment');
  morning.run('visitTiming="now";');
  morning.setNow('2026-12-01T12:00:00+09:00');
  equal(morning.run('chooseDiagnosisComment(shopData[1])'), null, 'Bannai alternative does not receive a Bannai comment');
  runCommentFlow('auto');
  equal(commentTexts(), [], 'a result with no eligible condition has no leftover comment');
  morning.run('diagnosisProfile={visits:"first",ramen:"none"};');
  runCommentFlow('auto');
  equal(commentTexts(), [], 'an inferred classic preference is not an explicit answer');
  runCommentFlow('bannai');
  equal(commentTexts(), [commentLine('bannai')], 'approved Bannai comment returns on a new result');
  morning.setNow('2026-12-01T19:30:00+09:00');
  morning.run('Math.random=()=>0; showDiagnosisResult(lastDiagnosisShop);');
  equal(commentTexts(), [], 'redisplay clears the cached comment after closing');
  morning.run('diagnosisConditions.add("queue");');
  equal(morning.run('chooseDiagnosisComment(shopData[76])'), null, 'winter closure suppresses a matching queue comment');
  equal(morning.run('chooseDiagnosisComment(null)'), null, 'missing shop never gets a comment');

  morning.run('const allHours = {id:100,hours:"00:00-24:00",closedDays:[]}; diagnosisConditions.clear(); diagnosisPurpose="auto";');
  for (const [time, expected] of [
    ['03:59:59.999', null], ['04:00:00.000', finalComments.morning],
    ['09:59:59.999', finalComments.morning], ['10:00:00.000', null],
  ]) {
    morning.setNow('2026-12-01T' + time + '+09:00');
    equal(morning.run('chooseDiagnosisComment(allHours)'), expected, 'morning window at ' + time);
  }

  const exhausted = await boot({ now, profile: skipped, stored: '[2]' });
  const e = diagnosisUI(exhausted);
  exhausted.run('shopData.splice(1,shopData.length-1,...shopData.filter(s=>s.id===2)); shopData.shift();');
  e.start();
  e.timing('now');
  e.purpose('new');
  check(e.texts().some(t => t.includes('訪問記録にあるお店をご紹介')), 'all-visited fallback is explained');
  e.press('同じ条件で別のお店を探す');
  check(e.texts().some(t => t.includes('すべてご紹介しました')), 'exhausted draw explains no repeats');

  const tomorrow = await boot({ now: '2026-12-31T23:59:00+09:00', profile: skipped });
  const tm = diagnosisUI(tomorrow);
  tm.start();
  tm.timing('tomorrow');
  tm.timing('tomorrow-lunch');
  tomorrow.setNow('2027-01-01T00:01:00+09:00');
  equal(tomorrow.run('dateKey(getVisitDate())'), '2027-01-01', 'tomorrow timing remains on the selected day after midnight');

  const opening = await boot({ now, profile: skipped });
  for (const [timing, text] of [
    ['now','現在、営業時間内です。'],
    ['today-lunch','今日のお昼は営業予定です。'],
    ['today-evening','今日の夕方は営業予定です。'],
    ['today-night','今日の夜は営業予定です。'],
    ['tomorrow-lunch','ご希望の日時は営業予定です。'],
    ['later','ご希望の日時は営業予定です。'],
  ]) {
    equal(opening.run('diagnosisOpeningMessage({status:"possible"},new Date(),' + JSON.stringify(timing) + ')'), text, timing + ' status phrasing');
  }
  equal(opening.run('diagnosisOpeningMessage(diagnosisShopStatus(shopData[76],new Date(),true),new Date())'), '現在、冬季休業中です。', 'current special winter closure');
  equal(opening.run('diagnosisOpeningMessage(diagnosisShopStatus(shopData[76],new Date("2026-12-02T12:00:00+09:00"),true),new Date("2026-12-02T12:00:00+09:00"),"tomorrow-lunch")'), 'ご希望の日は冬季休業の予定です。', 'future winter closure tied to requested date');
  equal(opening.run('diagnosisOpeningMessage(diagnosisShopStatus(shopData[76],new Date("2026-11-30T12:00:00+09:00"),true),new Date("2026-11-30T12:00:00+09:00"),"later")'), 'ご希望の日は臨時休業の予定です。', 'special closure kind and requested date retained');
  equal(opening.run('diagnosisOpeningMessage({status:"unknown"},null,"later")'), '来店日が決まったら、営業時間をご確認ください。', 'undated result avoids unverified schedule');

  const dated = await boot({ now: '2026-12-02T22:30:00Z', profile: skipped });
  const future = diagnosisUI(dated);
  future.start();
  future.timing('tomorrow');
  check(future.html().includes('🌅 朝ラー（7時）'), 'tomorrow offers morning');
  equal((future.html().match(/data-visit-timing="tomorrow-/g) || []).length, 4, 'tomorrow has all four slots');
  future.timing('tomorrow-morning');
  equal(dated.run('getVisitDate().toISOString()'), '2026-12-03T22:00:00.000Z', 'tomorrow at 07:00 JST during previous UTC date');
  const possibleAtVisit = 'getDiagnosisCandidates().filter(s => diagnosisShopStatus(s,getVisitDate(),true).status==="possible").map(s=>s.id)';
  const morningIds = Array.from(dated.run(possibleAtVisit));
  check(morningIds.includes(2) && morningIds.includes(14), 'shops opening exactly at 07:00 are eligible');
  check(!morningIds.includes(36) && !morningIds.includes(43), 'later-opening and winter-hours shops excluded at 07:00');
  check(!morningIds.includes(77), 'special winter closure excludes shop');
  future.action('back-from-purpose');
  check(future.html().includes('data-visit-timing="tomorrow-morning" aria-pressed="true"'), 'back retains tomorrow slot');
  future.action('timing');

  future.timing('later');
  check(future.html().includes('min="2026-12-04"') && future.html().includes('まだ日時が決まっていない'), 'later uses JST minimum and offers undated option');
  future.submitLater('2026-12-03','lunch');
  check(future.texts().some(text=>text.includes('翌日以降の日付')), 'today rejected by submit handler');
  future.submitLater('2027-02-30','lunch');
  check(future.texts().some(text=>text.includes('翌日以降の日付')), 'invalid calendar date rejected');
  future.submitLater('2026-12-09','lunch');
  equal(dated.run('getVisitDate().toISOString()'), '2026-12-09T03:00:00.000Z', 'Dec 9 12:00 JST is used');
  future.action('back-from-purpose');
  check(future.html().includes('value="2026-12-09"') && future.html().includes('value="lunch" selected'), 'back retains date and slot');
  future.action('timing');
  future.timing('later');
  check(future.html().includes('value="2026-12-09"') && future.html().includes('value="lunch" selected'), 'back through timing retains date and slot');
  future.submitLater('2026-12-09','lunch');
  future.purpose('bannai');
  check(future.texts().includes('12月9日 12:00') && future.texts().includes('ご希望の日は定休日です。'), 'Wednesday Bannai shows correct date and closure');
  equal(future.panel.children.filter(element => element.dataset.diagnosisAlternative).length, 3, 'Wednesday Bannai has all alternatives');
  future.press('同じ条件で別のお店を探す');
  check(dated.run('lastDiagnosisShop.id!==14 && visitTiming==="later-dated"'), 'retry excludes Bannai and keeps the selected date');
  future.press('条件を変更する');
  future.timing('later');
  future.timing('undecided');
  equal(dated.run('getVisitDate()'), null, 'undecided remains undated');
  future.purpose('bannai');
  check(future.texts().includes('通常の営業時間') && future.texts().includes('07:00〜18:00'), 'undated uses usual hours');
  check(future.texts().includes('来店日が決まったら、営業時間をご確認ください。'), 'undated result does not assert opening');
  check(future.texts().filter(text=>text===notice).length===1 && !future.texts().includes('営業時間（本日の目安）'), 'one combined notice and no today-only hours');
  check(dated.run('usualDiagnosisHours(shopData[5]).includes("確認できません")'), 'unknown normal hours shown');
  const kirinHours = dated.run('usualDiagnosisHours(shopData[42])');
  check(kirinHours.includes('平日 10:00〜16:00') && kirinHours.includes('土日祝 07:00〜16:00') &&
    kirinHours.includes('2027-01-01〜2027-02-28 10:00〜14:00'), 'regular and seasonal hours separated');

  const holiday = await boot({ now: '2026-12-29T12:00:00+09:00', profile: skipped });
  const holidayUI = diagnosisUI(holiday);
  holidayUI.start();
  holidayUI.timing('later');
  holidayUI.submitLater('2027-01-01','morning');
  const holidayIds = Array.from(holiday.run(possibleAtVisit));
  check(!holidayIds.includes(28), 'Ajian closes on New Year despite holiday opening');
  check(holidayIds.includes(70), 'Men Samurai opens at 07:00 on New Year');
  check(!holidayIds.includes(43), 'dated winter hours override holiday early opening');
  holidayUI.action('back-from-purpose');
  holidayUI.submitLater('2027-03-06','morning');
  check(Array.from(holiday.run(possibleAtVisit)).includes(43), 'after winter the weekend 07:00 opening resumes');

  console.log('PASS ' + checks + ' diagnosis refresh checks (Node VM + DOM stubs)');
})().catch(error => { console.error(error); process.exitCode = 1; });
