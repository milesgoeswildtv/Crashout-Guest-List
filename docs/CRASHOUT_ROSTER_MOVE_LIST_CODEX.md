# CRASHØUT GUEST ŁIST — Full Roster Move List (Codex Handoff)

**Version:** Draft 1.0 (2026-11-22)  
**Deliverable:** 21 fighters, 3 named attacks per fighter (63 total). This document preserves the previously drafted move concepts and prepares them for implementation review. **Do not deploy or silently modify game mechanics.**

## Gameplay contract

- The user's gameplay categories are **HIGH / MED / LOW**. The existing engine's equivalent keys are **HIGH / MID / LOW**. Use the existing `MID` key internally for **MED**, and label it “MED” in UI if appropriate; do not fork the combat protocol.
- **HIGH** = head, face, jaw, upper neck. **MED** = chest, ribs, stomach, torso. **LOW** = knees, shins, ankles, feet.
- A move's physical action, weapon trajectory, impact pose and animation MUST connect with the advertised height. Example of **invalid LOW:** drones attacking from above. The humor can be unhinged; the hitboxes must make sense.
- Use each fighter's named prop consistently in all three moves. **Important:** Weapon descriptions here mirror the preceding *draft* and must be reconciled against the project's separately approved 21-fighter canonical weapon roster and artwork before they are treated as final. The separately confirmed THE DEALER weapon is **THE BAGGIE BRICK**, which supersedes the casino shoe.
- Preserve current combat system in `src/engine/combat.js`: `HIGH > LOW`, `MID > HIGH`, `LOW > MID`; identical choices deal zero damage; unlike choices resolve **simultaneous** winning/losing damage (currently 50/25 defaults). No accidental damage/stat changes.
- Existing seeded automated matches rely on deterministic replay/verification (`src/game/proof.js` and `scripts/verify-fight.js`). No new RNG, hit chance, skipped turns, or stat effects without an explicit later approved protocol update.
- Character identity, body, outfit and art style must remain locked to approved assets. Do not replace existing art with generated substitutes or invent image URLs. Keep full body and complete weapon visible in future animation assets.
- `assets/characters.json` currently has an empty roster and `src/game/characters.js` has 10 legacy temporary character IDs (`slot-01` ... `slot-10`). Future integration of 21 characters must map IDs deliberately and **preserve existing player selections**, not overwrite them.

## Effects dictionary — proposal only, NOT live gameplay

| Suggested effect | Potential later behavior | Safe initial representation |
| --- | --- | --- |
| DAZED | Reduce accuracy on target's next attack | Dazed animation/narration |
| SHOOK | Reduce target's next attack damage | Hesitation/narration |
| EXPOSED | Bonus damage on next hit | Open-guard visual |
| OFF-BALANCE | Weaken target's next dodge | Stumble visual |
| JAMMED | Suppress next move's bonus ability | Disrupted visual |
| TRIPPED | Short knockdown/recovery | Fall/recover visual without skipped turn |

**Do not implement these gameplay modifications now.** They are *suggested future effects* and can be displayed as flavor tags. The current engine does not have built-in dodge/accuracy/status systems.

## Data handoff guidance

`src/game/characters.js` reads `moves.HIGH`, `moves.MID`, `moves.LOW`; each move can carry `name`, `description`, `icon`, `animation`, `narration`, `impact`. These sections are human-readable source definitions. If integrating later, map MED -> MID and store the suggested effect as non-mechanical metadata if supported. `src/game/narration.js` consumes move names; check Discord rendering/escaping and message length. `assets/manifest.json` contains `high`, `mid`, `low` animation slots. Missing assets must gracefully fall back.

**Codex implementation should be a separate, explicitly requested task.** This commit is a documentation-only handoff. Suggested future task: reconcile approved weapon roster, map all 21 fighter IDs, build roster data, show 63 moves, test all three positions for every fighter, preserve legacy slot IDs and combat proof, then test Discord UI. No production deploy from this doc.

---

## 21-fighter roster: 63 moves

### 01. THE MONEYSHOT

**Draft weapon for these moves:** Champagne bottle with novelty money-shooting attachment

**HIGH — INSUFFICIENT FUNDS, BITCH!**

Fires fake hundred-dollar bills into the opponent’s eyes from the bottle-mounted attachment.

*Suggested effect: DAZED*

**MED (engine key: MID) — LIQUID ASSETS**

Smashes the bottle sideways into the stomach before showering the opponent with bills.

*Suggested effect: EXPOSED*

**LOW — TAX EVASION**

Crouches and sweeps the champagne bottle across the shins; the cash shooter goes off during the sweep.

*Suggested effect: OFF-BALANCE*

### 02. THE BABYDOLL

**Draft weapon for these moves:** Porcelain doll's head on a handbag chain

**HIGH — PRETTY GIRLS DON'T FIGHT**

Whips the porcelain head overhead into the forehead, then demands to know why the opponent is being so aggressive.

*Suggested effect: DAZED*

**MED (engine key: MID) — EMOTIONAL BAGGAGE**

Swings the dangling doll head across the ribcage while dramatically sobbing about her mistreatment.

*Suggested effect: SHOOK*

**LOW — ANKLE BITING BITCH**

Spins the chain at ground level, wraps an ankle, and pulls the opponent off their feet.

*Suggested effect: TRIPPED*

### 03. THE MAMA

**Draft weapon for these moves:** Wooden spoon

**HIGH — I KNOW YOU HEARD ME!**

Smacks the opponent’s forehead with the spoon, radiating generations of disappointment.

*Suggested effect: DAZED*

**MED (engine key: MID) — BECAUSE I SAID SO**

Delivers three spoon strikes to the chest while lecturing about dishes left in the sink in 2014.

*Suggested effect: JAMMED*

**LOW — DON'T MAKE ME GET UP**

Barely bends over and cracks the spoon against a kneecap. The look of disappointment is worse than the hit.

*Suggested effect: OFF-BALANCE*

### 04. THE WORKER

**Draft weapon for these moves:** Crystal-encrusted evening clutch concealing a brick

**HIGH — VIP TREATMENT**

Swings the gorgeous brick-filled clutch into the jaw and refuses to break glamorous eye contact.

*Suggested effect: DAZED*

**MED (engine key: MID) — THE DEPOSIT IS NONREFUNDABLE**

Drives the weighted clutch into the stomach and firmly reminds the target there are no refunds.

*Suggested effect: EXPOSED*

**LOW — SIDEWALK SERVICE**

Crouches to slam the weighted clutch against the shin while maintaining flawless posture.

*Suggested effect: OFF-BALANCE*

### 05. THE REROXY

**Draft weapon for these moves:** Spiked dog collar on a retractable lead

**HIGH — WHO'S A GOOD BITCH?**

Snaps the spiked collar upward against the chin and orders the opponent to sit.

*Suggested effect: DAZED*

**MED (engine key: MID) — LEASH YOUR ATTITUDE**

Flings the collar into the chest, reels the opponent forward, and screams an unreasonably personal insult.

*Suggested effect: SHOOK*

**LOW — HEEL, MOTHERFUCKER!**

Whips the retractable lead around the ankles and yanks it tight to drop the opponent.

*Suggested effect: TRIPPED*

### 06. THE PIXEL

**Draft weapon for these moves:** Mechanical keyboard with missing keys

**HIGH — ALT + F4 YOUR EXISTENCE**

Swings the keyboard up into the jaw; remaining keycaps fly while she screams about server lag.

*Suggested effect: DAZED*

**MED (engine key: MID) — ERROR 404: RIBCAGE NOT FOUND**

Rams the keyboard edge-first into the torso while furiously mashing keys that no longer exist.

*Suggested effect: JAMMED*

**LOW — CTRL + ALT + DELETE YOUR KNEECAPS**

Crouches and drives the keyboard into both knees. Another keycap disappears into the void.

*Suggested effect: OFF-BALANCE*

### 07. THE ANGEL

**Draft weapon for these moves:** Black funeral umbrella with concealed metal tip

**HIGH — HEAVEN DECLINED YOUR APPLICATION**

Flicks the closed umbrella upward beneath the chin with an almost apologetic expression.

*Suggested effect: DAZED*

**MED (engine key: MID) — MY DEEPEST CONDOLENCES**

Thrusts the umbrella into the sternum, then offers solemn condolences about the opponent’s existence.

*Suggested effect: EXPOSED*

**LOW — SIX FEET UNDER, EVENTUALLY**

Hooks the umbrella behind an ankle and pulls, dropping the opponent while standing like a funeral mourner.

*Suggested effect: TRIPPED*

### 08. THE EX

**Draft weapon for these moves:** Framed restraining-order document

**HIGH — YOU'VE BEEN FUCKING SERVED**

Smashes the frame across the forehead, then accuses the opponent of still being obsessed.

*Suggested effect: DAZED*

**MED (engine key: MID) — WE NEED TO TALK**

Drives the corner of the frame into the stomach while loudly insisting he is over the relationship.

*Suggested effect: SHOOK*

**LOW — STAY 300 FEET AWAY FROM ME**

Crouches, sweeps the lower frame across the ankles, and accuses the fallen opponent of violating the order.

*Suggested effect: TRIPPED*

### 09. THE ROMEO

**Draft weapon for these moves:** Bouquet of roses concealing a boxing glove

**HIGH — LOVE AT FIRST SWING**

Offers roses; a hidden boxing glove springs upward into the chin. Whispers, 'We're moving too fast.'

*Suggested effect: DAZED*

**MED (engine key: MID) — IT'S NOT YOU, IT'S ME**

Begins a romantic confession before jabbing the hidden glove into the stomach and shifting blame.

*Suggested effect: EXPOSED*

**LOW — WILL YOU MARRY ME?**

Drops to one knee as if proposing, then launches the bouquet glove into a kneecap.

*Suggested effect: OFF-BALANCE*

### 10. THE PRETTY BOY

**Draft weapon for these moves:** Aerosol hairspray and pocket mirror

**HIGH — YOUR FACE IS A HATE CRIME**

Inspects the opponent in the mirror, recoils, and sprays hairspray into their face.

*Suggested effect: DAZED*

**MED (engine key: MID) — EXTREME HOLD, ZERO PERSONALITY**

Jabs the hairspray can into the ribcage, sprays the shirt, and critiques the target's outfit and personality.

*Suggested effect: SHOOK*

**LOW — NOT THE FUCKING SHOES!**

Crouches to inspect their footwear in disgust and cracks the hairspray can against a shin.

*Suggested effect: OFF-BALANCE*

### 11. THE MECHANIC

**Draft weapon for these moves:** Car gearstick attached to a leather boot

**HIGH — SHIFT HAPPENS, BITCH**

Swings the gearstick and attached boot overhead, bringing the boot sole onto the top of the head.

*Suggested effect: DAZED*

**MED (engine key: MID) — CHECK ENGINE, CHECK YOUR ATTITUDE**

Drives the dangling boot into the stomach while explaining the entire engine needs replacing.

*Suggested effect: EXPOSED*

**LOW — TOTAL FUCKING WRITE-OFF**

Hooks the boot behind an ankle and yanks the gearstick backward, taking out the opponent's footing.

*Suggested effect: TRIPPED*

### 12. THE SAINT

**Draft weapon for these moves:** Gold-plated cigarette case

**HIGH — MAY GOD HAVE MERCY, I WON'T**

Flicks the case open and snaps it upward under the chin, looking disappointed that this was necessary.

*Suggested effect: DAZED*

**MED (engine key: MID) — YOUR SINS ARE SHOWING**

Closes the case with a metallic click and strikes the chest, offering unwanted moral judgment.

*Suggested effect: SHOOK*

**LOW — BLESS YOUR LITTLE KNEECAPS**

Crouches, cracks the closed case against a knee, and makes the sign of the cross afterward.

*Suggested effect: OFF-BALANCE*

### 13. THE COUSIN

**Draft weapon for these moves:** Barbecue fork with a sausage attached

**HIGH — WHO THE FUCK INVITED YOU?**

Swings the overcooked sausage on the fork into the face and demands to know whose kid this is.

*Suggested effect: DAZED*

**MED (engine key: MID) — THIS IS A FAMILY FUNCTION!**

Rams the fork sideways into the stomach while yelling that Thanksgiving is ruined, although it's July.

*Suggested effect: SHOOK*

**LOW — BACKYARD BEEF**

Ducks and sweeps the long fork across both ankles, then yells for someone to get their cousin.

*Suggested effect: TRIPPED*

### 14. THE VELVET

**Draft weapon for these moves:** Black lace parasol with gothic silver handle

**HIGH — MOURNING LOOKS BEAUTIFUL ON YOU**

Hooks the silver handle under the chin and snaps upward, mentally selecting funeral flowers.

*Suggested effect: DAZED*

**MED (engine key: MID) — YOU'RE BLOCKING MY DARKNESS**

Violently opens the black lace parasol into the chest, complaining that the atmosphere is ruined.

*Suggested effect: EXPOSED*

**LOW — GRAVEYARD SHIFT**

Hooks the parasol handle behind the ankle and pulls, watching the fall with Victorian-ghost indifference.

*Suggested effect: TRIPPED*

### 15. THE BEAR

**Draft weapon for these moves:** Cast-iron frying pan with honey-glazed handle

**HIGH — DINNER IS FUCKING SERVED**

Brings the cast-iron pan onto the head with a deafening CLANG, asking how the target likes their humiliation cooked.

*Suggested effect: DAZED*

**MED (engine key: MID) — YOU LOOK A LITTLE UNDERCOOKED**

Swings the skillet horizontally into the belly with an entire-Thanksgiving-dinner impact sound.

*Suggested effect: SHOOK*

**LOW — KNEECAP CASSEROLE**

Crouches and swings the cast-iron pan into the shins, serving a free side of regret.

*Suggested effect: OFF-BALANCE*

### 16. THE CRICKET

**Draft weapon for these moves:** Full-sized detached plastic mannequin arm

**HIGH — TALK TO THE FUCKING HAND**

Swings the mannequin arm across the face for an oversized plastic-palm slap, then laughs uncontrollably.

*Suggested effect: DAZED*

**MED (engine key: MID) — STORE CREDIT ONLY, BITCH**

Drives the plastic mannequin elbow into the ribs and announces the damages are nonrefundable.

*Suggested effect: JAMMED*

**LOW — CLEARANCE RACK CATASTROPHE**

Hooks the mannequin hand behind the knee, pulls the opponent down, and applauds with the mannequin hand.

*Suggested effect: TRIPPED*

### 17. THE BEHAVIOR

**Draft weapon for these moves:** Perfume atomizer shaped like a switchblade

**HIGH — EAU DE FUCK AROUND**

Flicks open the switchblade-shaped atomizer and sprays expensive perfume directly into the opponent's eyes.

*Suggested effect: DAZED*

**MED (engine key: MID) — THE AUDACITY COLLECTION**

Drives the closed metallic atomizer into the sternum, then spritzes the outfit while insulting the target's rent.

*Suggested effect: EXPOSED*

**LOW — LOW CLASS, HIGH FRAGRANCE**

Gracefully crouches and strikes the kneecap with the atomizer while critiquing the opponent's scent.

*Suggested effect: OFF-BALANCE*

### 18. THE BIG.T

**Draft weapon for these moves:** Championship wrestling belt with detachable trophy plates

**HIGH — AND THE WINNER IS STILL ME!**

Detaches a trophy plate and brings it down onto the forehead, then raises both arms for applause.

*Suggested effect: DAZED*

**MED (engine key: MID) — MAIN EVENT MOTHERFUCKER**

Charges with the belt stretched across his forearms and drives the heavy plates into the chest.

*Suggested effect: SHOOK*

**LOW — BELOW THE BELT IS STILL LEGAL**

Whips the championship belt around the ankles and pulls to trip the opponent; declares himself undefeated.

*Suggested effect: TRIPPED*

### 19. THE CLASS

**Draft weapon for these moves:** Silver-plated dinner bell

**HIGH — DING DING, DUMBASS**

Strikes the bell against the forehead with an exquisite DING and demands to see a manager.

*Suggested effect: DAZED*

**MED (engine key: MID) — YOU MAY SPEAK WHEN SPOKEN TO**

Jabs the bell into the stomach and rings it to announce the opponent's opinion has been declined.

*Suggested effect: JAMMED*

**LOW — LOWER YOUR STANDARDS, DARLING**

Crouches, cracks the bell against the shin, and declares she doesn't associate with people this near the floor.

*Suggested effect: OFF-BALANCE*

### 20. THE DEALER

**Draft weapon for these moves:** THE BAGGIE BRICK — unusually heavy small ziplock bag of solid-packed white-looking contents (not the superseded card-dealing shoe)

**HIGH — YOU WANT A FUCKING SAMPLE?**

Offers the tiny baggie near the face, then swings its deceptively solid weight into the forehead.

*Suggested effect: DAZED*

**MED (engine key: MID) — WHOLESALE PRICING**

Drives THE BAGGIE BRICK into the stomach while pitching the value of buying in bulk.

*Suggested effect: EXPOSED*

**LOW — CURBSIDE PICKUP**

Crouches and sends the impossibly heavy baggie skidding into the ankles, knocking out the opponent's footing.

*Suggested effect: TRIPPED*

### 21. THE BADDIE

**Draft weapon for these moves:** Rhinestone-encrusted selfie stick

**HIGH — NO FILTER CAN FIX THAT FACE**

Extends the selfie stick upward into the chin and turns it back toward herself for a perfect angle.

*Suggested effect: DAZED*

**MED (engine key: MID) — LIKE, FOLLOW, GET FUCKED UP**

Rams the collapsed selfie stick into the stomach while narrating an imaginary livestream.

*Suggested effect: JAMMED*

**LOW — UNFOLLOW THIS, BITCH**

Extends the stick horizontally at floor level and sweeps it across the ankles, mocking the resulting fall.

*Suggested effect: TRIPPED*

---

## Codex acceptance checklist (for a later implementation PR)

- [ ] Exactly 21 distinct fighters × 3 attacks (63), no missing categories.
- [ ] Check physical contact for every HIGH, MED and LOW attack; no overhead projectile presented as LOW.
- [ ] Confirm each draft weapon against the latest approved fighter weapon roster before adopting it as canon. THE DEALER's BAGGIE BRICK is confirmed.
- [ ] Existing engine keys and combat resolution unchanged; user-facing MED maps to MID.
- [ ] Legacy temporary fighter IDs, player selections and migration history preserved.
- [ ] No effect tag silently changes damage, accuracy, dodge, probability or turn ordering.
- [ ] Auto-fight proof verification remains deterministic.
- [ ] Approved appearance preserved; animation and asset fallbacks valid.
- [ ] Escape narration for Discord, account for text/component limits and pagination.
- [ ] Run `npm run check`, `npm test` and appropriate preview integration QA.
- [ ] No production deployment or Discord registration without separate authorization.

## Backlog

Alternate HIGH/MED/LOW variants; actual status effects and balance; specials, supers, combos and finishers. Other brainstorming (not part of these 63 attacks): THE MAMA's “YOU LIVE UNDER MY ROOF”; THE EX's “WE WERE ON A BREAK”.
