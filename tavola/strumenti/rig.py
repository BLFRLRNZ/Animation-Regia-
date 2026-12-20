#!/usr/bin/env python3
"""
Lo scheletro sulle viste della tavola: per ogni vista (profilo, tre quarti, fronte) le ossa sul disegno,
la rete di triangoli che copre la figura e, per ogni punto della rete, quanto lo muove ciascun osso.
Le zone (testa, manica, fiocco, gonna...) le segno io sul disegno; i pesi dentro una zona li calcola il
programma, sfumando lungo le ossa. Esce rig.json con le immagini pronte per il motore anime.
"""
import json
import math

import cv2
import numpy as np
from PIL import Image

PX_M = 567.0          # pixel della tavola per metro (la figura e' alta ~952 px senza chignon = 1,68 m)
CELLA = 9             # lato della rete in pixel della tavola


def poli(pts):
    return np.array(pts, np.float32)


def dentro(P, poly):
    """Punti dentro il poligono (pixel)."""
    poly = np.asarray(poly, np.float32)
    return np.array([cv2.pointPolygonTest(poly, (float(x), float(y)), False) >= 0 for x, y in P])


def smooth(a, b, x):
    t = np.clip((np.asarray(x, np.float64) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def proiezione_su(P, a, b):
    """Posizione lungo il segmento a-b (0..1) e distanza dal segmento."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    t = np.clip(((P - a) @ d) / max(d @ d, 1e-9), 0, 1)
    q = a + t[:, None] * d
    return t, np.linalg.norm(P - q, axis=1)


def rete(alfa, cella=CELLA, margine=2):
    """Griglia di triangoli sulla figura: tengo le celle che toccano pixel opachi."""
    H, W = alfa.shape
    m = cv2.dilate((alfa > 8).astype(np.uint8), np.ones((2 * margine + 1,) * 2, np.uint8))
    nx, ny = W // cella + 2, H // cella + 2
    idx = -np.ones((ny, nx), int)
    V, T = [], []
    for j in range(ny - 1):
        for i in range(nx - 1):
            x0, y0 = i * cella, j * cella
            if not m[y0:min(H, y0 + cella + 1), x0:min(W, x0 + cella + 1)].any():
                continue
            ids = []
            for (dj, di) in ((0, 0), (0, 1), (1, 1), (1, 0)):
                if idx[j + dj, i + di] < 0:
                    idx[j + dj, i + di] = len(V)
                    V.append([min((i + di) * cella, W), min((j + dj) * cella, H)])
                ids.append(idx[j + dj, i + di])
            a, b, c, d = ids
            T += [[a, b, c], [a, c, d]]
    return np.array(V, np.float64), np.array(T, int)


def ritaglia_piede(img, poly_piede, fuori_gonna):
    """Il piede diventa un pezzo a parte; nel disegno resta la gonna (rattoppata) e sparisce la punta fuori."""
    H, W = img.shape[:2]
    mp = np.zeros((H, W), np.uint8)
    cv2.fillPoly(mp, [np.int32(poly_piede)], 255)
    pezzo = img.copy()
    pezzo[..., 3] = (pezzo[..., 3].astype(np.float32) * (mp / 255.0)).astype(np.uint8)
    ys, xs = np.nonzero(pezzo[..., 3] > 4)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    pezzo = pezzo[y0:y1, x0:x1]
    base = img.copy()
    # dentro la gonna: rattoppo con i colori vicini; fuori dalla gonna: trasparente
    mf = np.zeros((H, W), np.uint8)
    cv2.fillPoly(mf, [np.int32(fuori_gonna)], 255)
    via = (mp > 0) & (mf > 0)
    ripara = (mp > 0) & (mf == 0)
    rgb = cv2.inpaint(np.ascontiguousarray(base[..., :3]), ripara.astype(np.uint8) * 255, 6, cv2.INPAINT_TELEA)
    base[..., :3] = np.where(ripara[..., None], rgb, base[..., :3])
    base[..., 3] = np.where(via, 0, base[..., 3])
    return base, pezzo, (int(x0), int(y0))


# ---------------------------------------------------------------- le tre viste
def vista_profilo():
    img = np.array(Image.open('profilo.png').convert('RGBA'))
    piede = [(132, 858), (151, 856), (161, 898), (173, 914), (197, 921), (198, 946), (191, 964), (138, 966), (126, 950), (128, 918)]
    fuori = [(158, 905), (210, 905), (210, 972), (150, 972), (150, 935)]
    img, geta, g0 = ritaglia_piede(img, piede, fuori)
    ossa = {
        'bacino': [(118, 470), (125, 330)], 'petto': [(125, 330), (122, 175)], 'collo': [(122, 175), (130, 135)],
        'testa': [(130, 135), (105, 18)],
        'braccio': [(112, 195), (128, 320)], 'avambraccio': [(128, 320), (115, 440)], 'mano': [(115, 440), (110, 492)],
        'manica0': [(92, 330), (84, 455)], 'manica1': [(84, 455), (77, 580)], 'manica2': [(77, 580), (70, 708)],
        'nappa0': [(72, 86), (70, 120)], 'nappa1': [(70, 120), (67, 156)],
        'fioccoN0': [(40, 372), (37, 400)], 'fioccoN1': [(37, 400), (34, 428)],
        'orloD': [(118, 470), (166, 950)], 'orloT': [(118, 470), (38, 950)],
    }
    padri = {'petto': 'bacino', 'collo': 'petto', 'testa': 'collo', 'braccio': 'petto', 'avambraccio': 'braccio',
             'mano': 'avambraccio', 'orloD': 'bacino', 'orloT': 'bacino'}
    catene = {'manica': {'ossa': ['manica0', 'manica1', 'manica2'], 'attacco': 'avambraccio', 'peso': 0.55},
              'nappa': {'ossa': ['nappa0', 'nappa1'], 'attacco': 'testa', 'peso': 0.4},
              'fioccoN': {'ossa': ['fioccoN0', 'fioccoN1'], 'attacco': 'bacino', 'peso': 0.4}}
    zone = {
        'nappa': poli([(50, 84), (96, 84), (98, 162), (48, 162)]),
        'testa': poli([(0, 0), (210, 0), (210, 140), (163, 140), (150, 132), (126, 128), (110, 140), (98, 150), (0, 150)]),
        'manica': poli([(92, 184), (152, 192), (157, 320), (146, 430), (134, 500), (100, 500), (100, 600), (102, 712),
                        (36, 716), (36, 600), (52, 420), (66, 330), (76, 240), (84, 200)]),
        'fiocco': poli([(12, 232), (92, 232), (94, 300), (88, 380), (60, 436), (14, 436)]),
    }

    def pesi(P):
        x, y = P[:, 0], P[:, 1]
        W = {}
        def add(n, w):
            W[n] = W.get(n, 0) + w
        zn = {k: dentro(P, v) for k, v in zone.items()}
        out = []
        for k in range(len(P)):
            px, py = x[k], y[k]
            w = {}
            def a(n, v):
                if v > 1e-4:
                    w[n] = w.get(n, 0) + v
            if zn['nappa'][k] and py > 84:
                t = smooth(86, 156, py)
                a('testa', float(1 - smooth(84, 104, py)))
                a('nappa0', float(smooth(84, 104, py) * (1 - t)))
                a('nappa1', float(smooth(84, 104, py) * t))
            elif zn['testa'][k] or py < 128:
                s = float(smooth(132, 168, py)) if px > 108 else 0.0     # il collo sfuma verso il petto
                a('testa', 1 - s)
                a('collo', s)
            elif zn['manica'][k]:
                braccio = px > 96 and py < 500
                if braccio:
                    g = float(smooth(300, 340, py))
                    sp = float(1 - smooth(188, 232, py))                  # vicino alla spalla segue anche il petto
                    m = float(smooth(436, 452, py))
                    a('petto', sp)
                    a('braccio', (1 - sp) * (1 - g))
                    a('avambraccio', (1 - sp) * g * (1 - m))
                    a('mano', (1 - sp) * g * m)
                else:
                    top = float(1 - smooth(330, 400, py))                 # in alto la tasca segue il braccio
                    a('avambraccio', top * 0.6)
                    a('braccio', top * 0.4)
                    t = (py - 330) / (708 - 330)
                    for i, (lo, hi) in enumerate(((-1, 0.33), (0.33, 0.66), (0.66, 2))):
                        c = 1.0 - min(1.0, max(0.0, (abs(t - (i + 0.5) / 3) * 3 - 0.5) * 2))
                        a(f'manica{i}', (1 - top) * max(c, 0))
            elif zn['fiocco'][k]:
                if py > 370 and px < 60:
                    t = float(smooth(372, 428, py))
                    a('bacino', 1 - smooth(368, 384, py))
                    a('fioccoN0', smooth(368, 384, py) * (1 - t))
                    a('fioccoN1', smooth(368, 384, py) * t)
                else:
                    a('bacino', 0.7)
                    a('petto', 0.3)
            elif py < 330:
                s = float(1 - smooth(150, 190, py)) if px > 108 else 0.0
                b = float(smooth(270, 330, py))
                a('collo', s)
                a('petto', (1 - s) * (1 - b * 0.5))
                a('bacino', (1 - s) * b * 0.5)
            else:                                                         # gonna: bacino in alto, orli in basso
                t = float(smooth(420, 950, py)) ** 1.2
                fr = float(smooth(70, 150, px))
                a('bacino', 1 - t)
                a('orloD', t * fr)
                a('orloT', t * (1 - fr))
            out.append(w)
        return out

    def morbido(P):
        x, y = P[:, 0], P[:, 1]
        return (y > 300) & ~((x > 96) & (y < 505)) & (y < 940)

    def liberta(P):
        x, y = P[:, 0], P[:, 1]
        man = dentro(P, zone['manica'])
        L = np.zeros(len(P))
        tasca = man & ~((x > 96) & (y < 500))
        L[tasca] = 0.9 * smooth(340, 712, y[tasca])
        gonna = ~man & (y > 470) & ~dentro(P, zone['fiocco'])
        L[gonna] = 0.9 * smooth(500, 950, y[gonna]) ** 1.3
        nap = dentro(P, zone['nappa'])
        L[nap] = 0.85 * smooth(86, 150, y[nap])
        return np.clip(L, 0, 1)

    return {'img': img, 'ossa': ossa, 'padri': padri, 'catene': catene, 'pesi': pesi, 'morbido': morbido,
            'liberta': liberta, 'piede': {'img': geta, 'origine': g0, 'caviglia': (150, 922), 'punta': (196, 950)},
            'suolo': (118, 968), 'gambe': {'anca': (118, 470), 'ginocchio': (128, 700), 'caviglia': (150, 922)}}


def vista_tre_quarti():
    img = np.array(Image.open('tre_quarti.png').convert('RGBA'))
    ossa = {
        'bacino': [(118, 470), (128, 330)], 'petto': [(128, 330), (112, 178)], 'collo': [(112, 178), (112, 138)],
        'testa': [(112, 138), (100, 20)],
        'manicaD0': [(118, 300), (108, 440)], 'manicaD1': [(108, 440), (100, 580)], 'manicaD2': [(100, 580), (92, 710)],
        'manicaS0': [(205, 330), (215, 440)], 'manicaS1': [(215, 440), (222, 560)],
        'nappa0': [(48, 92), (46, 124)], 'nappa1': [(46, 124), (44, 160)],
        'fioccoN0': [(42, 392), (40, 418)],
    }
    padri = {'petto': 'bacino', 'collo': 'petto', 'testa': 'collo'}
    catene = {'manicaD': {'ossa': ['manicaD0', 'manicaD1', 'manicaD2'], 'attacco': 'petto', 'peso': 1.0},
              'manicaS': {'ossa': ['manicaS0', 'manicaS1'], 'attacco': 'petto', 'peso': 0.8},
              'nappa': {'ossa': ['nappa0', 'nappa1'], 'attacco': 'testa', 'peso': 0.4},
              'fioccoN': {'ossa': ['fioccoN0'], 'attacco': 'bacino', 'peso': 0.4}}
    zone = {
        'nappa': poli([(28, 88), (70, 88), (72, 166), (26, 166)]),
        'testa': poli([(0, 0), (272, 0), (272, 150), (160, 150), (140, 140), (110, 146), (95, 160), (0, 160)]),
        'manicaD': poli([(96, 230), (130, 250), (132, 420), (124, 560), (118, 712), (60, 716), (58, 600), (72, 430),
                         (84, 300)]),
        'manicaS': poli([(188, 300), (228, 310), (238, 400), (272, 440), (272, 470), (236, 470), (232, 560), (196, 560),
                         (190, 430)]),
        'fiocco': poli([(10, 250), (70, 250), (74, 340), (60, 440), (10, 440)]),
    }

    def pesi(P):
        x, y = P[:, 0], P[:, 1]
        zn = {k: dentro(P, v) for k, v in zone.items()}
        out = []
        for k in range(len(P)):
            px, py = x[k], y[k]
            w = {}
            def a(n, v):
                if v > 1e-4:
                    w[n] = w.get(n, 0) + float(v)
            if zn['nappa'][k] and py > 90:
                t = smooth(92, 160, py)
                a('testa', 1 - smooth(88, 108, py))
                a('nappa0', smooth(88, 108, py) * (1 - t))
                a('nappa1', smooth(88, 108, py) * t)
            elif zn['testa'][k] or py < 132:
                s = float(smooth(140, 176, py)) if 85 < px < 175 else 0.0
                a('testa', 1 - s)
                a('collo', s)
            elif zn['manicaD'][k]:
                t = (py - 300) / (710 - 300)
                top = float(1 - smooth(260, 340, py))
                a('petto', top)
                for i in range(3):
                    c = 1.0 - min(1.0, max(0.0, (abs(t - (i + 0.5) / 3) * 3 - 0.5) * 2))
                    a(f'manicaD{i}', (1 - top) * max(c, 0))
            elif zn['manicaS'][k]:
                t = (py - 330) / (560 - 330)
                top = float(1 - smooth(330, 380, py))
                a('petto', top)
                a('manicaS0', (1 - top) * (1 - smooth(0.3, 0.7, t)))
                a('manicaS1', (1 - top) * smooth(0.3, 0.7, t))
            elif zn['fiocco'][k]:
                if py > 388 and px < 60:
                    a('bacino', 1 - smooth(388, 400, py))
                    a('fioccoN0', smooth(388, 400, py))
                else:
                    a('bacino', 0.7)
                    a('petto', 0.3)
            elif py < 330:
                s = float(1 - smooth(150, 195, py)) if 85 < px < 175 else 0.0
                b = float(smooth(270, 330, py))
                a('collo', s)
                a('petto', (1 - s) * (1 - b * 0.5))
                a('bacino', (1 - s) * b * 0.5)
            else:
                a('bacino', 1.0)
            out.append(w)
        return out

    return {'img': img, 'ossa': ossa, 'padri': padri, 'catene': catene, 'pesi': pesi, 'suolo': (120, 972)}


def vista_fronte():
    img = np.array(Image.open('fronte.png').convert('RGBA'))
    ossa = {
        'bacino': [(205, 480), (205, 330)], 'petto': [(205, 330), (210, 180)], 'collo': [(210, 180), (210, 145)],
        'testa': [(210, 145), (205, 22)],
        'manicaD0': [(95, 300), (80, 450)], 'manicaD1': [(80, 450), (70, 600)], 'manicaD2': [(70, 600), (66, 760)],
        'manicaS0': [(315, 300), (330, 450)], 'manicaS1': [(330, 450), (340, 600)], 'manicaS2': [(340, 600), (344, 760)],
        'nappaD0': [(150, 100), (150, 140)], 'nappaS0': [(270, 100), (270, 140)],
    }
    padri = {'petto': 'bacino', 'collo': 'petto', 'testa': 'collo'}
    catene = {'manicaD': {'ossa': ['manicaD0', 'manicaD1', 'manicaD2'], 'attacco': 'petto', 'peso': 1.0},
              'manicaS': {'ossa': ['manicaS0', 'manicaS1', 'manicaS2'], 'attacco': 'petto', 'peso': 1.0},
              'nappaD': {'ossa': ['nappaD0'], 'attacco': 'testa', 'peso': 0.4},
              'nappaS': {'ossa': ['nappaS0'], 'attacco': 'testa', 'peso': 0.4}}
    zone = {
        'nappaD': poli([(138, 96), (166, 96), (166, 150), (138, 150)]),
        'nappaS': poli([(258, 96), (290, 96), (290, 150), (258, 150)]),
        'testa': poli([(110, 0), (300, 0), (300, 160), (250, 160), (236, 150), (210, 165), (184, 150), (170, 160),
                       (110, 160)]),
        'manicaD': poli([(130, 205), (150, 290), (140, 420), (118, 600), (112, 770), (40, 770), (50, 600), (40, 440),
                         (0, 430), (0, 380), (60, 360), (90, 260)]),
        'manicaS': poli([(282, 205), (318, 260), (345, 360), (405, 380), (405, 430), (366, 440), (356, 600), (366, 770),
                         (292, 770), (286, 600), (270, 420), (262, 290)]),
    }

    def pesi(P):
        x, y = P[:, 0], P[:, 1]
        zn = {k: dentro(P, v) for k, v in zone.items()}
        out = []
        for k in range(len(P)):
            px, py = x[k], y[k]
            w = {}
            def a(n, v):
                if v > 1e-4:
                    w[n] = w.get(n, 0) + float(v)
            nap = 'nappaD' if zn['nappaD'][k] else 'nappaS' if zn['nappaS'][k] else None
            if nap and py > 100:
                a('testa', 1 - smooth(100, 118, py))
                a(nap + '0', smooth(100, 118, py))
            elif zn['testa'][k] or py < 138:
                s = float(smooth(150, 185, py)) if 170 < px < 250 else 0.0
                a('testa', 1 - s)
                a('collo', s)
            elif zn['manicaD'][k] or zn['manicaS'][k]:
                lato = 'manicaD' if zn['manicaD'][k] else 'manicaS'
                t = (py - 300) / (760 - 300)
                top = float(1 - smooth(250, 340, py))
                a('petto', top)
                for i in range(3):
                    c = 1.0 - min(1.0, max(0.0, (abs(t - (i + 0.5) / 3) * 3 - 0.5) * 2))
                    a(f'{lato}{i}', (1 - top) * max(c, 0))
            elif py < 330:
                s = float(1 - smooth(160, 200, py)) if 170 < px < 250 else 0.0
                b = float(smooth(270, 330, py))
                a('collo', s)
                a('petto', (1 - s) * (1 - b * 0.5))
                a('bacino', (1 - s) * b * 0.5)
            else:
                a('bacino', 1.0)
            out.append(w)
        return out

    return {'img': img, 'ossa': ossa, 'padri': padri, 'catene': catene, 'pesi': pesi, 'suolo': (205, 975)}


def vista_dietro():
    img = np.array(Image.open('dietro.png').convert('RGBA'))
    ossa = {
        'bacino': [(170, 480), (170, 330)], 'petto': [(170, 330), (170, 188)], 'collo': [(170, 188), (170, 150)],
        'testa': [(170, 150), (168, 20)],
        'braccioS': [(90, 205), (55, 318)], 'avambraccioS': [(55, 318), (24, 408)], 'manoS': [(24, 408), (6, 432)],
        'braccioD': [(250, 205), (285, 318)], 'avambraccioD': [(285, 318), (318, 408)], 'manoD': [(318, 408), (338, 432)],
        'manicaS0': [(62, 400), (56, 512)], 'manicaS1': [(56, 512), (52, 624)], 'manicaS2': [(52, 624), (50, 736)],
        'manicaD0': [(280, 400), (284, 510)], 'manicaD1': [(284, 510), (287, 618)], 'manicaD2': [(287, 618), (289, 726)],
        'nappaS0': [(101, 112), (99, 138)], 'nappaD0': [(201, 112), (203, 138)],
        'orloS': [(170, 480), (40, 982)], 'orloD': [(170, 480), (306, 982)],
    }
    padri = {'petto': 'bacino', 'collo': 'petto', 'testa': 'collo',
             'braccioS': 'petto', 'avambraccioS': 'braccioS', 'manoS': 'avambraccioS',
             'braccioD': 'petto', 'avambraccioD': 'braccioD', 'manoD': 'avambraccioD',
             'orloS': 'bacino', 'orloD': 'bacino'}
    catene = {'manicaS': {'ossa': ['manicaS0', 'manicaS1', 'manicaS2'], 'attacco': 'avambraccioS', 'peso': 0.6},
              'manicaD': {'ossa': ['manicaD0', 'manicaD1', 'manicaD2'], 'attacco': 'avambraccioD', 'peso': 0.6},
              'nappaS': {'ossa': ['nappaS0'], 'attacco': 'testa', 'peso': 0.5},
              'nappaD': {'ossa': ['nappaD0'], 'attacco': 'testa', 'peso': 0.5}}
    zone = {
        'nappaS': poli([(90, 110), (112, 110), (112, 142), (90, 142)]),
        'nappaD': poli([(190, 110), (212, 110), (212, 142), (190, 142)]),
        'testa': poli([(60, 0), (290, 0), (290, 150), (205, 150), (195, 142), (145, 142), (135, 150), (60, 150)]),
        'manicaS': poli([(92, 196), (100, 260), (100, 360), (102, 520), (104, 745), (20, 745), (22, 600), (24, 445),
                         (0, 445), (0, 380), (30, 330), (60, 240)]),
        'manicaD': poli([(248, 196), (240, 260), (240, 360), (238, 520), (236, 735), (310, 735), (310, 600), (316, 445),
                         (347, 445), (347, 380), (312, 330), (282, 240)]),
        'fiocco': poli([(92, 248), (250, 248), (250, 362), (92, 362)]),
    }

    def pesi(P):
        x, y = P[:, 0], P[:, 1]
        zn = {k: dentro(P, v) for k, v in zone.items()}
        out = []
        for k in range(len(P)):
            px, py = x[k], y[k]
            w = {}
            def a(n, v):
                if v > 1e-4:
                    w[n] = w.get(n, 0) + float(v)
            nap = 'nappaS' if zn['nappaS'][k] else 'nappaD' if zn['nappaD'][k] else None
            if nap and py > 112:
                a('testa', 1 - smooth(110, 120, py))
                a(nap + '0', smooth(110, 120, py))
            elif zn['testa'][k] or py < 138:
                s = float(smooth(145, 182, py)) if 130 < px < 210 else 0.0
                a('testa', 1 - s)
                a('collo', s)
            elif zn['manicaS'][k] or zn['manicaD'][k]:
                L = 'S' if zn['manicaS'][k] else 'D'
                ox = 170.0
                d = abs(px - ox)                                          # distanza dal centro del corpo
                braccio = py < 445 and d > 70 + (py - 200) * 0.28         # la fascia alta esterna: il braccio
                if braccio:
                    t = float(smooth(300, 335, py))
                    m = float(smooth(400, 418, py))
                    sp = float(1 - smooth(198, 250, py))
                    a('petto', sp)
                    a('braccio' + L, (1 - sp) * (1 - t))
                    a('avambraccio' + L, (1 - sp) * t * (1 - m))
                    a('mano' + L, (1 - sp) * t * m)
                else:
                    top = float(1 - smooth(380, 450, py))
                    a('avambraccio' + L, top * 0.6)
                    a('braccio' + L, top * 0.4)
                    t = (py - 400) / (736 - 400)
                    for i in range(3):
                        c = 1.0 - min(1.0, max(0.0, (abs(t - (i + 0.5) / 3) * 3 - 0.5) * 2))
                        a(f'manica{L}{i}', (1 - top) * max(c, 0))
            elif zn['fiocco'][k]:
                a('bacino', 0.7)
                a('petto', 0.3)
            elif py < 350:
                s = float(1 - smooth(165, 205, py)) if 135 < px < 205 else 0.0
                b = float(smooth(300, 350, py))
                a('collo', s)
                a('petto', (1 - s) * (1 - b * 0.5))
                a('bacino', (1 - s) * b * 0.5)
            else:                                                         # gonna: bacino in alto, orli in basso
                t = float(smooth(460, 985, py)) ** 1.2
                fr = float(smooth(120, 220, px))
                a('bacino', 1 - t)
                a('orloD', t * fr)
                a('orloS', t * (1 - fr))
            out.append(w)
        return out

    def morbido(P):
        # tra manica e corpo la rete si piega morbida (niente righe dove la manica si stacca dal busto)
        x, y = P[:, 0], P[:, 1]
        d = np.abs(x - 170)
        return (y > 215) & (y < 982) & ((y > 380) | (d > 55))

    def liberta(P):
        """Quanto ogni punto e' stoffa libera: 0 segue le ossa, 1 risponde alla fisica."""
        x, y = P[:, 0], P[:, 1]
        zn = {k: dentro(P, v) for k, v in zone.items()}
        d = np.abs(x - 170)
        L = np.zeros(len(P))
        manica = zn['manicaS'] | zn['manicaD']
        braccio = manica & (y < 445) & (d > 70 + (y - 200) * 0.28)
        tasca = manica & ~braccio
        L[tasca] = 0.92 * smooth(410, 740, y[tasca])
        gonna = ~manica & ~zn['testa'] & (y > 470)
        L[gonna] = 0.95 * smooth(500, 985, y[gonna]) ** 1.25 + 0.12 * smooth(80, 150, d[gonna]) * smooth(700, 985, y[gonna])
        fio = zn['fiocco'] & (y > 318)
        L[fio] = np.maximum(L[fio], 0.28 * smooth(318, 360, y[fio]))
        nap = zn['nappaS'] | zn['nappaD']
        L[nap] = 0.9 * smooth(110, 140, y[nap])
        kanz = ((x > 80) & (x < 134) & (y > 28) & (y < 128)) | ((x > 186) & (x < 240) & (y > 22) & (y < 118))
        L[kanz] = np.maximum(L[kanz], 0.22 * smooth(60, 128, np.maximum(np.abs(x[kanz] - 170) * 2, 0)))
        return np.clip(L, 0, 1)

    return {'img': img, 'ossa': ossa, 'padri': padri, 'catene': catene, 'pesi': pesi, 'morbido': morbido,
            'liberta': liberta, 'suolo': (170, 984)}


def ammorbidisci(V, T, pesi, dove, giri=6):
    """Sfuma i pesi tra punti vicini della rete dove serve (tra manica e gonna): dove una parte si muove e quella
    accanto no, la rete si piega in modo morbido invece di stirarsi in una riga."""
    n = len(V)
    vic = [set() for _ in range(n)]
    for a, b, c in T:
        vic[a].update((b, c)); vic[b].update((a, c)); vic[c].update((a, b))
    for _ in range(giri):
        nuovi = []
        for k in range(n):
            if not dove[k] or not vic[k]:
                nuovi.append(pesi[k]); continue
            w = {}
            for j in list(vic[k]) + [k] * len(vic[k]):
                for o, p in pesi[j].items():
                    w[o] = w.get(o, 0) + p
            s = sum(w.values())
            nuovi.append({o: p / s for o, p in w.items()})
        pesi = nuovi
    return pesi


def esporta(nome, v, uscita):
    img = v['img']
    Image.fromarray(img).save(f'{uscita}/{nome}.png')
    V, T = rete(img[..., 3])
    nomi = list(v['ossa'])
    pesi = v['pesi'](V)
    if v.get('morbido'):
        pesi = ammorbidisci(V, T, pesi, v['morbido'](V))
    Wi, Ww = [], []
    for w in pesi:
        if not w:
            w = {'bacino': 1.0}
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        s = sum(p for _, p in top)
        Wi.append([nomi.index(n) for n, _ in top] + [0] * (4 - len(top)))
        Ww.append([round(p / s, 4) for _, p in top] + [0.0] * (4 - len(top)))
    H, W = img.shape[:2]
    lib = v['liberta'](V) if v.get('liberta') else None
    d = {'immagine': f'{nome}.png', 'w': W, 'h': H, 'px_m': PX_M, 'suolo': v['suolo'],
         'liberta': np.round(lib, 3).tolist() if lib is not None else None,
         'ossa': [{'nome': n, 'da': v['ossa'][n][0], 'a': v['ossa'][n][1], 'padre': v['padri'].get(n)} for n in nomi],
         'catene': v['catene'], 'vertici': np.round(V, 1).tolist(), 'triangoli': T.tolist(), 'indici': Wi, 'pesi': Ww}
    if 'piede' in v:
        p = v['piede']
        Image.fromarray(p['img']).save(f'{uscita}/{nome}_piede.png')
        d['piede'] = {'immagine': f'{nome}_piede.png', 'origine': p['origine'], 'w': p['img'].shape[1],
                      'h': p['img'].shape[0], 'caviglia': p['caviglia'], 'punta': p['punta']}
        d['gambe'] = v['gambe']
    print(f'{nome}: {len(V)} vertici, {len(T)} triangoli, {len(nomi)} ossa')
    return d, V, Wi, Ww


def anteprima_pesi(nome, v, V, Wi, Ww):
    """Colori dei pesi sopra il disegno, per controllare le zone."""
    img = v['img']
    H, W = img.shape[:2]
    nomi = list(v['ossa'])
    rng = np.random.default_rng(3)
    pal = {n: rng.integers(40, 255, 3) for n in nomi}
    out = np.full((H, W, 3), 245, np.uint8)
    a = img[..., 3:4] / 255.0
    out = (out * (1 - a) + img[..., :3] * a * 0.35 + 0).astype(np.uint8)
    for k, (x, y) in enumerate(V):
        c = sum(pal[nomi[i]] * w for i, w in zip(Wi[k], Ww[k]))
        cv2.circle(out, (int(x), int(y)), 3, tuple(int(t) for t in c), -1)
    for n, (p0, p1) in v['ossa'].items():
        cv2.line(out, tuple(map(int, p0)), tuple(map(int, p1)), (0, 0, 0), 2)
        cv2.circle(out, tuple(map(int, p0)), 3, (255, 255, 255), -1)
    return out


if __name__ == '__main__':
    import os
    os.makedirs('pronti', exist_ok=True)
    rig = {}
    viste = (('profilo', vista_profilo()), ('tre_quarti', vista_tre_quarti()), ('fronte', vista_fronte()),
             ('dietro', vista_dietro()))
    tiles = []
    for nome, v in viste:
        d, V, Wi, Ww = esporta(nome, v, 'pronti')
        rig[nome] = d
        tiles.append(anteprima_pesi(nome, v, V, Wi, Ww))
    with open('pronti/rig.json', 'w') as fh:
        json.dump(rig, fh)
    H = max(t.shape[0] for t in tiles)
    cv2.imwrite('/tmp/pesi.png', cv2.cvtColor(np.concatenate([np.pad(t, ((0, H - t.shape[0]), (0, 6), (0, 0)),
                                                                     constant_values=255) for t in tiles], 1),
                                              cv2.COLOR_RGB2BGR))
    print('rig.json:', os.path.getsize('pronti/rig.json') // 1024, 'KB')
