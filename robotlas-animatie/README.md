# Robotlasinstallatie – geautomatiseerde aluminium scheepsbouw

Technische 3D-animatie (WebGL / Three.js) van een geïntegreerd stalen bouw- en
robotlasframe dat direct op een 14,00 m aluminium casco wordt gebout.

- `dist/index.html` – zelfstandige, interactieve weergave (één bestand, offline te openen)
- Alleen het lasproces, schoon beeld zonder tekst of knoppen; speelt doorlopend af op 3×
- Vrije camera: slepen = draaien, scrollen/knijpen = zoomen, rechts slepen = verschuiven
  (korte instructie onderin, verdwijnt na 12 s of bij de eerste camerabeweging)
- Het casco heeft een dek met ruimopening; het stalen frame staat **in de boot op het dek**:
  malring volgens de omtrek van de opening + twee rechte railliggers, op het dek gebout
- Dekspanten staan langs beide boorden op het dek; de opbouw volgt pas na het lassen

## Bouwen
```bash
npm install
npm run check    # controle bereik/gewrichtssnelheden/botsing arm–dek/portaal
npm run build    # -> dist/index.html
```

## Code
- `src/hullform.js` – rompvorm (lijnen, spanten, schotten)
- `src/hull.js` – casco-geometrie, lasnaden, bevestigingslippen, bouwbed
- `src/rig.js` – stalen frame, consoles + bouten, rails, portaal, robot, inverse kinematica
- `src/timeline.js` – lasnaden (per vak beide spantzijden, SB/BB) en lasprogramma (herhaalt)
- `src/motion.js` – vooraf berekend, continu gewrichtsverloop
- `src/main.js` – belichting, vrije camera, lasboog
