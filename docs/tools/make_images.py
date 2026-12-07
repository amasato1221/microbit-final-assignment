# 設計書用の図を作成するスクリプト
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Rectangle
import sys
plt.rcParams["font.family"] = "IPAGothic"
OUT = sys.argv[1]

C_CA, C_S, C_R = "#F6D7A7", "#BFD7EA", "#CDE8C4"

def box(ax, x, y, w, h, text, color, fs=12):
    ax.add_patch(FancyBboxPatch((x - w/2, y - h/2), w, h, boxstyle="round,pad=0.02",
                                fc=color, ec="#333", lw=1.5))
    ax.text(x, y, text, ha="center", va="center", fontsize=fs)

def arrow(ax, p1, p2, text="", color="#333", rad=0.0, fs=10, off=(0, 0), ls="-"):
    ax.add_patch(FancyArrowPatch(p1, p2, arrowstyle="-|>", mutation_scale=16, color=color,
                                 lw=1.6, connectionstyle=f"arc3,rad={rad}", linestyle=ls))
    if text:
        mx, my = (p1[0]+p2[0])/2 + off[0], (p1[1]+p2[1])/2 + off[1]
        ax.text(mx, my, text, ha="center", va="center", fontsize=fs,
                bbox=dict(fc="white", ec="none", alpha=0.9))

def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h), dpi=150)
    ax.set_xlim(0, w*10); ax.set_ylim(0, h*10); ax.axis("off")
    return fig, ax

def save(fig, name):
    fig.savefig(f"{OUT}/{name}", bbox_inches="tight", facecolor="white"); plt.close(fig)

# 1. システム構成図
fig, ax = canvas(10, 6)
box(ax, 50, 48, 26, 12, "認証局（CA）\nfinal1\n秘密値・登録リスト", C_CA)
box(ax, 15, 12, 24, 12, "送信者\nfinal2\n温度センサー・証明書", C_S)
box(ax, 85, 12, 24, 12, "受信者\nfinal3\n検証して表示", C_R)
arrow(ax, (20, 18.5), (40, 41.5), "①登録要求 REG", rad=-0.15, off=(-6, 2))
arrow(ax, (44, 41.5), (24, 18.5), "②証明書 CRT", rad=-0.15, off=(6, -2))
arrow(ax, (27.5, 12), (72.5, 12), "③データ＋証明書 DAT", off=(0, 2.5))
arrow(ax, (80, 18.5), (60, 41.5), "④検証依頼 VRF", rad=0.15, off=(6, 2))
arrow(ax, (56, 41.5), (76, 18.5), "⑤検証結果 RES", rad=0.15, off=(-6, -2))
arrow(ax, (72.5, 7), (27.5, 7), "⑥受信確認（数値＝送信者ID）", ls="--", off=(0, -2.5))
ax.text(50, 58, "無線グループ 77 で全台が同じ電波を受け取る（種別で自分あての通信だけ処理）",
        ha="center", fontsize=10, color="#555")
save(fig, "fig1_system.png")

# 2/3. シーケンス図
def sequence(name, title, msgs, h):
    fig, ax = canvas(10, h)
    xs = {"S": 15, "C": 50, "R": 85}
    top = h*10 - 6
    for k, lab, col in (("S", "送信者", C_S), ("C", "認証局", C_CA), ("R", "受信者", C_R)):
        box(ax, xs[k], top, 18, 6, lab, col)
        ax.plot([xs[k], xs[k]], [top-3, 2], color="#888", lw=1, ls="--")
    ax.text(50, h*10 - 0.5, title, ha="center", fontsize=12, weight="bold")
    y = top - 9
    for m in msgs:
        if m[0] == "note":
            _, who, text = m
            ax.text(xs[who], y, text, ha="center", va="center", fontsize=9,
                    bbox=dict(fc="#FFFBE6", ec="#C9A227"))
        else:
            a, b, text, ls = m
            arrow(ax, (xs[a], y), (xs[b], y), text, ls=ls, off=(0, 2.2), fs=10)
        y -= 7
    save(fig, name)

sequence("fig2_sequence_ok.png", "正常系：登録 → 送信 → 検証 → 表示", [
    ("note", "S", "A+B を押す（ID=3）"),
    ("S", "C", "REG:3", "-"),
    ("note", "C", "コード=(3×131+秘密値×7)%1000\nID 3 を登録リストへ"),
    ("C", "S", "CRT:3:482", "-"),
    ("note", "S", "証明書を保存・チェック表示"),
    ("note", "S", "B を押す（温度 24℃）"),
    ("S", "R", "DAT:3:482:24", "-"),
    ("note", "R", "検証中の画像を表示"),
    ("R", "C", "VRF:3:482", "-"),
    ("note", "C", "登録済み かつ コード一致"),
    ("C", "R", "RES:3:OK", "-"),
    ("note", "R", "24 を表示・OK音"),
    ("R", "S", "数値 3（受信確認）", "--"),
    ("note", "S", "チェック表示・確認音"),
], 11)

sequence("fig3_sequence_ng.png", "異常系：偽の証明書 / 応答なし", [
    ("note", "S", "偽の送信者（ID=5, コード123）"),
    ("S", "R", "DAT:5:123:30", "-"),
    ("R", "C", "VRF:5:123", "-"),
    ("note", "C", "未登録 または コード不一致"),
    ("C", "R", "RES:5:NG", "-"),
    ("note", "R", "×を表示・警告音\n温度は表示しない・受信確認なし"),
    ("note", "R", "別の DAT を受信して VRF 送信"),
    ("note", "C", "電源オフ等で応答なし"),
    ("note", "R", "2000ms 経過でタイムアウト\n「?」を表示・温度は表示しない"),
], 8)

# 4. 状態遷移図（直線の矢印。往復は左右にずらして描く）
import math
BW, BH = 24, 10
def clip(cx, cy, dx, dy):
    # 箱の中心から方向(dx,dy)へ進んで枠に当たる点
    tx = (BW/2 + 2.5) / abs(dx) if dx else 1e9
    ty = (BH/2 + 2.5) / abs(dy) if dy else 1e9
    t = min(tx, ty)
    return cx + dx*t, cy + dy*t

def states(name, title, nodes, edges, w=10, h=6, note=None):
    fig, ax = canvas(w, h)
    ax.text(w*5, h*10 - 1, title, ha="center", fontsize=12)
    for k, (x, y, text, col) in nodes.items():
        ax.add_patch(FancyBboxPatch((x - BW/2, y - BH/2), BW, BH, boxstyle="round,pad=0.02",
                                    fc=col, ec="#333", lw=1.5))
        ax.text(x, y, text, ha="center", va="center", fontsize=10)
    for a, b, text, side, lab in edges:
        x1, y1 = nodes[a][:2]; x2, y2 = nodes[b][:2]
        L = math.hypot(x2-x1, y2-y1); dx, dy = (x2-x1)/L, (y2-y1)/L
        px, py = -dy*side, dx*side            # 垂直方向にずらす
        s = clip(x1, y1, dx, dy); e = clip(x2, y2, -dx, -dy)
        s = (s[0]+px, s[1]+py); e = (e[0]+px, e[1]+py)
        ax.add_patch(FancyArrowPatch(s, e, arrowstyle="-|>", mutation_scale=15,
                                     color="#333", lw=1.5, shrinkA=0, shrinkB=0))
        # ラベルは矢印の垂直方向（ずらした側）へ、文字の大きさ分だけ離して置く
        ux, uy = (-dy, dx) if side >= 0 else (dy, -dx)
        lines = text.split("\n")
        hw = max(len(l) for l in lines) * 0.62 + 0.5
        hh = len(lines) * 1.1 + 0.3
        k = abs(ux) * hw + abs(uy) * hh + 1.0
        mx, my = (s[0]+e[0])/2 + ux*k + lab[0], (s[1]+e[1])/2 + uy*k + lab[1]
        ax.text(mx, my, text, ha="center", va="center", fontsize=9,
                bbox=dict(fc="white", ec="none", alpha=0.95))
    if note:
        ax.text(2, 4, note, fontsize=10, color="#555")
    save(fig, name)

states("fig4_state_sender.png", "送信者の状態遷移", {
    "N": (15, 18, "証明書なし\n（未登録の画像）", C_S),
    "W": (50, 42, "証明書待ち\n（最大2000ms）", C_S),
    "H": (85, 42, "証明書あり\n（チェックのアイコン）", C_S),
    "A": (85, 10, "受信確認待ち\n（最大2000ms）", C_S),
}, [
    ("N", "W", "A+B / REG送信", 2, (0, 0)),
    ("W", "N", "2000ms経過", 2, (0, 0)),
    ("W", "H", "CRT受信（自分のID）", 2, (0, 0)),
    ("H", "W", "A+B / 再登録", 2, (0, 0)),
    ("H", "A", "B / DAT送信", 2, (0, 0)),
    ("A", "H", "数値=自ID受信\nまたは2000ms経過", 2, (0, 0)),
    ("H", "N", "A / ID変更（証明書を破棄）", -0.01, (0, 0)),
])

states("fig5_state_ca.png", "認証局の状態遷移", {
    "I": (50, 30, "待機\n（鍵の自作画像）", C_CA),
    "P": (15, 48, "発行・判定\n（REG→CRT / VRF→RES）", C_CA),
    "R": (85, 48, "秘密値更新\n（全証明書を失効）", C_CA),
    "D": (50, 6, "情報表示\n（件数・登録ID）", C_CA),
}, [
    ("I", "P", "REG / VRF 受信", 2, (0, 0)),
    ("P", "I", "応答を送信", 2, (0, 0)),
    ("I", "R", "Aを2000ms以上押す", 2, (0, 0)),
    ("R", "I", "完了の音", 2, (0, 0)),
    ("I", "D", "B / Bの長押し / ロゴ", 2, (0, 0)),
    ("D", "I", "表示後", 2, (0, 0)),
])

states("fig6_state_receiver.png", "受信者の状態遷移", {
    "I": (15, 30, "待機\n（小さいひし形）", C_R),
    "V": (50, 30, "検証待ち\n（検証中の画像）\n下段を1個ずつ消灯", C_R),
    "O": (85, 52, "OK\n温度表示・受信確認送信", C_R),
    "G": (85, 30, "NG\n×表示・警告音", C_R),
    "T": (85, 8, "タイムアウト\n「?」表示", C_R),
}, [
    ("I", "V", "DAT受信\nVRF送信", 0, (0, 0)),
    ("V", "O", "RES:OK", 0, (0, 0)),
    ("V", "G", "RES:NG", 0, (0, 0)),
    ("V", "T", "2000ms経過", 0, (0, 0)),
], note="OK・NG・タイムアウトの表示が終わると待機に戻る")
ax_note = None
# 7. 自作画像
imgs = {
    "認証局：鍵（待機）": ["###..", "#.#..", "#####", "...#.", "...##"],
    "受信者：検証中": ["#####", ".###.", "..#..", ".###.", "#####"],
    "送信者：未登録": [".###.", "...#.", "..#..", ".....", "..#.."],
}
fig, axs = plt.subplots(1, 3, figsize=(9, 3.4), dpi=150)
for ax, (t, rows) in zip(axs, imgs.items()):
    ax.set_xlim(0, 5); ax.set_ylim(0, 5); ax.axis("off"); ax.set_aspect("equal")
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            ax.add_patch(Rectangle((c+0.1, 4-r+0.1), 0.8, 0.8,
                                   fc="#E53935" if ch == "#" else "#3A3A3A"))
    ax.set_title(t, fontsize=11)
fig.patch.set_facecolor("white")
save(fig, "fig7_led_images.png")
print("done")
