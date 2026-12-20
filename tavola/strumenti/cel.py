#!/usr/bin/env python3
"""
Rende piatto un disegno, come un cel d'animazione: le sfumature morbide (quelle che fanno sembrare la figura un oggetto 3D
illuminato) diventano campiture di colore pieno con bordi netti; attorno alla figura un contorno scuro.
Il metodo e' la levigatura L0 (Xu et al. 2011): l'immagine viene semplificata tenendo il minor numero possibile di salti
di colore, per cui le sfumature spariscono e restano le forme (fiori, fiocco, pieghe) come zone piatte.
Uso: python3 cel.py entrata.png uscita.png [lambda] [larghezza_finale altezza_finale]
"""
import sys

import cv2
import numpy as np
from scipy import ndimage as ndi


def estendi(rgb, dentro):
    """Fuori dalla figura copio il colore del bordo piu' vicino (cosi' il contorno non si mescola col fondo)."""
    _, (iy, ix) = ndi.distance_transform_edt(~dentro, return_indices=True)
    return rgb[iy, ix]


def l0(img, lam=0.02, kappa=2.0, beta_max=1e5):
    S = img.astype(np.float32) / 255.0
    H, W, C = S.shape
    wx = 2 * np.pi * np.fft.fftfreq(W)[None, :]
    wy = 2 * np.pi * np.fft.fftfreq(H)[:, None]
    den2 = ((2 - 2 * np.cos(wx)) + (2 - 2 * np.cos(wy))).astype(np.float32)
    F_I = np.fft.fft2(S, axes=(0, 1))
    beta = 2 * lam
    while beta < beta_max:
        h = np.roll(S, -1, axis=1) - S
        v = np.roll(S, -1, axis=0) - S
        piatto = (h * h + v * v).sum(2) < lam / beta
        h[piatto] = 0
        v[piatto] = 0
        n2 = (np.roll(h, 1, axis=1) - h) + (np.roll(v, 1, axis=0) - v)
        S = np.real(np.fft.ifft2((F_I + beta * np.fft.fft2(n2, axes=(0, 1))) / (1 + beta * den2)[..., None], axes=(0, 1)))
        beta *= kappa
    return np.clip(S * 255 + 0.5, 0, 255).astype(np.uint8)


def pulisci_bianchi(rgba, y_max):
    """Il ritaglio dal fondo bianco lascia, tra i capelli e attorno allo chignon, filini e buchetti bianchi.
    Quelli attaccati al fondo diventano fondo; quelli chiusi tra ciocche scure prendono il colore dei capelli;
    i bianchi in mezzo a colori chiari (petali, colletto) restano."""
    a = rgba.copy()
    lab = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2LAB).astype(np.float32)
    L = lab[..., 0] * 100 / 255
    C = np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)
    dentro = a[..., 3] > 127
    bianco = (L > 86) & (C < 7) & dentro
    bianco[y_max:] = False
    lab_c, n = ndi.label(bianco, structure=np.ones((3, 3)))
    fondo = ~dentro
    togli = np.zeros_like(bianco)
    ritocca = np.zeros_like(bianco)
    for i, sl in enumerate(ndi.find_objects(lab_c), 1):
        y0, y1 = max(sl[0].start - 3, 0), sl[0].stop + 3
        x0, x1 = max(sl[1].start - 3, 0), sl[1].stop + 3
        comp = lab_c[y0:y1, x0:x1] == i
        anello = ndi.binary_dilation(comp, iterations=2) & ~comp & dentro[y0:y1, x0:x1] & ~bianco[y0:y1, x0:x1]
        if (ndi.binary_dilation(comp) & fondo[y0:y1, x0:x1]).any():
            togli[y0:y1, x0:x1] |= comp
        elif anello.any() and L[y0:y1, x0:x1][anello].mean() < 45:
            ritocca[y0:y1, x0:x1] |= comp
    a[..., 3][togli] = 0
    if ritocca.any():
        a[..., :3] = cv2.inpaint(np.ascontiguousarray(a[..., :3]), (ritocca * 255).astype(np.uint8), 3, cv2.INPAINT_TELEA)
    return a, int(togli.sum()), int(ritocca.sum())


def cel(rgba, lam=0.02, scala=2, contorno=(30, 16, 24), finale=None, testa=None):
    """testa = (lambda, y_taglio, banda) in pixel del disegno: sopra il taglio una levigatura piu' leggera
    (i capelli tengono la forma dello chignon), sotto quella piena; in mezzo si sfumano."""
    H, W = rgba.shape[:2]
    big = cv2.resize(rgba, (W * scala, H * scala), interpolation=cv2.INTER_CUBIC)
    # il ritaglio dal fondo ha i bordi a scalini: li arrotondo prima di tracciarci sopra il contorno
    a_or = big[..., 3].astype(np.float32)
    # (unione con il ritaglio originale: i cordini sottili delle nappe e le ciocche non spariscono)
    dentro = (cv2.GaussianBlur(a_or, (0, 0), 0.8 * scala) > 127) | (a_or > 127)
    # il bordo ritagliato porta ancora un filo del fondo bianco: i colori li prendo un poco piu' dentro
    nucleo = cv2.erode(dentro.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * scala + 1,) * 2)) > 0
    rgb = estendi(big[..., :3].copy(), nucleo)
    piatto = l0(rgb, lam)
    if testa:
        lt, yt, bt = testa
        alto = l0(rgb, lt)
        y = np.arange(H * scala, dtype=np.float32)[:, None, None] / scala
        k = np.clip((y - (yt - bt / 2)) / bt, 0, 1)
        piatto = (alto * (1 - k) + piatto * k + 0.5).astype(np.uint8)
    # contorno attorno alla figura (circa 1 pixel del disegno originale)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * scala + 1, 2 * scala + 1))
    fuori = cv2.dilate(dentro.astype(np.uint8), k) > 0
    bordo = fuori & ~dentro
    out = np.where(bordo[..., None], np.array(contorno, np.uint8), piatto)
    alfa = fuori.astype(np.float32)
    out = np.dstack([out, (alfa * 255).astype(np.uint8)])
    if finale:
        # lati in potenze di due: il motore puo' preparare le copie rimpicciolite (niente sfarfallio quando e' lontana)
        out = premolt_resize(out, finale)
    return out


def premolt_resize(rgba, size):
    a = rgba[..., 3:4].astype(np.float32) / 255
    pm = np.dstack([rgba[..., :3].astype(np.float32) * a, a[..., 0] * 255])
    r = cv2.resize(pm, size, interpolation=cv2.INTER_LANCZOS4 if size[0] > rgba.shape[1] else cv2.INTER_AREA)
    r = np.clip(r, 0, 255)
    al = r[..., 3:4] / 255
    rgb = np.where(al > 1e-3, r[..., :3] / np.maximum(al, 1e-3), 0)
    return np.dstack([np.clip(rgb, 0, 255), r[..., 3:4]]).astype(np.uint8)


if __name__ == '__main__':
    from PIL import Image
    a = np.array(Image.open(sys.argv[1]).convert('RGBA'))
    lam = float(sys.argv[3]) if len(sys.argv) > 3 else 0.02
    fin = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else None
    Image.fromarray(cel(a, lam, finale=fin)).save(sys.argv[2])
