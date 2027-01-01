# New Dawn: Terra Incognita

**New Dawn: Terra Incognita** is a 2–5 player strategic civilization game played on an evolving hexagonal world map. Every game uses the complete, unified _Terra Incognita_ ruleset, including the 6-slot Focus Row, Armies, Forts, Districts, Governments, Map Exploration, City-States, and 18 Historic Leaders.

---

## Objective

Be the first civilization to claim **4 of the 5 active Victory Cards** at the end of a round:

- **2 Fort Victory Cards** (_Hold_, continuous): control **1+ Fort** (_Fortified_) and **2+ Forts** (_Expeditionary_). If a rival captures your Fort, you immediately lose the matching marker.
- **3 Standard Victory Cards** (permanent): each card shows **two agendas separated by OR**. Satisfying either agenda permanently awards a Victory Marker that cannot be lost.

Victory is checked **at the end of every round, before the Event Dial advances**. If multiple players reach 4+ Victory Cards on the same round, ties break by:

1. Most **Victory Cards**
2. Most **World Wonders** built
3. Most **controlled friendly spaces** on the map
4. Highest **Tech Dial** progress

---

## Setup

- Each player leads one of **18 unique civilizations** (assigned randomly or selected via the optional **Leader draft**).
- The starting map is built from central Core Tiles surrounded by each player's **Capital Tile**, with **1 starting Control Token** adjacent to each Capital, neutral **Forts**, **City-States**, and starting **Barbarians**. Unused map tiles form a facedown **Unexplored Tile stack**.
- Players in later turn-order seats start with bonus **Trade Tokens** on their Slot-1 card to balance turn order.
- Four **World Wonder** decks (Cultural, Economic, Military, Scientific) are stacked Ancient on top, then Medieval, then Modern, with the top Wonder of each deck face-up.

---

## The 6-Slot Focus Row & Terrain Difficulty

Your turn consists of choosing and resolving **1 of your 6 Focus Cards**: **Culture, Economy, Growth, Industry, Military, or Science**.

Your Focus Row has six positions with slot values **`[1, 1, 2, 3, 4, 5]`** (two Slot-1 positions on the left, climbing to Slot 5 on the right).

- **Slot Value = Terrain Difficulty Ceiling:** Every land hex has a **Terrain Difficulty** shown with the mountain-ridge Difficulty icon:
  - **Grassland:** Difficulty 1
  - **Hills:** Difficulty 2
  - **Forest:** Difficulty 3
  - **Desert:** Difficulty 4
  - **Mountain / Natural Wonder:** Difficulty 5
  - **Water:** Impassable until Tier III–IV movement cards or naval abilities (e.g., Indonesia).
- **Slot Sliding:** After resolving a Focus Card, slide it all the way left to **Slot 1** and shift every card that was to its left one space right, powering them up for future turns.
- **Trade Tokens (max 3 per card):** Earned from Caravan trades, Districts, Barbarians, and abilities. When resolving a card, spend Trade Tokens stored on it for `+1` effective slot (Culture/Economy/Military/Science), `+1` Wonder Production (Industry), extra Reinforces (Growth), or `+1` Combat Value / Die Reroll (Military combat).

---

## The 6 Focus Cards

### Culture

Place **Control Tokens** adjacent to friendly spaces (range 2 at Tier III+) on unoccupied land with `Difficulty ≤ Slot`.

- **Tier II (_Drama & Poetry_):** also relocate 1 friendly Control Token.
- **Tier IV (_Mass Media_):** also unreinforce or replace 1 rival Control Token within 2 spaces.

### Economy

Deploy (from a **Mature City**) or move **1 Caravan** (2 Caravans at Tier II+) up to `Slot + 1` spaces (`Slot + 2` at Tier III+), crossing terrain with `Difficulty ≤ Slot` (friendly spaces ignore difficulty; Tier III+ crosses Water).

- **Trade at a City-State or Rival City:** Caravan returns to supply, earning **+2 Trade Tokens** (`+3` at Tier II+) plus a **Diplomacy Card** (ongoing bonus). City-State Trade Tokens go onto the Focus Card matching that City-State's specialty (max 3 per card); Rival City Trade Tokens go onto Focus Card(s) of your choice.
- **Explore at Map Edge:** Stopping on an outer map edge with unexplored tiles remaining lets you draw and attach a new Map Tile.
- **Tier III (_Steam Power_):** optionally swap 1 owned Resource with the supply.
- **Tier IV (_Capitalism_):** trigger a bonus Slot-1 action or gain +2 Trade Tokens.

### Growth

- **Build a District:** place 1 of your 5 unique Districts (_Campus, Commercial Hub, Industrial Zone, Encampment, Theater Square_) adjacent to a friendly City (within 2 spaces at Tier III+; 2 Districts at Tier IV) on `Difficulty ≤ Slot`. Districts may claim Natural Wonders and collect ordinary Resource tokens on their space.
- **Reinforce Control Tokens:** flip your unreinforced Control Tokens to **Reinforced** (`+1` Defense, survives Barbarian raids by unreinforcing instead of vanishing). Tier I builds 1 District _or_ reinforces 1 token (+1 per Trade Token spent); Tier II+ does both.

### Industry

Choose **Build City** or **Build World Wonder** (Tier IV _Robotics_ allows both):

- **Build City:** place a new City on `Difficulty ≤ Slot` within 2 spaces of friendly territory (or on your Caravan/Army at Tier II+), at **distance ≥ 2 from all Cities, City-States, Forts, and Natural Wonders**, pathing around high terrain and Barbarians. An uncollected Resource token blocks City construction: claim and collect it first.
  - A City becomes **Mature** (able to deploy Armies & Caravans) if it is your **Capital**, houses a **World Wonder**, or is adjacent to a friendly **District**.
- **Build World Wonder:** build one of the 4 face-up Wonders if your total Production meets its cost:
  `Production = Industry Slot + Tier/Card/Leader Bonuses + Trade Tokens spent + 2 per eligible Resource token spent + 2 per matching controlled Natural Wonder resource`.
  - **Printed cost is fixed.** Market and player discounts reduce the cost: `Cost = max(0, Printed Cost − Discounts)`; they are not Production.
  - **Ordinary Resources are consumable.** Claim a Resource hex with a Control Token or District to collect its token into your owned stock and remove it from the map. Only types printed on the chosen Wonder are eligible. Selected tokens are spent for **+2 Production each** (**+3 for Wilhelmina**) and returned to supply. Do not spend tokens that are not needed.
  - **Natural Wonders are reusable and typed.** A controlled Natural Wonder provides its printed Resource type, not a wildcard for every Wonder. It contributes only when that type matches the chosen Wonder, and is never consumed or returned to supply (+3 instead of +2 for Wilhelmina).
  - Each **Trade Token spent from Industry** adds **+1 Production**. Unspent Resources and Trade Tokens remain owned. Production is calculated for this Wonder build only; there is no stored Production balance.

### Military

Deploy (from a **Mature City**) or move **1 Army** (2 Armies at Tier II+) up to `Slot + 1` spaces (`Slot + 2` at Tier III+; Tier III+ crosses Water and Mountains).

- Moving onto a hostile hex (Barbarian, neutral/rival Fort, rival City-State, District, City, Control Token, or enemy unit) initiates **Combat** (max 1 battle per turn).
- **Combat Resolution:** Both sides roll **1d6**:
  - **Attack (Combat Strength):** `1d6 + Military Slot + Tier/Leader/Wonder/Diplomacy bonuses`
  - **Defense:** `1d6 + Terrain Defense + Structure Defense` (Control `+0/+1` if reinforced, District `+2`, Fort `+3`, City `+4`, Capital `+5`, garrisoned Army `+1`, adjacent Encampment `+1`).
  - Before resolving, Attacker then Defender may spend **Military Trade Tokens** for **+1 Combat** or to **Reroll** their die.
  - **Defender wins ties.** If the Attacker wins, the Army captures the space/Fort/City (raiding a rival Capital steals a Wonder or up to 2 Trade Tokens). If repelled, the attacking Army returns to supply.

### Science

Advance your **Tech Dial (0–24)** by your effective Science Slot (`+1` at Tier III+):

- **Upgrade Milestones:** crossing **3 & 6** unlocks **Tier II**, **10 & 14** unlocks **Tier III**, and **19 & 24** unlocks **Tier IV** Focus Cards (including your Leader's Unique Focus Card!). After 24, the dial loops back to 15.
- **Tier II (_Mathematics_):** +1 Trade Token on any Focus Card.
- **Tier III (_Replaceable Parts_):** take 1 Resource token of a type you do not already own as an ordinary Resource token from the supply.
- **Tier IV (_Nuclear Fission_):** optionally launch a Nuclear Strike on a non-Capital hex within 3 spaces of friendly territory.

---

## Exploration, Districts & Governments

- **Map Exploration:** When a Caravan or Army ends movement on an outer map border and unexplored tiles remain, draw the top tile, choose **Side A or Side B** and a valid rotation touching **at least 4 existing hexes** (adjacent to the exploring unit), and attach it to the world! Enclosed empty pockets fill automatically with Water, and newly placed tiles spawn neutral **Forts** on their Fort spaces.
- **Districts** activate automatically whenever the Event Dial lands on a **District** icon:
  - **Campus:** +1 Tech Dial (+2 if adjacent to Mountain or Natural Wonder).
  - **Commercial Hub:** +1 Trade Token on any Focus Card (+2 if adjacent to Water or City-State).
  - **Industrial Zone:** +1 Trade Token on Industry (or +1 permanent Wonder discount if full).
  - **Encampment:** +1 Defense to adjacent friendly Cities; on activation, move 1 Army 1 adjacent land space or gain +1 Military Trade Token.
  - **Theater Square:** place 1 Control Token (Difficulty ≤ 3) or reinforce 1 Control Token adjacent to it.
- **Governments:** On a **Government** Event Dial icon, each player may adopt the Government corresponding to either of their two **Slot-1 Focus Cards** (granting a permanent `+1` or `+2` effective slot shift to that Focus type: _Republic_ +2 Culture, _Oligarchy_ +2 Economy, _Monarchy_ +2 Growth, _Communism_ +1 Industry, _Autocracy_ +2 Military, _Democracy_ +1 Science).

---

## The 6-Section Event Dial

At the end of every round (after Victory evaluation), the Event Dial advances 1 wedge clockwise:

1. **Barbarian Spawn:** spawn 1 Barbarian at the next available spawn letter (`A–K`).
2. **Barbarian Move + Districts:** roll 1d6 direction (all Barbarians move 1 hex, raiding unprotected hexes; Armies protect their own and adjacent friendly hexes), then players activate all built Districts.
3. **World Wonders:** add `-1` cost discount to each face-up Wonder (or cycle Wonders already at max discount for newer Era Wonders).
4. **Governments:** each player may adopt a Government from their Slot-1 cards.
5. **Barbarian Move + Districts.**
6. **World Wonders.**
