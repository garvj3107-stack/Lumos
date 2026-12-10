# Design: a photographer's light table
The photos are the colour. The interface stays quiet around them.

## Tokens
--bg #121A2B (darkroom blue), --surface #1B2539, --text #F3F6FA, --muted #9AA8C0,
--glow #F2B441 (SmartPick and primary action only), --keep #55B88C, --review #E87D62.
Include a light theme with the same roles. Check contrast (WCAG AA).

## Type
Fraunces for screen titles; Figtree for everything else. Install via @fontsource so it works offline.
Sentence case. Tabular figures for scores and sizes.

## Layout
Left rail navigation; wide content; photos in a dense grid with 8 px gaps and 6 px corners.
Detail opens in a right drawer. Compare view fills the window.

## Signature moment
The picked photo in a group gets a soft amber light around it, as if lit from behind.
Use this nowhere else. Motion only responds to user actions, 150-250 ms.

## Behaviour
Keyboard review: arrows move, Enter accepts, K keeps all, Z zooms (synced across compared photos).
Status never relies on colour alone. Show why for every recommendation.
Button names match their results ("Move 42 files" then "42 files moved. Undo").
