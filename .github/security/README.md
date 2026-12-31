# セキュリティ検査の運用

対象は公開リポジトリのコードと https://kitakatara-men.com/ です。検査フローは標準GitHubホストランナーを使用し、書き込み権限、リポジトリのシークレット、管理者用トークンを必要としません。

## マージ前の検査

- **Security pre-merge gate**。GitHubのPR統合候補と、イベントが指定したbaseのコミットを別ディレクトリに取得します。base側にある検査コード・ポリシーを実行し、候補のSHAと両親が一致することを確認します。候補のソースはデータとして静的に読み取り、候補のスクリプトはこのジョブで実行しません。
- **Security regression checks**。別の読み取り専用ジョブで候補の既存テスト7本と検査の単体テストを実行します。
- **有効化手順**。初回の導入PRはbaseに検査コードがないため、pre-merge gateの代替成功を出しません。差分とローカル検証を独立にレビューする初回導入後、mainに検査が載った状態で別のPRを使い、両チェックと通知を確認します。そのうえでGitHub側で両検査・最新mainへの追従・コードオーナーの承認を必須にし、バイパスも制限してください。CODEOWNERSにレビュアーが1人しかいない状態で本人がPRを出す場合、自分では承認できないため別の信頼できるレビュアーが必要です。
- **現行の管理体制**。2026年12月8日の確認では、この個人リポジトリで書き込み権限を持つアカウントは所有者1名で、保留中の招待もありません。初回の所有者作成PRはドラフトとしてレビューに供し、独立した承認が必要な運用へ進む前に、権限を別途承認した協力者を追加し、対象パスのコードオーナーとして登録してください。検査が初めてmainに入るPRには、通常の必須チェックの代わりに独立レビューとローカル結果の確認を用い、導入後の別PRで通常の検査と通知を検証します。
- **検査定義の保護**。通常のpull_requestイベントではPRのワークフロー定義そのものをPRが変更できます。GitHub側の必須レビューが、ワークフロー、ポリシー、テスト、Pagesの設定などを変更するPRに対する対策です。CODEOWNERSがbaseにあり、コードオーナー承認が必須になるまで、この仕組み単体でマージを制御できません。検査名だけをマージ条件にする運用は避けてください。

## 継続監視

- **main更新後**。GitHub Pagesが対象コミットを公開できたことを確認してから、本番の通信、配信HTML、ヘッダー、公開範囲のブランチ保護状況を検査します。公開失敗や約10分以内に確認できない場合、本番検査を開始しません。
- **週次・手動**。日本時間の月曜09:23とmainでの手動実行で本番とソースを検査します。GitHubの「Production security monitoring」を手動実行すると週次の稼働状況も確認できます。
- **定期実行停止の確認**。稼働状況の確認コマンドはワークフローの有効状態と直近の週次実行を公開APIで確認し、無効化、実行なし、9日超の空白、未完了や失敗を検出します。同じスケジュールの内部だけでは停止そのものを通知できません。無料で独立させるには、運用担当者が毎週水曜にGitHubの実行履歴を確認するか、別の手元環境でこの確認コマンドを実行します。公開リポジトリは活動が60日間ないとGitHubが定期実行を無効化する場合があります。

## 結果と通知

- **ANOMALY** は新規の異常です。秘密情報候補、新しい未許可通信、新しいアドバイザリ、証明書期限、回帰失敗などを検出すると該当ジョブが失敗します。
- **UNVERIFIED** は確認できなかった事項です。API障害、対象SHA不一致、評価期限超過、既知問題の根拠変更なども失敗になります。
- **KNOWN** は根拠・対応方針・再確認日をポリシーに登録した既知事項です。期限内で根拠が変わらない間は要約に記録します。Leaflet 1.9.4は公開CVEをGitHub Advisory DatabaseとNVDで毎回照合し、評価済みのソースと一致する場合に限り2027年1月8日までこの扱いです。公開情報・対象コード・対象バージョン・ポップアップAPIの使用箇所が変わった場合、再評価が必要になります。期限を更新するには、根拠を改めてレビューしてください。

### Leafletの再評価記録

`app.js`、`index.html`、`map-view.js` のSHA-256は、現行版または再評価済み候補の一組と完全一致する必要があります。現行版に `index.html` のハッシュも記録し、現行版と候補版のファイルを混在させた状態を拒否します。両方の再評価期限は日本時間の2027年1月8日（当日を含む）です。

#### 2026年12月31日　「営業時間内の店舗」の注意書き（PR #47 反映後）

- [PR #47 反映後の main](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/78f6e8d) と公開候補 `00f89287273438b76a4ba3a82a03a8b611b8c530` の3ファイルの SHA-256 を LF 正規化後に再計算した。現行版は前回の候補 `960621f` の登録値と一致したため、この組を `sourceSha256` に移し、候補の組を `reviewedCandidate` に登録した。それより前の組は承認対象から外した。
- 候補の `index.html` の変更は、固定の説明文、ボタンとの関連付け（`aria-describedby`）、サイト内 CSS・JS の読込版に限る。`map-view.js` は地図の下の固定文（`textContent`）だけが変わり、唯一の `bindPopup` に DOM 要素を渡す処理は同じ。`app.js`、地図ライブラリの読込先とバージョン、外部通信の許可先は変わらない。
- GitHub Advisory Database と NVD の更新日時は登録値と一致した。再評価期限は両版とも日本時間の2027年1月26日（当日を含む）に据え置く。

#### 2026年12月26日　営業時間・定休日の説明欄の折りたたみ（PR #36 反映後）

- [PR #36 反映後の main](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/4a35896b6ad40549947be950e40bbfbe1ad32b5f) と公開候補 `960621ffed1285666bcad7d97bc4254f6b0cc4dc` の Git オブジェクトから3ファイルの SHA-256 を LF 正規化後に再計算した。現行版は年末年始候補 `310df2f` の登録値と一致したため、この組を `sourceSha256` に移し、候補のコミット SHA と審査済みの組を `reviewedCandidate` に登録した。PR #36 反映前の組は承認対象から外した。
- 両版で `map-view.js` は同一。唯一の `bindPopup` に DOM 要素を渡し、店名・所在地・営業状態には `textContent` を使う。候補の `app.js` は訪問記録に該当する店の有無を説明欄の `open` に設定する。`index.html` の変更は説明欄の構造とサイト内 CSS・JS の読込版に限る。外部通信許可先は変更していない。
- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) の更新日時は登録値と一致した。Leaflet 1.9.4 の CVE-2025-69993 を引き続き監視し、両版の再評価期限は日本時間の2027年1月8日（当日を含む）に据え置く。

#### 2026年12月26日　年末年始営業情報

- [PR #34 反映後の main](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/c8e5ec851e99c76d5b0c1aebcb0716588dbbdff1) と公開候補 `310df2f08a8ff693d0835c09931a546618d66db9` の Git オブジェクトから、3ファイルの SHA-256 を LF 正規化後に再計算した。現行版の `sourceSha256` は維持し、年末年始の候補を `reviewedCandidate` に登録した。
- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) の更新日時は登録値と一致した。Leaflet 1.9.4 の CVE-2025-69993 は引き続き監視し、再評価期限は両版とも日本時間の2027年1月8日までとする。
- 両版とも `map-view.js` の唯一の `bindPopup` に DOM 要素を渡す。最終入店とラストオーダーの終了を含む営業状態、店名、所在地は `textContent` で表示する。座標の有限値検査、Google マップの固定 HTTPS 宛先、検索値のエンコード、別タブの保護を維持した。`index.html` では最終入店とラストオーダーの判定基準の説明とローカル資産のキャッシュ更新用の値を更新し、地図ライブラリの読込先とバージョンは同じ。
- 追加した URL は `app.js` の `https://x.com` と `shop-closures.js` の `https://www.instagram.com` の既存許可内。幸楽苑とはま寿司の公式サイトは出典名として表示する。外部サイトの許可設定は変更していない。

年末年始の公開を優先し、12月24日に登録した折りたたみ候補 `3f1db1ab1159c0062530da73e950568826d173c0` は登録対象から外した。以下は当時の審査記録であり、折りたたみ機能の公開前に改めて審査する。

| 旧候補のファイル | SHA-256（LF 正規化） |
|---|---|
| `map-view.js` | `90943fa2f174b447d514d40cea0b00a6433ed1684a11188eee78c28543c20cf5` |
| `app.js` | `fdeb59f330ea66ccdb6711ed63a9f9f589e021eb64ffe621a041348c4151ea0f` |
| `index.html` | `e96d2a919b5a5ae5a69415e5110708269c2c59bb239eb695f2941d0cf840ff47` |

#### 2026年12月24日　営業時間・定休日の説明欄の折りたたみ

- [PR #33 反映後の main](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/974edf440638740b5e8736ff3dce16e7b66ec6d1) と公開候補 `3f1db1ab1159c0062530da73e950568826d173c0` の Git オブジェクトから、3ファイルの SHA-256 を LF 正規化後に計算した。現行 main は前回の候補 `2b7fc61` と一致したため、この組を `sourceSha256` に移し、旧版 `8e07378` の組を承認対象から外した。今回の候補のコミット SHA と再評価済みの組を `reviewedCandidate` に登録した。
- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) の更新日時は登録値と一致した。Leaflet 1.9.4 は引き続き CVE-2025-69993 の対象で、[npm の安定版](https://registry.npmjs.org/leaflet/latest) も 1.9.4。両版の再評価期限は日本時間の2027年1月8日（当日を含む）のまま。
- `app.js` は訪問済みの店舗があるかどうかで説明欄の `open` を初期化する。訪問記録を HTML に変換したり外部に送信したりする処理は追加していない。`index.html` の変更は説明欄の構造とサイト内 CSS・JS のキャッシュ更新用の値に限られ、地図ライブラリの読込先とバージョンは同じ。
- 両版で `map-view.js` は同一。唯一の `bindPopup` に DOM 要素を渡し、店名・所在地・営業状態には `textContent` を使う。座標の有限値検査、Google マップの固定 HTTPS 宛先、検索値のエンコード、別タブの保護を維持した。地図が同じでも、現行版と候補版の `app.js` と `index.html` を混在させた組は拒否する。

#### 2026年12月23日　赤れんが・春園・ニーハオの営業状況表示

- [PR #31 反映後の main](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/8e07378fe3c81254038e97f8301c432a0f229086) の3ファイルは前回の候補 `af61d42` と一致した。この組を `sourceSha256` に移し、旧版 `6961bb2` の組を承認対象から外した。
- 公開候補 `2b7fc6112c52266bd3744e18b1011ddb360229e3` の Git オブジェクトから LF 正規化後の SHA-256 を再計算し、12月23日の再審査値に一致した3件とコミット SHA を `reviewedCandidate` に登録した。両版とも再審査期限は日本時間の2027年1月8日（当日を含む）のまま。
- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) の更新日時は登録値と一致した。Leaflet 1.9.4 は引き続き CVE-2025-69993 の対象。今回も `map-view.js` の `bindPopup` 1か所に DOM 要素を渡し、店名・所在地・営業状態を `textContent` で設定する。地図には営業状況未確認の表示条件を追加した。座標の有限値検査、Google マップの固定接続先、検索値のエンコード、別タブの保護は維持した。
- 赤れんがの休業開始日は不明。告知日より前には休業扱いにしない。喜多方老麺会の証明書が期限切れだったため、出典名と告知日を文字で表示し、`shop-closures.js` の許可先は追加しない。春園とニーハオは営業状況未確認として扱う。

#### 2026年12月22日　現行本番の再確認と公開候補の登録

- [main 6961bb2](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/6961bb2d546db2b05be4b29526f5bb565a277b74)、本番配信、[前回の候補 37bb472](review-shop-info-20261217.md) の3ファイルをLF正規化後のSHA-256で照合した。全件一致した組を `sourceSha256` に移し、旧本番 b81e4ee の組を承認対象から外した。再評価日は12月22日、期限は2027年1月8日のまま。
- [GHSA-h5cx-hfj5-x8v3](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) の更新日時は登録値と一致した。Leaflet 1.9.4 の既知の問題は継続する。地図の表示は引き続き `map-view.js` の1か所で、`textContent` を設定したDOM要素を渡す。
- [喜一](https://kiichi.co/) と [会津田舎家](https://aizu-inakaya.com/about) は店舗の休業案内に付ける固定リンク。許可範囲は `shop-closures.js` の2つのHTTPSオリジンだけ。CDNには追加しない。パスと別タブ保護は営業情報側のテストで確認する。
- 年末年始の休業情報とおすすめ診断・店舗名検索の変更を統合した公開候補 `af61d4289653912f5c4f32c0d9eedd73466436ab` を `reviewedCandidate` に登録した。コミットから取得した3ファイルのSHA-256は再審査記録と一致した。単体テストで登録したコミットSHAと3件のハッシュを固定値と照合し、ソース検査でファイルの組と評価期限を確認する。

#### 2026年12月22日　mainの保護と必須チェック

[適用中のルール](https://api.github.com/repos/mkttuka1242-png/kitakata-ramen-app/rules/branches/main) と [Protect main](https://api.github.com/repos/mkttuka1242-png/kitakata-ramen-app/rulesets/28981523) で、PR経由、最新のbaseへの追従、削除・強制更新の禁止、GitHub Actions（ID 15368）の2つの必須チェックを確認した。[PR #29の実行](https://github.com/mkttuka1242-png/kitakata-ramen-app/actions/runs/50540342911) で両方成功。未保護を既知事項として許容する `knownUnprotectedMain` を false にし、過去の例外の期限は12月22日で据え置いた。保護もルールもない場合は直ちに異常とする。

承認数の下限は0、コードオーナー承認は必須ではない。非公開のバイパス設定は未確認。既存の自動監視は保護・ルールの有無を検査する。ルールが一部残った状態での必須チェックの欠落や設定変更は、公開APIで個別に照合する。

#### 初期の評価と過去の保守記録

PR #24のコミット `2cf6b26049f97df8709bce3fa178f824097872a6` を再評価しました。店舗カードの表示文言、説明文、`app.js` のキャッシュ更新用の値が変更対象です。地図は引き続き `map-view.js` で `textContent` を使って作ったDOM要素をポップアップに渡し、`app.js` の地図リンクは固定のHTTPS宛先にエンコード済みの検索値を渡します。Leafletの参照先・バージョンと、GitHub Advisory Database・NVDの記録は既存評価と一致しています。

#### 2026年12月16日　年末年始の営業情報とラストオーダー判定

- GitHub の `main`（`28e8e434569e12a9afb3cf6998dda7e8368263ed`）の3ファイルをGitの内容からLFに正規化して再計算し、PR #24の評価済み候補と一致した組を `sourceSha256` に移しました。そこから8ファイルを変更した `8e4f27ed3cc73e710633ce7e188686659d1f0ea4` の組を `reviewedCandidate` に記録しました。各組の値は同じディレクトリの `policy.json` にあります。
- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3)（更新 `2026-04-21T18:31:51Z`、取り下げなし、未審査）と [NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993)（最終更新 `2026-11-11T23:10:00.263`、Modified）で同じCVE-2025-69993を確認しました。Leaflet 1.9.4は引き続き対象で、[npm の latest](https://registry.npmjs.org/leaflet/latest) も1.9.4でした。未信頼の文字列を `bindPopup` でHTMLとして扱うとXSSの危険があります。
- 両版とも `map-view.js` でDOM要素を組み立てて `bindPopup` に渡し、店名、所在地、営業状態を `textContent` で設定します。候補の地図の変更は、表示条件に `last-order-ended` を加えた1行です。`app.js` が返す固定文言「ラストオーダー終了」も同じ経路を通ります。`index.html` の説明文とキャッシュ更新に伴うLeafletの参照先・バージョンの変更はありません。
- 座標は全95店舗で両版が一致し、緯度・経度の範囲内でした。マーカー作成前に両値を `Number.isFinite` で確認します。ポップアップの地図リンクは `https://www.google.com/maps/search/` に固定し、検索値を `encodeURIComponent` で処理します。新しいタブには `rel="noopener noreferrer"` を指定します。
- 来夢の通常営業（`/shop/`）と年末年始休業（`/news/310/`）は静的な出典です。休業のお知らせのリンクは地図とは別で、同じ新規タブの保護を使います。`https://www.umai-kitakata.co.jp` の許可は `shop-closures.js` のみに追加します。検査単位はオリジンで、パスやリンク先の内容までは保証しません。
- この利用範囲で未信頼のHTMLがポップアップに渡る経路は見つかりませんでした。既知の問題として扱い、2027年1月8日までに修正版の有無と利用箇所を再確認します。公開情報、入力経路、依存バージョン、対象ソースに変更があればその時点で再評価します。

保守PRでは現行baseのゲートと候補側の回帰テストを確認します。保守案の反映後、営業情報のPRを最新の `main` に追従させ、統合候補で両チェックの成功を確認します。`reviewedCandidate.commit` は評価元の記録で、照合処理はその書式と3ファイルの組を確認します。PRのbase・head・統合コミットの関係はゲートで別途検証します。

異常または未確認はActionsの失敗とジョブ要約に出ます。GitHubの個人通知設定でActionsのメールまたはWeb通知を有効にできます。定期実行の通知先と初回の受信は導入後に確認してください。秘密に一致した値や外部URL、テストの生出力はログに出しません。

## 確認範囲

2026年12月17日の店舗情報更新については、[Leafletの再評価と公開前の照合記録](review-shop-info-20261217.md)を参照してください。

静的な外部URLとファイル別の許可オリジン、固定CDN資産、現在のツリーにある秘密情報候補を確認します。動的に作るURL、許可済みの送信先に対する目的外通信、第三者が配信するスクリプトの変更、過去のコミット、画像やアーカイブの中は別の確認が必要です。未公表の脆弱性や、公開データベースがパッケージ名で索引していない新しい情報のすべては検出できません。

GitHub Pagesでは任意の応答ヘッダーを設定できません。mainの保護は公開APIで取得できる範囲を確認し、管理者のバイパスとActionsのリポジトリ既定権限は管理画面で扱います。

## ローカル確認

- 模擬テスト `node --test .github/security/monitor.test.cjs`
- 現在のソース検査 `node .github/security/monitor.cjs source`
- 回帰テスト `node .github/security/monitor.cjs regressions`
- 公開サイトの読み取り専用検査 `node .github/security/monitor.cjs production`
- 独立した稼働状況確認 `node .github/security/monitor.cjs health`
