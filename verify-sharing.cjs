const assert = require('node:assert/strict');
const { boot } = require('./verify.cjs');

const url = 'https://kitakatara-men.com/';
const title = '喜多方ラーメン95';
const introText = '🍜 喜多方ラーメン95\n\n探して、食べて、記録する。\n喜多方ラーメン巡りをもっと楽しく！\n#喜多方ラーメン';
const nextTick = () => new Promise(resolve => setImmediate(resolve));
let checks = 0;

function equal(actual, expected) {
  assert.deepEqual(actual, expected);
  checks++;
}

async function checkSharing(count) {
  const records = JSON.stringify(Array.from({ length: count }, (_, i) => i + 1));
  const { get, sandbox, storage, analyticsEvents } = await boot({ stored: records });
  const copied = [];
  const shared = [];
  sandbox.window.navigator = {
    clipboard: { writeText: async text => { copied.push(text); } },
    share: async data => { shared.push({ ...data }); },
  };

  const preview = get('site-share-preview');
  const line = get('share-line');
  const dialog = get('site-share-dialog');
  const click = id => get(id).click();
  const body = `${title}\n訪問済み ${count} / 95店\n制覇率 ${Math.round(count / 95 * 100)}%\n#喜多方ラーメン`;
  const text = `${body}\n${url}`;

  click('open-site-share');
  equal(dialog.open, true);
  equal(get('share-purpose-panel').hidden, false);
  equal(get('share-destination-panel').hidden, true);
  equal(line.href, undefined);
  equal(sandbox.opened.length, 0);
  click('share-purpose-visits');
  equal(get('share-purpose-panel').hidden, true);
  equal(get('share-destination-panel').hidden, false);
  equal(preview.value, text);
  equal(new URL(line.href).searchParams.get('text'), text);
  equal(sandbox.opened.length, 0);

  click('share-x');
  click('share-threads');
  const [x, threads] = sandbox.opened.map(([href]) => new URL(href));
  equal([x.origin, x.pathname, x.searchParams.get('text'), x.searchParams.get('url')], ['https://x.com', '/intent/tweet', body, url]);
  equal([threads.origin, threads.pathname, [...threads.searchParams]], ['https://www.threads.com', '/intent/post', [['text', text]]]);
  click('share-facebook');
  equal(get('share-facebook-help').hidden, false);
  equal(sandbox.opened.length, 2);
  equal(copied.length, 0);
  click('share-facebook-copy');
  equal(copied.at(-1), text);
  await nextTick();
  equal(get('share-facebook-status').textContent, '共有内容をコピーしました。');
  click('share-facebook-open');
  equal(sandbox.opened.at(-1)[0], 'https://www.facebook.com/');
  click('share-native');
  equal(shared.at(-1), { text: body, url });
  click('site-share-copy');
  equal(copied.at(-1), text);

  click('site-share-back');
  equal(preview.value, '');
  equal(line.href, undefined);
  equal(get('share-facebook-help').hidden, true);
  equal(get('share-purpose-visits').focused, true);
  click('share-purpose-intro');
  equal(preview.value, `${introText}\n\n${url}`);
  equal(new URL(line.href).searchParams.get('text'), preview.value);
  click('share-x');
  click('share-threads');
  const [introX, introThreads] = sandbox.opened.slice(-2).map(([href]) => new URL(href));
  equal(introX.searchParams.get('text'), introText);
  equal(introX.searchParams.get('url'), url);
  equal([...introThreads.searchParams], [['text', preview.value]]);
  const openedBeforeFacebook = sandbox.opened.length;
  click('share-facebook');
  equal(get('share-facebook-help').hidden, false);
  equal(sandbox.opened.length, openedBeforeFacebook);
  click('share-facebook-copy');
  equal(copied.at(-1), preview.value);
  await nextTick();
  equal(get('share-facebook-status').textContent, '共有内容をコピーしました。');
  click('share-facebook-open');
  equal(sandbox.opened.at(-1)[0], 'https://www.facebook.com/');
  click('share-native');
  equal(shared.at(-1), { text: introText, url });
  click('site-share-copy');
  equal(copied.at(-1), preview.value);

  sandbox.window.navigator.clipboard.writeText = async () => { throw new Error('blocked'); };
  click('site-share-copy');
  await nextTick();
  equal(preview.selected, true);
  equal(get('site-share-status').textContent, '表示された共有内容を選択してコピーしてください。');
  delete sandbox.window.navigator.share;
  click('share-native');
  await nextTick();
  equal(get('site-share-status').textContent.includes('共有内容をコピー'), true);

  dialog.close();
  equal(get('open-site-share').focused, true);
  click('open-site-share');
  equal(get('share-purpose-panel').hidden, false);
  equal(preview.value, '');
  equal(line.href, undefined);
  equal(storage.get('kitakata-ramen-visited-v1'), records);
  equal(analyticsEvents, [
    ['share_x_click'], ['share_threads_click'], ['share_facebook_click'],
    ['share_x_click'], ['share_threads_click'], ['share_facebook_click'],
  ]);
}

(async () => {
  for (const count of [0, 12, 95]) await checkSharing(count);
  console.log(`PASS ${checks} two-stage sharing checks (Node VM)`);
})().catch(error => { console.error(error); process.exitCode = 1; });
