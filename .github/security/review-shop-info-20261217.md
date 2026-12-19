# Leaflet 1.9.4 再評価記録　2026年12月17日

対象は `work/shop-info-20261217` の公開候補 `37bb47294703b0f27d3adc496881f118362790f5`。基点は [main の b81e4ee](https://github.com/mkttuka1242-png/kitakata-ramen-app/commit/b81e4ee24f84f654662b0c32edd2836d62577ae9)。再評価日は2026年12月17日、再確認期限は日本時間の2027年1月8日（当日を含む）。

## 判断

今回の差分で、信頼できない文字列を地図のポップアップにHTMLとして渡す経路は見つからなかった。Leaflet自体の既知の問題は残る。ポップアップの使用箇所、対象バージョン、公開情報や評価対象のコードに変更があれば期限内でも再評価する。

## 根拠

- [GitHub Advisory Database](https://github.com/advisories/GHSA-h5cx-hfj5-x8v3) は未審査、取り下げなし、更新日時は `2026-04-21T18:31:51Z`。[NVD](https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2025-69993) は `Modified`、最終更新は `2026-11-11T23:10:00.263`。両方で CVE-2025-69993 を確認した。[npm の latest](https://registry.npmjs.org/leaflet/latest) は1.9.4。外部の文字列をそのまま `bindPopup` に渡すとHTMLとして解釈される危険がある。
- `index.html` の外部スクリプトとスタイルシートの参照は基点と同じ。Leaflet 1.9.4、leaflet.markercluster 1.5.3 の固定バージョンを維持。変更は市の案内とローカル資産のキャッシュ更新だけ。`style.css` は案内の表示だけを調整する。
- 地図のポップアップを設定する箇所は従来どおり `map-view.js` の1か所。店名、所在地、営業状態は `textContent` で設定し、組み立てたDOM要素を `bindPopup` に渡す。ID85の新名称と、ID42・85の定休日や営業予定の表示もこの経路を通る。検索語は部分一致の判定、訪問記録はID照合とピンの濃淡に使う。祝日応答は日付形式を検査したキーのみを使う。
- `app.js` の最終曜日判定、前日の営業時間が未登録のときの扱い、営業有無の未確認表示は営業判定と固定文言に関する変更。期間限定案内は日本時間で `hidden` を切り替える。新たなHTML挿入や外部データの取得はない。
- 95店のID・並びと座標は基点に一致し、緯度・経度は有限かつ範囲内。地図リンクは固定の `https://www.google.com/maps/search/` に検索値をエンコードして渡す。改名後のID85でも検索値以外のURL部分は変わらない。
- 市の固定リンクと `shop-closures.js` の2件のInstagram投稿はポップアップから独立し、別タブに `noopener noreferrer` を指定。市の許可追加は `index.html` の `https://www.city.kitakata.fukushima.jp` だけ。オリジン単位の検査なのでリンク先のパスは別途照合した。CDN許可・検査本体・ワークフローには変更なし。

## 検証結果

Edgeの一時プロファイルで実際のLeaflet 1.9.4を使用。祝日応答と日時を固定し、背景タイルの通信を遮断した。95件のポップアップの型、要素構成、店名、所在地、地図リンクと別タブ保護を照合。ID85では営業予定、年末年始休業、営業情報確認中、休業の各表示も確認した。端末の時間帯を米国西海岸に設定し、画面の再読み込みなしで案内が日本時間の境界で表示・非表示になることを確認した。

検査の単体テストでは、市のオリジンのファイル制限、HTTP・別ホスト・外部スクリプトの拒否を確認した。地図ファイルが両版で同一の場合も、異なる版の `app.js` と `index.html` の混在、および未評価の地図ファイルへの差し替えを両方向で拒否する。評価開始日前・期限後・外部情報変更時の拒否も維持した。

## 照合値

2026年12月19日にGitHubのmainが上記の基点と一致することを確認し、両コミットから検査と同じく改行をLFに正規化してSHA-256を計算した。基点の3値は12月17日の本番取得結果および前回の評価候補 `8e4f27e` と一致した。公開候補の3値は再評価時の記録と一致した。

| ファイル | main（b81e4ee） | 公開候補（37bb472） |
| --- | --- | --- |
| app.js | `4dc190040c5e170f7a02b04496e7b54dd7cb254745f596d9f3c5d18a257bbc83` | `0e553818576ececdff7cc9ba1fbf584b7206d8b68c49c231c68a6d7dfda25b86` |
| index.html | `1c149fccc76488e6748f23e5024dd5faa12edd602a987ddaeca89d28ff913bb7` | `eac13abf626c6f6c828c34ff929064a5a9b4628e83c4b5ecfe2ee8b811647fe0` |
| map-view.js | `10d8dde5df266f228ea4e0cc597de092b6f1cf38ec1f6477483f5e4b41d1abd9` | `10d8dde5df266f228ea4e0cc597de092b6f1cf38ec1f6477483f5e4b41d1abd9` |

店舗名と営業情報は上の3ファイルの自動照合には含まれない。次の配信ファイルも公開候補と再評価時の記録が一致した。

| ファイル | 公開候補（37bb472） |
| --- | --- |
| shops.js | `17f5d8da71e05bb3769870a1ae6b52b690a93d3a211317846efedb7b513d62a6` |
| shop-closures.js | `3760e72ed3974facd4772e97db3b96f9742de5a4851d33ac405e4e1fa25645bf` |
| style.css | `414684de0b83f9330beb992f24a2c5e67e873868ddfcee3618ff3fd7ad890eee` |

## 保守案と統合時の確認

[PR #26](https://github.com/mkttuka1242-png/kitakata-ramen-app/pull/26) と同様に保守変更を分けた。保守案の `sourceSha256` にmainの3値、`reviewedCandidate` に公開候補のコミットIDと3値を登録した。検査は3ファイルの組を照合する。コミットIDは評価元の記録であり、統合時のコミットの親子関係は別途ゲートで検査する。

保守PRでは現行baseの検査を通す。保守変更の反映後、[PR #27](https://github.com/mkttuka1242-png/kitakata-ramen-app/pull/27) と同様に店舗情報の統合候補で、更新後のbaseによる検査と回帰テストの成功を確認する。
