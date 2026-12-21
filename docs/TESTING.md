# Testing checklist

**How** says what the result rests on. *Unit* = `npm test`. *Emulated* = the real game in a browser with Meta's `iwer` headset emulator, driven by `tools/xrcheck.js`: real controller poses, no real headset. *Headset* boxes are empty until someone tries them on a Quest.

## Weapons

| Check | How | Result | Headset |
| --- | --- | --- | --- |
| Draw from hip and back | Emulated | Pass | ☐ |
| Barrel points where the controller points | Emulated | 0.00° difference, pistol and rifle | ☐ |
| Shot leaves the drawn muzzle, along the barrel | Emulated | Pass | ☐ |
| One shot uses one round; empty gun does not fire | Unit, emulated | Pass | ☐ |
| Cannot shoot by poking the barrel through a wall | Unit | Pass | ☐ |
| Let go: gun falls, keeps its rounds, can be picked up | Unit, emulated | Pass | ☐ |
| Let go at the holster: gun is put away | Emulated | Pass | ☐ |
| Two-handed rifle aim | Not run | – | ☐ |

## Doors

| Check | How | Result | Headset |
| --- | --- | --- | --- |
| Take the handle and pull | Emulated | Pass | ☐ |
| Swings under the hand, stays where it is left | Unit | Pass | ☐ |
| Button press opens and closes fully | Unit | Pass | ☐ |
| Locked door refuses, the key opens it and is used up | Unit, emulated | Pass | ☐ |
| Cannot be moved from far away | Unit | Pass | ☐ |

## Looting

| Check | How | Result | Headset |
| --- | --- | --- | --- |
| Dresser, cabinet, medicine cabinet, locker, toolbox, crate and fridge open by hand | Emulated | Pass | ☐ |
| Items sit inside, go into the inventory once | Unit | Pass | ☐ |

## Combat

| Check | How | Result | Headset |
| --- | --- | --- | --- |
| Swinging a prybar hits what it passes through, and misses what it doesn't | Unit, emulated | Pass | ☐ |
| Raised weapon blunts a frontal hit | Unit | Pass | ☐ |
| Enemies wind up, strike, step back | Emulated | Pass | ☐ |
| Enemies never stand inside the player | Unit, emulated | Closest 0.87 m | ☐ |
| Blind infected ignore a silent player and go to a noise | Unit, emulated | Pass | ☐ |

## The Errand (opening mission)

| Check | How | Result | Headset |
| --- | --- | --- | --- |
| Note → key → store room → medicine → extraction | Unit, five seeds, moved by script | Pass | ☐ |
| The alley outside the store window can be reached | Unit | Pass | ☐ |
| Difficulty and pacing for a real player | Not run | – | ☐ |

## Performance

Measured per eye in a desktop browser, 40 random views per map. **Frame rate on a Quest has not been measured.**

| Setting, map | Draw calls (average) | Triangles (median / highest) |
| --- | --- | --- |
| Quest 2, street | 40 | 153k / 211k |
| Quest 2, school | 43 | 126k / 275k |
| Quest 2, infested | 42 | 193k / 373k |
| Quest 3, street | 43 | 173k / 302k |

## Only a headset can answer

☐ Frame rate holds ☐ Comfort when moving and turning ☐ Holsters are where your hands expect ☐ Text is readable ☐ Haptics feel right ☐ Dark rooms are dark but playable with the torch

## Run it again

`npm test`, or start the server, open the page and in the console: `const T = await import('./tools/xrcheck.js'); await T.weapons(); await T.handling(); await T.doors(); await T.drawers(); await T.fight()`
