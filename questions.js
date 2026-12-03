const diagnosisProfileQuestions = {
  visits: {
    title: "喜多方市を訪れたことはありますか？",
    options: {
      first: "今回が初めて",
      some: "何度か来たことがある",
      frequent: "頻繁に訪れている",
      local: "地元・近隣に住んでいる",
    },
  },
  ramen: {
    title: "喜多方ラーメンを食べたことはありますか？",
    options: {
      none: "まだ食べたことがない",
      outside: "喜多方市外で食べたことがある",
      some: "喜多方市内で数店舗食べたことがある",
      many: "喜多方市内の多くのお店で食べている",
    },
  },
};

const diagnosisPurposes = {
  classic: "王道の喜多方ラーメンを食べたい",
  bannai: "坂内食堂に行きたい",
  new: "まだ行ったことのないお店に行きたい",
  quick: "すぐに食べたい",
  crawl: "何軒か食べ歩きたい",
  local: "地元ならではのお店に行きたい",
  auto: "すべておまかせ",
};

const diagnosisConditionLabels = {
  queue: "行列や待ち時間が長いのは避けたい",
  children: "子ども連れで利用したい",
  dog: "犬連れで利用したい",
};
