// 最終課題の仕様書（作品ごとに3ファイル）を作成するスクリプト
// 使い方: node make_docs.js <画像フォルダ> <出力フォルダ>
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  HeadingLevel, AlignmentType, WidthType, ShadingType, BorderStyle, LevelFormat,
  Footer, PageNumber, PageBreak,
} = require("docx");

const IMG = process.argv[2];
const OUT = process.argv[3];
const FONT = "游ゴシック";
const STUDENT_ID = "T24003";
const STUDENT_NAME = "新井真佐斗";
const SYSTEM_NAME = "認証つき温度メッセンジャー";
const DATE = "2026年12月7日";
const TABLE_W = 9026; // A4・余白1インチの本文幅（DXA）

// ---------- 部品 ----------
const p = (text, opt = {}) => new Paragraph({
  spacing: { after: 120, line: 320 }, ...opt,
  children: [new TextRun({ text, font: FONT, size: 21, ...(opt.run || {}) })],
});
const h1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text, font: FONT })] });
const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] });
const bullet = (text) => new Paragraph({
  numbering: { reference: "bullets", level: 0 }, spacing: { after: 60, line: 300 },
  children: [new TextRun({ text, font: FONT, size: 21 })],
});
const caption = (text) => new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { after: 240 },
  children: [new TextRun({ text, font: FONT, size: 18, color: "555555" })],
});

// 画像を本文幅に収めて挿入する（PNGのサイズをヘッダから読む）
function image(file, maxWidthPx = 600) {
  const buf = fs.readFileSync(path.join(IMG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const width = Math.min(maxWidthPx, w);
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: buf, transformation: { width, height: Math.round(h * width / w) } })],
  });
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
const borders = { top: border, bottom: border, left: border, right: border };
function cell(text, width, head = false) {
  const lines = String(text).split("\n");
  return new TableCell({
    borders, width: { size: width, type: WidthType.DXA },
    shading: head ? { fill: "DCE6F1", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: lines.map((l) => new Paragraph({
      spacing: { after: 0, line: 280 },
      children: [new TextRun({ text: l, font: FONT, size: 19, bold: head })],
    })),
  });
}
// ratios の合計で本文幅を割り振った表
function table(header, rows, ratios) {
  const sum = ratios.reduce((a, b) => a + b, 0);
  const widths = ratios.map((r) => Math.floor(TABLE_W * r / sum));
  widths[widths.length - 1] += TABLE_W - widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((t, i) => cell(t, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((t, i) => cell(t, widths[i])) })),
    ],
  });
}
const gap = () => new Paragraph({ spacing: { after: 120 }, children: [] });

// ---------- 共通データ ----------
const FEATURES = {
  1: "Aボタンを押す", 2: "Aボタンの押しっぱなし", 3: "Bボタンを押す", 4: "Bボタンの押しっぱなし",
  5: "A+Bの同時押し", 6: "ロゴのタッチ", 7: "光センサー", 8: "温度センサー", 9: "マイク（音の大きさ）",
  10: "LED：アイコンの表示", 11: "LED：数値の表示", 12: "LED：文字を流す", 13: "LED：自分で作った画像の表示",
  14: "LED：1個ずつ点灯・消灯", 15: "スピーカーで音を鳴らす", 16: "無線：数値の送受信", 17: "無線：文字列の送受信",
};

const MESSAGES = [
  ["REG", "REG:<ID>", "送信者 → 認証局", "証明書の発行を求める（登録要求）", "REG:3"],
  ["CRT", "CRT:<ID>:<コード>", "認証局 → 送信者", "証明書を渡す", "CRT:3:482"],
  ["DAT", "DAT:<ID>:<コード>:<温度>", "送信者 → 受信者", "温度に証明書を付けて送る", "DAT:3:482:24"],
  ["VRF", "VRF:<ID>:<コード>", "受信者 → 認証局", "証明書が正しいか問い合わせる", "VRF:3:482"],
  ["RES", "RES:<ID>:OK または RES:<ID>:NG", "認証局 → 受信者", "検証結果を返す", "RES:3:OK"],
  ["数値", "<ID>（radio.sendNumber）", "受信者 → 送信者", "正しく受け取ったことを知らせる（受信確認）", "3"],
];

const CONSTANTS = [
  ["無線グループ", "77", "3台とも同じ値にする"],
  ["送信者ID", "1〜9", "Aを押すたびに1増え、9の次は1に戻る"],
  ["秘密値", "100〜999", "認証局の起動時と、Aの長押しのときに乱数で決める。外には送らない"],
  ["証明書コード", "(ID×131＋秘密値×7) を1000で割った余り", "0〜999。認証局だけが計算できる"],
  ["応答待ちの時間", "2000ms", "証明書待ち・受信確認待ち・検証待ちで共通。2000ms経過でタイムアウト"],
  ["長押しの判定", "2000ms", "押してから離すまで（または押し続けた時間）が2000ms以上なら長押し、未満なら普通の押す"],
  ["登録できる数", "最大9件", "ID 1〜9 の各1件。同じIDの再登録は上書き"],
];

const SOUNDS = {
  ca: [
    ["証明書を発行した", "784Hz を 200ms"],
    ["秘密値を更新した", "262Hz を 500ms"],
    ["登録リストを消去した", "330Hz を 300ms"],
  ],
  sender: [
    ["証明書を受け取った", "880Hz を 200ms"],
    ["受信確認を受け取った", "1047Hz を 200ms"],
    ["エラー（証明書なしで送信、タイムアウト）", "196Hz を 500ms"],
  ],
  receiver: [
    ["検証OK", "988Hz を 200ms"],
    ["検証NG", "196Hz を 500ms"],
    ["タイムアウト", "330Hz を 300ms"],
  ],
};

// ---------- 作品ごとのデータ ----------
const WORKS = {
  ca: {
    role: "認証局", hex: "final1", fig: "fig5_state_ca.png",
    summary: [
      "3台の micro:bit で「なりすまし」を見分ける仕組みを作る作品のうち、認証局（CA）の役割を持つプログラムである。",
      "認証局は、自分だけが知っている秘密値を使って、送信者に証明書（ID とコード）を発行する。受信者から「この証明書は本物か」と問い合わせがあると、登録リストとコードを確かめて OK か NG を返す。",
      "Aの長押しで秘密値を作り直すと、それまでに発行した証明書はすべて使えなくなる（失効）。",
    ],
    ops: [
      ["電源を入れる", "－", "「CA」の文字が流れ、鍵の自作画像を表示する。秘密値を乱数で決め、登録リストを空にする"],
      ["（無線）REG を受信", "ID が 1〜9", "証明書コードを計算して CRT を送信し、ID を登録リストに入れる。チェックのアイコンを表示して発行音を鳴らし、鍵の画像に戻る"],
      ["（無線）REG を受信", "ID が 1〜9 以外、または形式が不正", "何もしない（無視する）"],
      ["（無線）VRF を受信", "ID が登録済みで、コードが一致", "RES:<ID>:OK を送信する"],
      ["（無線）VRF を受信", "未登録、またはコードが不一致", "RES:<ID>:NG を送信し、×のアイコンを1秒表示して鍵の画像に戻る"],
      ["Aを押しっぱなしにする", "2000ms 以上", "秘密値を作り直し、登録リストを空にする（全証明書の失効）。更新音を鳴らす"],
      ["Aを押す", "2000ms 未満で離す", "何もしない（誤操作で失効しないため）"],
      ["Bを押す", "2000ms 未満で離す", "これまでに発行した件数を数値で表示する"],
      ["Bを押しっぱなしにする", "2000ms 以上", "登録リストだけを空にする（秘密値はそのまま）。消去音を鳴らす"],
      ["ロゴをタッチする", "－", "登録済みの ID を、ID n の位置の LED（左上から右へ n 番目）を1個ずつ点灯して示す。2秒後に鍵の画像に戻る"],
    ],
    features: [
      [2, "Aの長押しで秘密値を更新する（全証明書の失効）"],
      [3, "発行件数を表示する"],
      [4, "Bの長押しで登録リストを消去する"],
      [6, "登録済みの ID を表示する"],
      [10, "発行時にチェック、NG判定時に×を表示する"],
      [11, "発行件数を数値で表示する"],
      [12, "起動時に「CA」を流す"],
      [13, "待機中に鍵の自作画像を表示する"],
      [14, "登録済みの ID を LED 1個ずつ点灯で示す"],
      [15, "発行・更新・消去の音を鳴らす"],
      [17, "REG / VRF を受信し、CRT / RES を送信する"],
    ],
    modules: [
      ["calcCode(id)", "証明書コードを計算する（秘密値はこの関数とリセット処理だけが使う）"],
      ["handleReg(id)", "REG の処理。コード計算・登録・CRT 送信"],
      ["handleVrf(id, code)", "VRF の処理。登録とコードを確かめて RES を送信"],
      ["resetSecret()", "秘密値の再生成と登録リストの消去"],
      ["radio.onReceivedString", "受信した文字列を「:」で分け、種別で handleReg / handleVrf に振り分ける"],
      ["basic.forever（メインループ）", "A・B の押している時間を測り、押す／長押しを判定する"],
    ],
  },
  sender: {
    role: "送信者", hex: "final2", fig: "fig4_state_sender.png",
    summary: [
      "3台の micro:bit で「なりすまし」を見分ける仕組みを作る作品のうち、送信者の役割を持つプログラムである。",
      "送信者は、まず認証局に登録して証明書（ID とコード）をもらう。そのあと B を押すと、温度センサーで測った温度に証明書を付けて受信者へ送る。受信者が本物と確認できると受信確認が返ってくる。",
      "証明書を持っていない状態では送信できない。",
    ],
    ops: [
      ["電源を入れる", "－", "「SEND」の文字が流れ、ID（最初は1）を数値で表示したあと、未登録の自作画像を表示する"],
      ["Aを押す", "ID が 1〜8", "ID を1増やして数値で表示する。持っていた証明書は捨て、未登録の画像に戻る"],
      ["Aを押す", "ID が 9", "ID を1に戻して表示する。証明書の扱いは上と同じ"],
      ["A+Bを同時に押す", "－", "REG:<ID> を送信し、証明書待ちになる"],
      ["（無線）CRT を受信", "証明書待ちで、ID が自分と同じ", "証明書を保存し、チェックのアイコンを表示して受け取り音を鳴らす"],
      ["（無線）CRT を受信", "ID が自分と違う", "何もしない（無視する）"],
      ["何も受信しない", "証明書待ちで 2000ms 経過", "エラー音を鳴らし、未登録の画像に戻る"],
      ["Bを押す", "証明書あり", "温度を測り、DAT:<ID>:<コード>:<温度> を送信する。温度を数値で表示し、受信確認待ちになる"],
      ["Bを押す", "証明書なし", "送信しない。×のアイコンを表示してエラー音を鳴らす"],
      ["（無線）数値を受信", "受信確認待ちで、値が自分の ID", "受信確認音を鳴らし、チェックのアイコンを表示する"],
      ["何も受信しない", "受信確認待ちで 2000ms 経過", "エラー音を鳴らし、チェックのアイコンに戻る（証明書はそのまま）"],
      ["ロゴをタッチする", "証明書あり", "証明書コードを文字で流す"],
      ["ロゴをタッチする", "証明書なし", "「NO CERT」を文字で流す"],
    ],
    features: [
      [1, "ID を切り替える"],
      [3, "温度を送信する"],
      [5, "認証局に登録を求める"],
      [6, "証明書コードを確認する"],
      [8, "送る温度を測る"],
      [10, "証明書ありでチェック、エラーで×を表示する"],
      [11, "ID と温度を数値で表示する"],
      [12, "起動時の「SEND」、証明書コードを流す"],
      [13, "未登録の自作画像を表示する"],
      [15, "受け取り音・受信確認音・エラー音を鳴らす"],
      [16, "受信確認（数値＝自分の ID）を受け取る"],
      [17, "REG / DAT を送信し、CRT を受信する"],
    ],
    modules: [
      ["changeId()", "ID を 1〜9 で切り替え、証明書を捨てる"],
      ["requestCert()", "REG を送信して証明書待ちにする"],
      ["sendData()", "温度を測って DAT を送信し、受信確認待ちにする"],
      ["radio.onReceivedString", "CRT を受け取り、ID が同じなら証明書を保存する"],
      ["radio.onReceivedNumber", "受信確認を受け取る"],
      ["basic.forever（メインループ）", "待ち時間（2000ms）のタイムアウトを確かめる"],
    ],
  },
  receiver: {
    role: "受信者", hex: "final3", fig: "fig6_state_receiver.png",
    summary: [
      "3台の micro:bit で「なりすまし」を見分ける仕組みを作る作品のうち、受信者の役割を持つプログラムである。",
      "受信者は、送信者から温度と証明書を受け取ると、すぐには表示せず認証局に「この証明書は本物か」を問い合わせる。OK のときだけ温度を表示して送信者に受信確認を返し、NG のときは×を表示して温度は表示しない。",
      "認証局から応答がないときは、タイムアウトとして「?」を表示する。",
    ],
    ops: [
      ["電源を入れる", "－", "「RECV」の文字が流れ、小さいひし形のアイコンを表示する（待機）"],
      ["（無線）DAT を受信", "待機中", "VRF:<ID>:<コード> を送信し、検証中の自作画像を表示する。400ms ごとに最下段の LED を右から1個ずつ消す"],
      ["（無線）DAT を受信", "検証待ちの最中", "何もしない（先に受けたものを処理する）"],
      ["（無線）RES:OK を受信", "検証待ちで、ID が同じ", "OK音を鳴らし、温度を数値で表示する。数値で ID を送信（受信確認）し、待機に戻る。OK件数を1増やす"],
      ["（無線）RES:NG を受信", "検証待ちで、ID が同じ", "×のアイコンを1秒表示して警告音を鳴らす。温度は表示しない。NG件数を1増やして待機に戻る"],
      ["（無線）RES を受信", "ID が違う、または待機中", "何もしない（無視する）"],
      ["何も受信しない", "検証待ちで 2000ms 経過", "「?」を流してタイムアウト音を鳴らす。温度は表示しない。待機に戻る"],
      ["Aを押す", "OK の受信が1回以上ある", "最後に OK だった温度を数値で表示する"],
      ["Aを押す", "OK の受信がまだない", "「-」を流す"],
      ["Bを押す", "－", "NG件数を数値で表示する"],
      ["A+Bを同時に押す", "－", "OK件数・NG件数・最後の温度を消して、待機に戻る"],
    ],
    features: [
      [1, "最後の温度を表示する"],
      [3, "NG件数を表示する"],
      [5, "記録を消す"],
      [10, "待機中のひし形、NG時の×を表示する"],
      [11, "温度・NG件数を数値で表示する"],
      [12, "起動時の「RECV」、タイムアウトの「?」を流す"],
      [13, "検証中の自作画像を表示する"],
      [14, "検証待ちの残り時間を、最下段の LED を1個ずつ消して示す"],
      [15, "OK音・警告音・タイムアウト音を鳴らす"],
      [16, "受信確認（数値＝送信者の ID）を送信する"],
      [17, "DAT / RES を受信し、VRF を送信する"],
    ],
    modules: [
      ["handleData(id, code, temp)", "DAT の処理。VRF を送信して検証待ちにする"],
      ["handleResult(id, ok)", "RES の処理。OK なら温度表示と受信確認、NG なら×表示"],
      ["showWaiting(elapsed)", "検証中の画像と、残り時間の LED を表示する"],
      ["radio.onReceivedString", "受信した文字列を「:」で分け、種別で振り分ける"],
      ["basic.forever（メインループ）", "検証待ちのタイムアウトと、残り時間の表示を更新する"],
    ],
  },
};

const ORDER = ["ca", "sender", "receiver"];
const workName = (k) => `${SYSTEM_NAME}_${WORKS[k].role}`;

// ---------- 文書の組み立て ----------
function build(key) {
  const w = WORKS[key];
  const kids = [];

  // 表紙
  kids.push(new Paragraph({ spacing: { before: 2400, after: 240 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "制御基礎 最終課題 仕様書", font: FONT, size: 40, bold: true })] }));
  kids.push(new Paragraph({ spacing: { after: 1200 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: workName(key), font: FONT, size: 32 })] }));
  kids.push(table(["項目", "内容"], [
    ["学籍番号", STUDENT_ID],
    ["氏名", STUDENT_NAME],
    ["作品名", workName(key)],
    ["役割", `${w.role}（3台構成のうち1台）`],
    ["hex のプロジェクト名", `${STUDENT_ID}_kiso_kadai_${w.hex}`],
    ["作成日", DATE],
    ["版", "第1版（提出1：実装前）"],
  ], [3, 7]));
  kids.push(new Paragraph({ children: [new PageBreak()] }));

  // 1. 作品名
  kids.push(h1("1. 作品名"));
  kids.push(p(workName(key)));
  kids.push(p(`この作品は、3つの作品（認証局・送信者・受信者）を組み合わせて動かすシステム「${SYSTEM_NAME}」の一部である。3つの作品は次のとおり。`));
  kids.push(table(["作品", "役割", "hex のプロジェクト名"],
    ORDER.map((k) => [workName(k) + (k === key ? "（この作品）" : ""), WORKS[k].role, `${STUDENT_ID}_kiso_kadai_${WORKS[k].hex}`]),
    [5, 2, 4]));
  kids.push(gap());

  // 2. 概要
  kids.push(h1("2. 概要"));
  w.summary.forEach((t) => kids.push(p(t)));
  kids.push(h2("2.1 システム全体の構成"));
  kids.push(p("3台は同じ無線グループで通信する。無線はすべての台に届くため、各台はメッセージの種別を見て、自分あてのものだけを処理する。"));
  kids.push(image("fig1_system.png"));
  kids.push(caption("図1 システム構成図"));

  // 3. 操作方法
  kids.push(h1("3. 操作方法"));
  kids.push(p("「何をすると、何が起きるか」を条件ごとに書く。（無線）とある行は、ほかの台から届いたときの動きである。"));
  kids.push(table(["操作", "条件", "起きること"], w.ops, [3, 3, 7]));
  kids.push(h2("3.1 鳴らす音"));
  kids.push(table(["場面", "音"], SOUNDS[key], [6, 4]));
  kids.push(h2("3.2 自作画像"));
  kids.push(p("LED に表示する自作画像は次のとおり（赤が点灯）。この作品で使うのは、見出しに役割名が付いた画像である。"));
  kids.push(image("fig7_led_images.png", 520));
  kids.push(caption("図2 自作画像"));

  // 4. 使う機能
  kids.push(h1("4. 使う機能"));
  kids.push(p(`機能一覧から、この作品では次の ${w.features.length} 個を使う。`));
  kids.push(table(["番号", "機能", "この作品での使い方"],
    w.features.map(([n, use]) => [String(n), FEATURES[n], use]), [1, 4, 7]));
  kids.push(h2("4.1 3作品の合計"));
  const used = Object.keys(FEATURES).map(Number).filter((n) => ORDER.some((k) => WORKS[k].features.some(([m]) => m === n)));
  kids.push(p(`3作品を合わせると、機能一覧の17個のうち ${used.length} 個を使う（10個以上の条件を満たす）。〇が使う機能である。`));
  kids.push(table(["番号", "機能", "認証局", "送信者", "受信者"],
    Object.keys(FEATURES).map(Number).map((n) => [String(n), FEATURES[n],
      ...ORDER.map((k) => (WORKS[k].features.some(([m]) => m === n) ? "〇" : ""))]),
    [1, 5, 2, 2, 2]));

  // 5. 通信の仕様
  kids.push(h1("5. 通信の仕様"));
  kids.push(h2("5.1 メッセージの形式"));
  kids.push(p("文字列は「種別:値:値」の形で、区切りは「:」とする（無線の文字列は19文字以内）。種別が違うもの、区切りの数が合わないもの、ID が 1〜9 以外のものは無視する。"));
  kids.push(table(["種別", "形式", "向き", "意味", "例"], MESSAGES, [1.2, 3.2, 2.4, 3.6, 2]));
  kids.push(h2("5.2 正常な流れ"));
  kids.push(image("fig2_sequence_ok.png", 520));
  kids.push(caption("図3 通信シーケンス図（正常系）"));
  kids.push(h2("5.3 異常な場合"));
  kids.push(image("fig3_sequence_ng.png", 520));
  kids.push(caption("図4 通信シーケンス図（偽の証明書・応答なし）"));
  kids.push(h2("5.4 認証の仕組み"));
  kids.push(bullet("認証局だけが秘密値を持つ。証明書コードは (ID×131＋秘密値×7) を1000で割った余りで、秘密値を知らないと正しいコードを作れない。"));
  kids.push(bullet("受信者は自分ではコードを確かめられないので、必ず認証局に問い合わせる（VRF）。"));
  kids.push(bullet("認証局は「その ID が登録済み」かつ「コードが一致」のときだけ OK を返す。"));
  kids.push(bullet("認証局で A を長押しすると秘密値が変わり、登録リストも空になるので、それまでの証明書はすべて NG になる（失効）。"));
  kids.push(bullet("例：秘密値が 727 のとき、ID 3 のコードは (3×131＋727×7) % 1000 ＝ (393＋5089) % 1000 ＝ 482。"));

  // 6. 状態遷移
  kids.push(h1(`6. ${w.role}の状態遷移`));
  kids.push(image(w.fig, 560));
  kids.push(caption(`図5 ${w.role}の状態遷移図`));

  // 7. 定数と境界値
  kids.push(h1("7. 定数と境界値"));
  kids.push(p("次の値で動きが切り替わる。単体テスト（提出2）では、境界の両側の値をテストする。"));
  kids.push(table(["名前", "値", "説明"], CONSTANTS, [3, 4, 6]));

  // 8. プログラム構成
  kids.push(h1("8. プログラムの構成（予定）"));
  kids.push(p("MakeCode（JavaScript）で作る。最終チェックで「どこで実装しているか」をすぐ答えられるよう、動きごとに関数を分ける。音は music.createSoundExpression と music.play で鳴らす。"));
  kids.push(table(["関数・イベント", "役割"], w.modules, [4, 8]));

  // 9. 制約
  kids.push(h1("9. 制約と注意"));
  kids.push(bullet("授業用の簡単な方式で、本物の暗号ではない。無線はすべての台に届くため、通信を見ている人は証明書をまねできる。"));
  kids.push(bullet("3台とも電源が入り、無線グループが同じ（77）であることが前提である。"));
  kids.push(bullet("近くに同じグループの micro:bit があると影響を受けるので、テストのときは無線グループを確認する。"));

  return new Document({
    creator: STUDENT_NAME, title: workName(key),
    styles: {
      default: { document: { run: { font: FONT, size: 21 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
          run: { font: FONT, size: 30, bold: true, color: "1F3864" },
          paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
          run: { font: FONT, size: 24, bold: true, color: "2F5496" },
          paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      ],
    },
    numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "・",
      alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 420, hanging: 280 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18 })] })] }) },
      children: kids,
    }],
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const k of ORDER) {
    const file = path.join(OUT, `${STUDENT_ID}_${STUDENT_NAME}_${workName(k)}.docx`);
    fs.writeFileSync(file, await Packer.toBuffer(build(k)));
    console.log(file);
  }
})();
