# VERDIGRIS

An original post-collapse survival roguelike for VR (WebXR, aimed at Meta Quest 2 and 3), also playable with mouse and keyboard. It is inspired by the "No Return" style of play, and every character, place, name and asset in it is original or CC0.

## Play it

**Play in your browser or on a Quest:** https://jd8-maker.github.io/verdigris/ — single-player and solo practice run straight from this page. It is real HTTPS, so on a Quest you just press **Enter VR**, with no certificate step.

Online co-op, PvP and battle royale need the Node server below, running on a PC.

## Run it locally (needed for multiplayer)

```
npm install
npm start
```

- **On this PC:** open http://localhost:8080 and press **Play on this screen**.
- **On a Quest (same Wi-Fi):** open Quest Browser and go to `https://<this PC's LAN IP>:8443`. The server prints the address when it starts. The certificate is self-signed, so choose **Advanced → Proceed** once. Then press **Enter VR**. WebXR needs HTTPS, which is why the Quest uses port 8443.
  - If the page won't load, allow Node through Windows Firewall on private networks.

## Your first run

A new run opens with **The Errand**: one hand-made street, few enemies, little ammunition. Read the note on the road, find the key in the blue house, open the pharmacy store room (or get in through the alley window) and bring the medicine to the way out.

You start with a worn pistol with five rounds, a prybar and one bandage. Everything else has to be found.

## Modes

- **Roguelike** (the board in the Lantern hideout): pick a survivor on the couch, choose encounters on a branching board, optionally take gambits for extra parts, and fight through to a boss. If you die, you lose the run but keep your permanent unlocks.
  - Daily runs and custom runs are on the board too.
- **Co-op (1–4), PvP (2–8) and Battle royale (up to 12):** use the radio crate in the hideout. These need the Node server, which runs an authoritative simulation; bots fill empty slots in PvP and battle royale.
  - With no server you can still play solo practice. Nothing fakes online play.

## Controls

**VR**

- Left stick: move. Right stick: turn (snap or smooth, set at the bench).
- Grip: hold things. Draw the pistol from your hip, the long gun from over your shoulder, the melee weapon from your other hip.
- Let go at the holster to put a weapon away. Let go anywhere else and it drops. (**Let go of a weapon** in the settings changes this.)
- Doors: take the handle and push or pull, shove the door with your palm, or point at it and press the trigger.
- Drawers, cabinets and lids: take the handle and pull, then pick up what is inside.
- Melee: swing for real; hold the weapon up across you to block.
- Trigger: fire. A/X: reload. B/Y: torch (right hand), ability (left hand).
- Heal by holding a bandage to your forearm or a tonic to your mouth.
- Throw by releasing mid-swing.
- Climb ladders hand over hand.

**Desktop**

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look |
| E | Use |
| 1–4 | Weapons and pouch |
| Q | Cycle items |
| LMB | Fire, swing or throw |
| R | Reload |
| F | Torch |
| C | Crouch |
| Space | Vault |
| Shift | Sprint |
| G | Ability |
| Tab | Craft |
| Esc | Pause |

## Tests

```
npm test
```

- Covers doors, drawers, weapons, melee, blocking, enemy senses and a full play-through of The Errand.
- Covers the RNG, saves (including recovery from a corrupt save), profile repair and run boards.
- Loads every map and simulates each encounter type.
- Starts a real server and plays a two-client match over WebSocket.

`node tools/smoke.mjs` and `node tools/mapcheck.mjs` are longer simulation and map-reachability checks.

## Status: what has and hasn't been verified

- **Verified in a desktop browser:**
  - Hideout menus with real mouse clicks.
  - Starting a run and choosing an encounter and a gambit.
  - Combat, kills and the HUD.
  - Run-over flow.
  - Joining server PvP and battle royale matches.
- **Verified with an emulated headset:** drawing, aiming, dropping and stowing weapons, doors, drawers and melee. Details are in [docs/TESTING.md](docs/TESTING.md).
- **Not yet verified on a real headset since the overhaul.** Comfort, hand feel and frame rate on Quest 2 and 3 have not been measured, and Quest compatibility is not claimed until they are.
- **Not yet tested over a network:** multiplayer between separate machines. It has only been tested locally.

## Credits

- Characters: Quaternius, Universal Base Characters (CC0).
- Animations: Quaternius, Universal Animation Library (CC0). Licenses are in `assets/*/LICENSE-CC0.txt`.
- Furniture, weapons, vehicles and surface textures: Poly Haven (CC0), see `assets/world/LICENSE-CC0.txt`.
- Engine: three.js (MIT).
- Everything else, including the code, maps, synthesized audio, clothing shaders and writing, was made for this project.
