<!-- My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE). -->
# Play mode: Focus

Tap the minimap or the compass to open the full map. On desktop the companion card sits on the map
at bottom left; use the chevron to fold its roster. On phones, tap **Companions** below the top-left
map. The roster opens below the tab or beside the map in landscape. Pick a name to give orders, or
choose **+** to switch between **Take along** (**Add** on phones) and **Meet up**. Long lists scroll inside the panel.
Back or Escape returns to the previous view. Use ×, tap outside or tap the tab again to close.
The compact bottom meters show health and stamina; the black circle shows your pace.

Open the hamburger for the available Play actions, including Taxi, Garage, Go home, My look and Settings.
The list keeps you in Play and stops movement input, not the world clock. Choose an action, tap outside,
press Esc, or use the same button to close. Use the arrow keys or Tab and Enter to choose a row.
On a standard controller, Menu/Start toggles the list; D-pad moves, A selects and B closes.
Swimming, driving, flying and boating retain their own interfaces.

| On foot | Keyboard and mouse | Touch | Standard controller |
| --- | --- | --- | --- |
| Move and look | WASD, mouse | Stick, drag | Left and right sticks |
| Walk / jog / run | Q cycles, starts at run | Stick distance | Stick distance |
| Sprint | Hold Shift | Hold Sprint while moving | Hold L3 while moving |
| Jump / interact | Space / E | Jump / Use | A / X |
| Inventory | I | Bag | Y |

Jog has a short stride and relaxed elbows. Run opens the stride; Sprint drives the
knees and arms higher and leans the torso into the effort. Switch paces in motion
without resetting the step. A companion catching up uses the same gaits. When
stamina runs out the character settles into the regular run.

Simulation shortcuts (1 Explore, 2 Furniture, 3 Buildings, 4 or P Play) stop at the
Play boundary. Use Esc to back out one level at a time: close a menu or release
the cursor first, then leave Play. The boat still asks before returning to dock.
While swimming, use 1–4 or the corresponding number pad keys to equip the matching
owned slot directly, or hold Q to browse. Empty slots do nothing. On board, H
sounds the horn and R controls the radio unless a more specific action owns it:
R reels in while fishing and increases throttle in flight. Use the radio panel then.

### Settings → Controls

Every signed-in player, including members and admins, has their own bindings. In Play open
the menu, choose Settings and then Controls. Select a keyboard action and press the new key
or secondary mouse button. Esc cancels capture. Pick a gamepad button or touch location
from its list. Assigning an occupied input swaps the actions, including touch slots.
The controller sticks and touch sides can also be exchanged. Save changes before leaving
the tab. Restore defaults affects just the displayed device and still needs Save changes.

The account setting `play.controls` is never inherited from another account on a shared device.
The client only applies confirmed saves. The primary mouse click remains available for camera
capture, browser shortcuts are not bound, and keys take precedence over world shortcuts on foot.
When not assigned, arrows remain an alternative for movement. Gamepad menu navigation
stays fixed even if the corresponding gameplay buttons are reassigned.

In the bag and dock store use D-pad to navigate, shoulders for sequential focus, A to activate
a focused action and B to back out. Accounts need the existing economy feature for a bag.
The store uses the server prices, availability, locks and sell limits. Fish and finds use local
card art, food uses the local atlas, and other items have purpose-drawn illustrations. Prices
in the wallet and market are stored in hundredths of a coin, not whole gear prices.

## Simulation

- A full sprint lasts eight real seconds. Moving at zero stamina still runs normally.
  Recovery starts after 0.75 s (1.5 s if exhausted); sprint unlocks again at 30 stamina.
- Abrupt landings above 3.5 m and moving vehicle impacts can damage players and active companions.
  A shark contact in deep sea can also hurt a swimming player. The contact is a local hint about
  the sender only; the server checks the water, assigns damage and enforces a cooldown.
- In Play, the first HP returns 30 real seconds after the last damage, then one HP
  every second up to 100. Hits restart that character’s timer. Active companions
  (following or waiting) have independent timers, including when swimming or riding.
  Player recovery pauses in simulation view and offline; signed-in saves retain progress.
- At zero health, respawn after three seconds with full meters and three seconds of protection.
  No inventory change. The server looks for a clear spot near the configured spawn. Active
  followers rejoin their order. Placement, elevators and deep water reset fall tracking.
- Signed-in player vitals use the existing needs JSON and private account messages. No schema
  change. Guests run locally. Companion vitals belong to each active body in memory and reset on
  a world restart. They are not extra state for the entire background population.
- This pass covers on-foot gameplay, not a new combat system or a remap of vehicle controls.

## Checks

Run the focused tests, then the normal repository suite with the approved test licence.
Use a disposable demo world for browser checks, not a live account or live economy.

```sh
node --test tests/{play-controls,player-vitals,companion-vitals,foot-input,item-cards,fishing}.test.mjs tests/unit/{boat-diving,icons}.test.mjs
```

Check the HUD and menu at desktop, portrait and landscape sizes, switch inputs, hold sprint to
exhaustion, then release and recover. Confirm a follower is visible only to an authorized party.
At a marina, check the cost and resulting inventory for bait and the balance after selling a catch.
Check a hard landing, recovery and a safe respawn without losing the bag.
