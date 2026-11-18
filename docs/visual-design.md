# Ghost Tasks - Visual Design

Status: final. The developer confirmed the ghost look on 2026-11-11 and the
technique (SVG + CSS with a blur-and-threshold "gooey" filter) on 2026-11-17.
This document restates the developer's visual direction in Kiro's own words so
that no reference draft is needed in the repository. All code in this
repository is written by Kiro; no reference code is used.

`.kiro/steering/ui-style.md` holds the short rules. This file holds the full
picture. When the two differ, ask the developer.

## 1. Mood
- Cute, round, glowing Halloween night. Never scary, no gore, no skulls.
- Every spooky element carries information (product.md).

## 2. Colour tokens
Page and UI colours are listed in ui-style.md. Extra tokens for the ghosts:

| Use | Value |
|---|---|
| Face lines (eyes outline, brows, closed eyes, mouths) | `#16205C` |
| Eye fill, top to bottom | `#141B55` -> `#2B5FC7` -> `#7FD0FF` |
| Eye highlights | white; one large upper left, one small lower right (85%) |
| Blush | `#FF8FA8` at about 60% opacity |
| Open mouth / tongue | `#C93C63` / `#FF9DB5` |
| Anger mark | `#FF5C8A` |
| Sweat drops | `#9FE3FF` |
| Halo | `#FFE38A`, with a soft wider `#FFF3B8` ring behind |
| Twinkle stars | `#FFF6C8` |
| Glow behind the ghost | Wisp `#7FF0E0`, Phantom `#C9B6FF`, Wraith `#7C5CD6`; radial, centre about 50% opacity, fading to 0 |
| Sparks | Wisp `#A8F5E0`, Phantom `#C2C0FF`, Wraith `#D79BFF` |

## 3. The ghost ("flame spirit")
- Body: a round face that narrows into a small tail curving to the lower left.
  The head and the flame read as one shape, with no visible edge where they meet.
  All curves are smooth; only the tail tip is sharp. The tail tip sways.
- Three translucent layers of the same shape, scaled about the lower body:
  outer 100% (tier main gradient, about 93% opacity), middle 80% (lighter
  gradient, about 80%), inner 58% (white, about 60%). The ghost looks lit from
  inside.
- Soft light: the outer layer has a blurred halo, and a radial glow in the tier
  glow colour sits behind the ghost.
- Hands: one small oval on each side, tilted outwards, filled with the lighter
  gradient.
- Face: centred slightly below the middle of the round head.
- Around it: four four-point stars that twinkle (scale and fade, staggered),
  two sparks that drift up and fade (three for Wraith), and a thin white arc
  (about 60% opacity, a short dash) that orbits the lower body on an ellipse
  tilted about 10 degrees.
- Whole-body pulse: the ghost slowly grows and shrinks by about 7-10% around
  the lower body; the flame rises higher at the peak of each pulse.

## 4. The head flame (it must look like real fire)
- Many small flame tongues are born at the top of the head, rise, are pushed
  right by a wind, grow thinner and go out. Each new tongue starts at a new
  position and height.
- Neighbouring tongues merge into one; tongues that rise far break off into
  small flames before they vanish. The outline is different every moment and
  has gaps.
- Middle tongues are tall, side tongues short; the whole flame leans to the
  upper right.
- Tongues are elongated and lean along their direction of travel. They are not
  round bubbles.
- Each body layer has its own flame: the outer flame is the biggest, the
  middle one smaller, the white inner layer has a small core flame.
- Technique (approved): small ellipses inside an SVG filter that blurs and
  then cuts the alpha with a steep threshold, so close tongues merge and far
  ones separate. Randomness is seeded per ghost (stable in tests and
  screenshots).

## 5. Tiers
Longer overdue means bigger, more purple, stronger flame, angrier face.

| Tier | Overdue | Size | Main gradient (bottom -> top) | Middle gradient | Flame | Default face |
|---|---|---|---|---|---|---|
| Wisp | under 24 h | about 0.6 | `#B6FFD0` -> `#6FE8E0` -> `#3C9CF2` | `#E2FFE9` -> `#8FDCFF` (Wisp gradients run diagonally: mint at the lower left, blue only as a small accent at the upper right) | fewest, shortest, slowest (about 12 tongues) | shy: open eyes, small open smile with tongue |
| Phantom | 24-72 h | about 0.8 | `#B9E4FF` -> `#9FA6FF` -> `#6A55E6` | `#E6F2FF` -> `#B7B0FF` | medium (about 15 tongues) | pout: eyes, slanted brows, mouth turned down |
| Wraith | 72 h or more | 1.0 | `#FFB4E4` -> `#C084FF` -> `#5B33C8` | `#FFE0F4` -> `#C9A2FF` | most, tallest (about 1.7x Wisp), fastest (about 18 tongues) | angry: thick slanted brows, wavy mouth, bigger blush, red anger mark beside the head |

Suggested relative flame factors (Wisp / Phantom / Wraith): height
0.72 / 1 / 1.25, speed 0.85 / 1 / 1.4, pulse strength 0.75 / 1 / 1.4.

## 6. Expressions
- shy (Wisp default): open eyes, small open smile with a pink tongue.
- pout (Phantom default): open eyes, brows slanting down to the middle, small
  downturned mouth.
- angry (Wraith default): thick brows slanting down to the middle, wavy mouth,
  larger blush, anger mark.
- happy: eyes closed as upward arcs (laughing), wide open smile.
- calm: eyes closed as gentle downward arcs, small smile, a halo above the head.
- panic: bigger eyes, raised worried brows, wavy open mouth, two sweat drops.
- oh (surprised): bigger eyes, small round open mouth.
- huff (puffed cheeks): eyes, larger blush, wavy mouth, little puffs of steam.
- wink and sleep exist in the direction drafts but are not needed now.
- Open eyes blink every few seconds (a quick vertical squash).

## 7. Tap easter egg (never changes any data)
| Tap | Face | Motion |
|---|---|---|
| 1 | oh | squashes like jelly and springs back |
| 2 | huff | wobbles left and right |
| 3 | - | bursts into a ring of about 14 small blobs in the tier colour, they fly back together; the ghost returns one size bigger and angry for about 2 s, then normal |
- Each of the first two reactions returns to the default face after about 0.85 s.
- The faces and motions for taps 1 and 2 are a default choice; the developer may
  swap them for wink plus a hop in place.
- The tap counter resets after 3 s without a tap. Taps are ignored during the
  burst and the angry period.
- A tap also briefly highlights the ghost's task card. Tasks are opened from
  the card, not from the ghost. No tap progress dots are shown.

## 8. Dissolves when a task is completed
Comical and cartoon-like, never frightening.

Wisp, "happy fly away" (about 1.5 s): switches to the happy face and hops once
(about 0.6 s), then flies upward while fading out, scattering about seven
small stars.

Phantom, "rise in the light" (about 2.2 s; used by default, the developer saw
the demo and asked for no change): a cream-to-pale-gold light beam,
narrow at the top and wide at the bottom, opens over the ghost. The ghost
pauses, the frown turns into the calm face, a small halo appears and the body
turns lighter and brighter. It rises along the beam and turns into drifting
golden sparkles. The beam narrows and closes.

Wraith, "dragged away by chains" (about 4.5 s; confirmed in detail by the
developer):
1. A crack with a warm orange-gold glow and a dark centre opens in the ground
   under the ghost (about 0.5 s).
2. Four chains shoot out of the crack one link after another, staggered by
   about 0.1 s. Each runs in a straight diagonal line: chains from the left
   half go to the right side of the body and the other way round, so they
   cross each other below the body.
3. At the body each chain wraps diagonally around it: from the left going up
   to the right, from the right going up to the left. They form one X under
   the chin and one X above the eyes, so the face stays visible between them.
   The wrapped part stays inside the round body outline, follows its curve and
   ends at the body edge; it never reaches outside the body or into the flame.
4. When the chains tighten, the ghost is squeezed flat for a moment and the
   face turns from angry to panic with sweat drops (about 1.1 s).
5. It struggles once with a wobble (about 1.8 s).
6. It is pulled down into the crack together with the chains (about 2.5 s).
7. The crack closes and a few soft smoke puffs rise (about 3.4 s); done at
   about 4.5 s.
- Chain links are round, alternating a face-on oval and an edge-on bar, light
  lavender grey. No spikes. Only warm light in the crack: no blood, no fire
  torture, no skulls, no pain. The face shows panic, not pain.

## 9. Reduced motion and performance
- prefers-reduced-motion: no flame animation, no floating, twinkling or
  blinking; one still frame. Tap reactions only change the face. Dissolves
  become a simple fade.
- More than 12 ghosts on screen: keep only the up-and-down float; flames are
  still.

## 10. Main screen (mobile first, 360 px)
1. Graveyard scene: night sky gradient from `#171230` at the top to `#3A2E73`,
   a few small white stars at about 70% opacity, a cream moon (`#FFF6E6`) at
   the upper right with a soft glow and two faint lavender craters, two layers
   of rolling hills (`#241C4A`, and `#171230` at about 70% in front), three
   rounded tombstones (`#3A2E73`). Ghosts float in the scene with staggered
   rhythms; bigger tiers sit higher.
2. Status row (GT-08): Soul Energy bar (mint to lavender) and a pumpkin pill
   with the streak, e.g. "3-day streak".
3. Task list: rounded cards with a round check circle on the left (to complete),
   the title and the due time in the middle. Overdue cards show the overdue text in blush and
   a small still ghost of their tier on the right.
4. A round pumpkin "+" button centred at the bottom.

## 11. Accessibility
- Ghosts are decoration for sighted users: overdue information is always also
  written as text on the task card.
- Every ghost has an accessible name made of the task title and how long it
  is overdue, e.g. "Essay draft, 4 days overdue".

## 12. Credits (for the README in GT-12)
- The visual direction was designed by the developer with Claude's help.
- All code in the repository is implemented with Kiro.
- Fonts Fredoka and Nunito come from Google Fonts under the SIL Open Font
  License.