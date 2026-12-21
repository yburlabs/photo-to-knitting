# Свитер для GarmentCode из тех же деталей выкройки: половинки переда и спинки, половинки рукавов, швы
import json
import math
import os

d = json.load(open("parts.json"))
s, q = d["s"], d["q"]
fr, bk, sl = d["parts"]["front"]["rows"], d["parts"]["back"]["rows"], d["parts"]["sleeve"]["rows"]
Wh = d["parts"]["front"]["W"] / s / 2
side_top = next(r for r, seg in enumerate(fr) if seg[0][0] > 0)
ST = side_top / q
U = (side_top - round(d["m"]["armhole"] * q)) / q
Top = len(fr) / q
Nh = d["m"]["neck"] / 2
ndf = d["parts"]["front"]["extra"]["nd"] / q
ndb = d["parts"]["back"]["extra"]["nd"] / q
L = len(sl) / q
Ht = (sl[-1][0][1] - sl[-1][0][0]) / s / 2
Hc = (sl[0][0][1] - sl[0][0][0]) / s / 2
# для калибровки: длиннее или короче корпус (пояс над проймой не меняется) и шире или уже
dL = (float(os.environ.get("LEN", 1)) - 1) * Top
U, ST, Top = U + dL, ST + dL, Top + dL
Wh *= float(os.environ.get("WID", 1))
# горловина, пройма и манжета, см: ширина горловины, глубина проймы (она же половина верха рукава), ширина манжеты в разложенном виде
Nh = float(os.environ.get("NECKW", 2 * Nh)) / 2
if "ARMH" in os.environ:
    U = ST - float(os.environ["ARMH"])
    Ht = float(os.environ["ARMH"])
Hc = float(os.environ.get("CUFF", Hc))
y0 = float(os.environ.get("NECK", 141)) - Top
ang = float(os.environ.get("ANG", 40))  # угол рук манекена вниз от горизонтали
ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))


def E(n, curve=None):
    return [dict(endpoints=[i, (i + 1) % n]) for i in range(n)]


def panel(v, t, rot=(0, 0, 0)):
    return dict(translation=list(t), rotation=list(rot), vertices=[list(map(float, p)) for p in v], edges=E(len(v)))


P = {}
P["lf"] = panel([(0, 0), (Wh, 0), (Wh, U), (Wh, ST), (Nh, Top), (0, Top - ndf)], (0, y0, 25))
P["rf"] = panel([(0, 0), (0, Top - ndf), (-Nh, Top), (-Wh, ST), (-Wh, U), (-Wh, 0)], (0, y0, 25))
P["lb"] = panel([(0, 0), (0, Top - ndb), (Nh, Top), (Wh, ST), (Wh, U), (Wh, 0)], (0, y0, -20))
P["rb"] = panel([(0, 0), (-Wh, 0), (-Wh, U), (-Wh, ST), (-Nh, Top), (0, Top - ndb)], (0, y0, -20))
tip = (Wh + 1, y0 + ST)
TL = (tip[0] + L * ca, tip[1] - L * sa)
TR = (-TL[0], TL[1])
P["lsf"] = panel([(0, 0), (-L, 0), (-L, -Ht), (0, -Hc)], (TL[0], TL[1], 17.5), (0, 0, -ang))
P["lsb"] = panel([(0, 0), (0, -Hc), (-L, -Ht), (-L, 0)], (TL[0], TL[1], -12.5), (0, 0, -ang))
P["rsf"] = panel([(0, 0), (0, -Hc), (L, -Ht), (L, 0)], (TR[0], TR[1], 17.5), (0, 0, ang))
P["rsb"] = panel([(0, 0), (L, 0), (L, -Ht), (0, -Hc)], (TR[0], TR[1], -12.5), (0, 0, ang))
st = lambda a, ea, b, eb: [dict(panel=a, edge=ea), dict(panel=b, edge=eb)]
S = [
    st("lf", 5, "rf", 0),
    st("lb", 0, "rb", 5),
    st("lf", 1, "lb", 4),
    st("rf", 4, "rb", 1),
    st("lf", 3, "lb", 2),
    st("rf", 2, "rb", 3),
    st("lf", 2, "lsf", 1),
    st("lb", 3, "lsb", 2),
    st("rf", 3, "rsf", 2),
    st("rb", 2, "rsb", 1),
    st("lsf", 0, "lsb", 3),
    st("rsf", 3, "rsb", 0),
    st("lsf", 2, "lsb", 1),
    st("rsf", 1, "rsb", 2),
]
spec = dict(
    pattern=dict(panels=P, stitches=S, panel_order=list(P)),
    parameters={},
    parameter_order=[],
    properties=dict(curvature_coords="relative", normalize_panel_translation=False, normalized_edge_loops=True, units_in_meter=100),
)

os.makedirs("gcin", exist_ok=True)
json.dump(spec, open("gcin/sweater_specification.json", "w"), indent=1)
print(f"Wh {Wh:.1f} U {U:.1f} ST {ST:.1f} Top {Top:.1f} neck {ndf:.1f}/{ndb:.1f}, рукав L {L:.1f} верх {Ht:.1f} манжета {Hc:.1f}")
