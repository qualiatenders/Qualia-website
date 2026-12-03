# Robotlasinstallatie – geautomatiseerde aluminium scheepsbouw

Technische 3D-animatie (WebGL / Three.js) van een geïntegreerd stalen bouw- en
robotlasframe dat direct op een 14,00 m aluminium casco wordt gebout.

- `dist/index.html` – zelfstandige, interactieve animatie (één bestand, offline te openen)
- `robotlasinstallatie-animatie.mp4` – gerenderde video, 1920×1080, 30 fps, ca. 1:54
- Knop **Constructievoorstel** in de animatie: uitgangspunten + open vragen
- Knop **3D-model (.glb)**: exporteert casco + frame + robot voor Blender/Unreal (path-traced renders)

## Scènes
1. Overzicht – casco wordt op het bouwbed geplaatst
2. Bouwframe – frame wordt erop gezet, close-up van de boutverbinding (M16, isolatieplaat, tijdelijke lip)
3. Robotinstallatie – rails, tandheugel, laag portaal, dwarsslede, telescopische Z-as
4. Lasproces – robot positioneert tussen de spanten en last spant ↔ bodemplaat
5. Volledig productieproces – spant voor spant van achter naar voren (versneld)
6. Eindbeeld – bouwmal + robotdrager als één systeem

## Bouwen
```bash
npm install
npm run check    # controle bereik/gewrichtssnelheden/botsing arm–portaal
npm run build    # -> dist/index.html
npm run render   # -> robotlasinstallatie-animatie.mp4 (headless Chromium + ffmpeg)
```

## Code
- `src/hullform.js` – rompvorm (lijnen, spanten, schotten)
- `src/hull.js` – casco-geometrie, lasnaden, bevestigingslippen, bouwbed
- `src/rig.js` – stalen frame, consoles + bouten, rails, portaal, robot, inverse kinematica
- `src/timeline.js` – scènes, lasnaden en lasprogramma
- `src/motion.js` – vooraf berekend, continu gewrichtsverloop
- `src/main.js` – belichting, camera-regie, lasboog, labels, UI
