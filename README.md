# Animation Regia

Programma di montaggio del **Motore anime 2D**: si mettono in scena personaggi disegnati su sfondi dipinti e si gira una sequenza con la linea del tempo.

## Come si apre

Aprire `index.html` da un server web (per esempio GitHub Pages, oppure `python3 -m http.server` nella cartella). Non serve installare niente.

## Le aree di lavoro

- **Sequenza** – l'anteprima al centro, le proprietà di fianco, la linea del tempo in basso con tre piste:
  - *Camera*: inquadrature che seguono il personaggio (figura intera, mezzo busto, primo piano) o restano fisse su un punto, con stacco o movimento di camera;
  - *Personaggio*: cammina fino a un punto, si volta, aspetta;
  - *Battute*: i sottotitoli.
- **Scene** – lo sfondo (un'immagine), il pavimento (orizzonte, punto di fuga, altezza della camera, prospettiva, zona calpestabile, sole), luce e atmosfera.
- **Personaggi** – le viste della tavola, il disegno piatto «a cel», la camminata e la fisica della stoffa.
- **Laboratorio** – il percorso per fare un personaggio proprio, a passi:
  1. *I disegni*: si carica una tavola con più viste (di fronte, tre quarti, profilo, di spalle) e il programma separa le figure; ogni figura si appoggia sulla sua vista del manichino 3D e si allinea, anche da sola;
  2. *Il manichino*: si mette in posa come nei disegni e si gonfia fino al loro bordo;
  3. *La fusione*: «Il disegno intero segue lo scheletro» – il disegno resta com'è e diventa una rete di punti; il manichino gli sta dietro e decide quali ossa muovono ogni pezzo. In alternativa «Pelle unica sul manichino 3D», con i disegni cuciti sulla superficie;
  4. *Il movimento*: lo scheletro fa camminare il personaggio; capelli e coda seguono la testa, la spada i fianchi, la gamba e il braccio coperti nel disegno prendono una copia del gemello;
  5. *Nelle scene*: il personaggio diventa un attore e si sceglie nelle sequenze; cammina sul pavimento della scena, prende la sua luce e fa ombra.

  Il Laboratorio tiene un personaggio alla volta.

## Come è fatto

| File | Che cosa fa |
| --- | --- |
| `index.html` | Il programma: la schermata e il suo aspetto |
| `js/studio.js` | I comandi: aree di lavoro, linea del tempo, proprietà, elenchi |
| `js/studio-modello.js` | Il progetto e i calcoli della linea del tempo (dove sta il personaggio e che cosa inquadra la camera in ogni istante) |
| `js/studio-palco.js` | Il disegno della scena: pavimento, luce presa dal dipinto, ombre, camera 2D; mette in scena anche il personaggio del Laboratorio |
| `js/tavola.js` | Il personaggio da tavola: viste, scheletro, stoffa, ombre a terra |
| `js/studio-lab.js` | Il Laboratorio: manichino 3D, lettura delle tavole, allineamento, aderenza, accoppiamento tra disegno e scheletro, camminata, ritratto per le scene |
| `js/engine.js`, `js/fisica.js` | Il motore grafico (WebGL) e la fisica |
| `js/progetto.js` | Il salvataggio |
| `tavola/` | La ragazza in kimono (viste, versioni piatte, scheletro in `rig.json`) e la strada dei ciliegi |
| `manichino/` | Il manichino 3D (corpo, scheletro e pesi, dal modello base di MakeHuman, licenza CC0) e le due tavole del samurai usate come esempio |
| `tavola/strumenti/` | Gli script Python con cui sono stati preparati lo scheletro (`rig.py`) e i disegni piatti (`cel.py`) |
| `classico.html`, `officina-tavole.html` | La versione precedente del motore, con le sue pagine |

Il progetto si salva da solo. Fuori da Claude resta nel browser del dispositivo.
