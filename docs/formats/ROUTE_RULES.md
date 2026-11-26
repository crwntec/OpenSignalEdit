# Route rules (verified against `decompile/`)

Citations refer to `decompile/signalling-decompiled/Signalling.decompiled.cs` unless noted.

## 1. How a route is found from a start signal

Entry points: `RouteNetwork.GenerateRoutesForSignal(signalName)` (:144727) and
`GenerateSuperRouteForSignal(...)` (:144756). Both seed `routeItems` with `"S"+name`, take the
walk direction as the start signal's `SignalDirection` (:144738, :144767), then run
`RecursiveNext` (:144785) / `RecursiveNextDefinedFinish` (:144903).

The walk (:144796-144899 / :144915-145025) loops on the current item code:

- `T`: append, step via `Next(text3, dir)` = `NeL` when `dir == Direction.Left`, else `NeR`
  (:145114-145137).
- `S`: in super-route mode (:144961) the walk ends if
  `signal.SignalDirection == dir && routeItems.Count > 1 && !signal.AllowCoupledThrough`;
  in both modes it ends if it returns to its own start signal (:144844/:144961) — a loop.
- `E`: a non-via end button **terminates the route** iff `(endButton.direction == Right &&
  dir == Left) || (endButton.direction == Left && dir == Right)` (:144874, :144996).
- `W`: traversed via `SwitchNext(code, dir, position)`: Left→`NeLN`|`NeLR`, Right→`NeRN`|`NeRR`
  (:145195-145235).
  - **Facing** (`IsFacing(w, dir)`, :145313-145339): follow Normal, record `"N"+w`, and recurse
    into the Reverse branch recorded `"R"+w` — both positions become candidate routes.
  - **Not facing**: position from `GetSwitchPosition` (:145029, :145073), walk continues Normal.

**Validity:** ends on a matching end button (or governing signal in super-route mode), never
hits `DERAIL`, an undefined node ("Signal/Endbutton ... not yet defined!"), recursion limit 250
(:144789), or loop counter 1000 (:144799). Switch positions (`N`/`R` prefixes) are part of the
route's identity.

## 2. Meaning of `type` (R/L)

- `InfraSignal.type` is `SignalDirection` L/R (Common.decompiled.cs:16870, :17021, :17839).
  Load: `"L"`→`SignalType.Left`(1), `"R"`→`SignalType.Right`(0) (:42676-42712);
  `Signal.SignalDirection` maps Left/Right 1:1 (:70484-70507). So infra type R = signal governs
  travel in `Direction.Right`.
- `InfraEndbutton.type`: `"L"`→`EndButton.direction = Right`, `"R"`→`direction = Left`
  (:42806-42828 → :50320-50330). The walk accepts an end button only when
  `endButton.direction` is the **opposite** of the travel direction → infra type R ends
  Right-travelling routes, type L ends Left-travelling routes. `EndButton.SignalDirection`
  (:66515) is the opposite of `direction`, i.e. the matching travel direction.
- panel.xml `<Signal ... Direction="...">` is described as a cosmetic/editor-facing hint
  (LayoutDocumentation.md:222); functional direction comes from `infrastructure.xml` `<type>`.

## 3. Is a track required between signal↔endbutton and signal↔switch?

No. Only graph adjacency via `NeL`/`NeR` is needed **(from code only)**; I found no real
Würzburg route in the script scan that demonstrably rides on a missing T row (see the note in
§4-B: every S↔E adjacency in real data rejects the adjacent signal's own walk, so the aspect
is untested by real data). The code nonetheless parses S↔E and S↔W adjacency without error
(:144349-144378 / §4.4 grammar), and `S349,W88,T349AT` (:39) is a real S↔W direct row.

## 4. Verification against Würzburg

A — `S349,W88,T349AT` (:39); `W88,T339AT,S349,BUFFER,S349` (:38); `T339AT,E339II,W88` (:37);
signal 349 type L (infrastructure.xml:17355) → dir Left; E339II type L (:18487) → direction
Right. Walk: S349→W88 (facing: Left Normal=T339AT ≠ Reverse=BUFFER; Right Normal=S349 ==
Reverse=S349) → N-branch T339AT→E339II, direction Right vs dir Left → **route ends**.
Predicted route `S349, N W88, T339AT, E339II`. R-branch hits BUFFER → discarded.

B — real walk into an end button: `T889AT,W844,E889I` (routenetwork.txt:468),
`E889I,T889AT,S889` (:469), `S889,E889I,T840AT` (:470). E889I type R (infrastructure.xml:18329)
→ direction Left → accepts **Right** walks. A Right-walking route coming from the W844/T889AT
side steps `Next(T889AT,Right) = E889I` and terminates there, i.e. the train stops at S889's
rear for Rightward movements. Rule confirmed on real data.
(Note: a script scan of all `S…E` adjacencies in Würzburg found that the adjacent signal's own
first step never ends at that E — every such E serves routes from the *other* side instead.
So "E sits beside its signal S" is the naming/placement convention, not proof that S's own
walk ends there. Also: E type and the adjacent S's type are opposite in Würzburg — S889 is
type L while E889I is type R — matching the opposite-direction acceptance rule in §2.)

C — `SC329,T935AT,E339II` (:35). E339II type L → direction Right → accepts only Left walks;
a Right walk passing it continues to T339AT — matches the "E works for one travel direction
only" rule.

D — minimal-example countercheck (confirmed by prediction): `T100AT,TSPAWN_WEST,S100`,
`S100,T100AT,E100`, `E100,S100,DESPAWN` (MinimalLayoutTest/routenetwork.txt). S100 type R
walks Right; its first step reaches E100; E100 type L → direction Right → **rejects** the
Right walk → **0 routes**. This matches the observed `Routes: 0` in the game's Sim Data
export and is the failure mode the loop example must avoid.

## 4b. Signals are not route ends in normal mode; DESPAWN/BUFFER/DERAIL

In the normal route walk (`RecursiveNext`, :144835-144852) hitting an `S` item does **not** end
the walk (except when the walk returns to its own start signal, :144844). A route therefore
needs an explicit `E` item of the accepting type wherever it is meant to stop — placing only a
signal at the target gives 0 routes. In super-route mode
(`RecursiveNextDefinedFinish`, :144961-964) a same-direction governing signal does end the
walk (unless `AllowCoupledThrough`).
Würzburg follows exactly this: every main signal has a same-numbered `E` placed beside it on
the network (e.g. `S889,E889I,…` :470, `S957,T955AT,E957` :228, `S840,T846BT,E840II` :463,
`E469II,BUFFER,T469AT` :245).

**Boundary tokens.** Line ends are tracks named `TSPAWN_…` whose far side is the literal
`DESPAWN` (e.g. `TSPAWN_ROTTENDORF_2,DESPAWN,S24G` :22). `DESPAWN`, `BUFFER` and `DERAIL`
are dead-end tokens: route/occupancy walks that land on them terminate without producing a
route (:20499-20502, :20649, :20799, :24107, :28689). Spawning is looked up by name via
`FindSpawnTrack("S"+signal.Description, Consist.Opposite(signal.SignalDirection))` (:92921);
the literal token `SPAWN` is not used in rows — spawn tracks are the `TSPAWN_…` items
themselves. (Tag: token behaviour confirmed from code; in-game route handling of `DESPAWN`
untested.)

## 5. Loop-example checklist

- [ ] Every T/S/E/W id in routenetwork.txt resolves to infrastructure.xml (:144840/:144858).
- [ ] T/S/E rows exactly 3 fields; W rows exactly 5: `W,NeLN,NeRN,NeLR,NeRR` (:144161).
- [ ] Each S's `<type>` gives the intended start direction; each E's `<type>` equals the
      direction of routes that must terminate there (R-type ends Right routes, L-type ends
      Left routes).
- [ ] Following NeL/NeR/SwitchNext from each start signal with intended positions reaches a
      matching E (or governing signal), never DERAIL/BUFFER or an undefined node.
- [ ] Facing switches offer both N and R route variants; trailing ones record the entry-side
      position via GetSwitchPosition.
- [ ] No accidental closed loop without a defined exit (matching E, or AllowCoupledThrough);
      use via buttons to split routes.
- [ ] Direct S↔E / S↔W adjacency is legal; missing T rows are fine.
