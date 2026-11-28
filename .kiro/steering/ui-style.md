# Ghost Tasks - UI & Style Steering

## Mood
Cute, round, glowing Halloween night. Not horror.

## Layout
Mobile first. Design for 360px width first, then widen.
Top to bottom:
- Graveyard scene with floating ghosts
- Status row: Soul Energy bar and streak badge
- Task list as rounded cards
- Round "+" button centred at bottom

## Colours
### Backgrounds
- Night sky dark: #171230
- Night sky medium: #241C4A
- Night sky light: #3A2E73
- Card background: #2B2257
- Divider: #43377F

### Text
- Body text: #EDE7FF
- Secondary text: #A99FCB

### Accents
- Cream (moon, highlights): #FFF6E6
- Mint (accent, energy bar start): #9FF0D0
- Lavender (energy bar end, outlines): #C9B6FF
- Plum: #7C5CD6
- Blush (overdue text colour): #FF9EB5

### Buttons
- Background: pumpkin orange #FF8A2B
- Text: dark brown #3A2028
- Shape: pill
- Never white text on orange

#### Primary and secondary (added 2026-11-28, developer)
- Primary buttons use the pumpkin pill above: Add_Button, Task_Form Save, Delete_Dialog Delete
- Secondary buttons use an outline pill: Task_Card Edit and Delete, Task_Form Cancel, Delete_Dialog Cancel
- Outline pill: transparent background, 2 px lavender #C9B6FF border, body text #EDE7FF
- Same shape, padding, font, 44 px minimum height and focus ring as the pumpkin pill
- Hovered or pressed: background #43377F; pressing shrinks it to 0.95 like the pumpkin pill, not with reduced motion
- Card Delete stays secondary, never blush: blush means overdue
- Complete ring on the task card: mint #9FF0D0, because completing a task gives Soul Energy

## Fonts
- Fredoka (500, 600, 700) for headings
- Nunito (400, 600, 700) for body
- Both from Google Fonts under OFL licence
- Record source in README

## Ghost character ("flame spirit")
### Base shape
- Round face narrows into small pointed tail
- Tail curves to lower left
- Smooth curves everywhere
- Head and flame read as one shape: no visible edge where the head meets the flame
- Only tail tip sharp
- Drawn as SVG and CSS
- No bitmap images

### Three translucent layers
- Outer: tier's main gradient
- Middle: lighter gradient
- Inner: white
- Layers smaller (100%, 80%, 58%)
- Result: translucent, lit from inside
- Soft blurred glow around

### Details
- Two small oval hands at sides
- Eyes: tall ovals with dark-blue to light-blue vertical gradient
- Eye highlights: one large top-left, one small bottom-right
- Blinks every few seconds
- Pink blush under eyes
- Around it: few twinkling four-point stars
- Few sparks drifting upward
- One white arc of light orbiting lower body

### Flame on head
Must look like real fire, not wobbling shape.

#### Animation
- Small tongues of flame keep rising from head top
- Each rises, pushed right by wind, gets thinner, goes out
- New one appears at head with random position and height
- Neighbouring tongues merge into one
- Tongues rising far break off into small flames before vanishing
- Outline different every moment, has gaps
- Middle tongues tall, side ones short
- Tongues elongated, lean along direction of travel
- Not round bubbles

#### Choice
- Many small ellipses through blur-and-threshold "gooey" SVG filter
- Or canvas particles
- Your choice

#### Ghost motion
- Whole ghost slowly pulses larger and smaller (7 to 10 percent)
- Flame surges higher at pulse peak
- Tail tip sways

## Three ghost tiers
### Wisp (under 24h)
- Small (about 0.6)
- Main gradient: #B6FFD0 → #6FE8E0 → #3C9CF2
- Inner gradient: #E2FFE9 → #8FDCFF
- Gradients run diagonally across the body: mint at lower left, blue only as a small accent at upper right
- Body, flame and glow read mint or teal
- Fewest, shortest, slowest flames
- Happy face with open smile

### Phantom (24 to 72h)
- Medium (about 0.8)
- Main gradient: #B9E4FF → #9FA6FF → #6A55E6
- Inner gradient: #E6F2FF → #B7B0FF
- Frowning, mouth turned down

### Wraith (72h or more)
- Large (1.0)
- Main gradient: #FFB4E4 → #C084FF → #5B33C8
- Inner gradient: #FFE0F4 → #C9A2FF
- Most flames, tallest (1.7 times wisp), fastest
- Thick angry eyebrows, wavy mouth
- Small red "anger" mark beside head

## Tap easter egg
Never changes any data.

### Sequence
- Tap 1: surprised face, squashes like jelly and springs back
- Tap 2: puffed cheeks, wobbles left and right
- Tap 3: bursts into ring of small blobs, they fly back together
- After tap 3: ghost one size bigger and angry for 2 seconds, then normal

### Rules
- Counter resets after 3 seconds without tap
- Taps ignored during burst
- Tap also briefly highlights its task card in list
- Opening task from card, not from ghost

## Dissolve animations
### Wisp
- Laughs, hops once
- Flies upward and fades out
- Few stars

### Phantom
- Cream-to-gold beam shines down from above
- Frown turns into calm closed-eye smile
- Small halo appears
- Body brightens
- Rises along beam and turns into drifting sparkles
- Beam closes

### Wraith
- Crack with warm orange glow opens in ground beneath
- Four chains shoot out one link after another
- Each chain along diagonal straight line toward opposite side
- Chains cross each other below body
- Then wrap diagonally around round body
- Stay inside outline, follow its curve
- Cross once under chin and once above eyes (face stays visible)
- Ghost squeezed, turns from angry to panicked and sweating
- Struggles once
- Pulled down into crack with chains
- Crack closes with few puffs of smoke

### Wraith note
Must be comical, not frightening:
- Round chain links, no spikes
- Only warm light in crack
- Panicked face, not face in pain

## Accessibility & performance
### Reduced motion
Respect prefers-reduced-motion:
- No flame animation
- No floating, twinkling or blinking
- Show one still frame
- Tap reactions only change face
- Dissolves become simple fade

### Performance
- Over 12 ghosts on screen: keep up-and-down float only
- Show still flames

### Accessibility
- Overdue info also written as text on task card
  - Example: "4 days overdue"
  - Never rely on colour or size alone
- Every ghost has accessible name
  - Made of task title and how long overdue
- Every action done with keyboard
- Focus always visible
- Text contrast meets WCAG AA on dark background