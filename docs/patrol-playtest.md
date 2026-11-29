# Patrol playtests

The four reviewed patrols are now the campaign defaults. Each uses the original mission’s geometry, team, objectives, equipment, and random seed. New games use the reviewed encounters. Continue opens a quicksave from the previous release on its original map. The isolated lab below reproduces the patrol comparisons.

## How the trials worked

Three GPT-6.1 Terra testers used the game's text play interface with separate save slots. They had the map, the briefing, field notes and normal player orders. They could pause between orders, save and retry. They had no level files or walkthroughs. Two testers independently played each final mission. Additional testers were assigned a specific approach where normal play could bypass the encounter. Times and alarms below are from the completed save, so a reloaded death or alarm is excluded. These trials establish that the alternatives can be beaten. Human reaction time and the legibility of sprites at normal zoom need a separate browser test.

| Final alternative | Completed Terra saves, seconds (alarms) | Zero-alarm scripted replay |
|---|---|---:|
| Stumbling Agents | 66.8 (0), 80.7 (1), 104.7 (0, road scout left powered) | 90.1 s |
| Racing to the Trillion-Dollar Cluster | 78.4 (1), 107.0 (0), 123.0 (0, north cut) | 116.7 s |
| Covert AI Projects | 81.2 (0), 133.4 (0, west Enforcer left hostile), 134.0 (0) | 160.6 s |
| China Steals Agent-2 | 436.6 (1), 460.8 (2, low footbridge assigned) | 467.3 s |

All eleven saved wins were loaded back into the rebuilt alternatives and checked against their mission fingerprints and required objectives. Both final port runs loaded all three cases. A twelfth Terra session played the shorter pilot patrol, recorded below. The campaign regression suite passed all 116 tests.

## What changed in each mission

**1 · Stumbling Agents.** The road scout walks two tiles into the parking area at its east end and looks west for three seconds before returning. A tester following the road scout crossed at x23 while it inspected the far end, 10.5 tiles away. Eliezer finished without switching off or distracting that scout, and without an alarm. Distance helped as much as the turn itself. A second tester used the breaker and unplugged three machines, leaving three exposed bodies undiscovered. A third recovered from a road alarm with EMPs. **Next experiment.** give the surviving car-park scout an occasional view of the gate approach. Test whether hiding a body pays off while the first unplug still teaches the skill safely.

**2 · Racing to the Trillion-Dollar Cluster.** The north camera moved two tiles west on the hall wall and now aims southeast across the cut. A tester assigned to the north approach crossed with Forecast, Race and Slowdown. Forecast named the lane scout as the immediate threat. Another tester used the west gate and tripped all three breakers unseen. At the north cut's centre, the longest continuous interval clear of the camera for a crouched character grew from **2.0 to 4.4 seconds** in a two-minute undisturbed sample. **Next experiment.** mark the cut with a distinctive fence end visible from the service lane. Forecast can then answer “when do I cross?” once the player knows where the opening is.

**3 · Covert AI Projects.** The west-door Enforcer now steps outside, turns south along the wall and pauses. At the east end of the walkway, the Enforcer and scout simultaneously covered a standing character in **9.7%** of samples on the original map and **2.8%** on the variant. The first two testers took different routes. One Jensen updated the Enforcer and followed it through the west door. The other took the badge, used the gatehouse and entered from the south. That tester got “no way” when trying to use a rack before explicitly opening the badge door. The third tester saw the Enforcer turn south, missed the closing door, and got spotted trying again on its return. Jensen finished by the south route with the Enforcer still hostile. Treat the west-door turn as a readable warning. Slipping through behind a hostile machine was unproven in these trials. **Next experiment.** identify the closed door in the feedback for an unreachable rack. Both entrances earned their place.

**4 · China Steals Agent-2.** The quay official moved to the west approach to the freight footbridge and gained a partner. They walk south one tile apart, split to inspect opposite sides of the road, and head north. The first draft brought them back too quickly. Extending the route five tiles north and giving them five seconds at the car park opened time for a loaded Jensen to cross. In two undisturbed minutes they walked together in 66% of samples, one tile apart on the road and five tiles apart at the widest point of the split. Their headings differ during the northern stop. These are matched individual routes. A distraction can pull one official off schedule.

Both final Terra runs delivered the dispatch case past this patrol. One tester crossed when both officials were walking north. The other was arrested on an immediate crossing; waiting close to the bridge also left Jensen exposed. Retreating to (22, 66), waiting seven seconds in that run, then walking behind both officials worked. Both finished with all six objectives and three cases aboard.

![Jensen approaches from the left with a case while the two inspectors walk back toward the car park.](concepts/port-inspection-patrol-playtest.jpg)

### Matched cargo crossings

For each build, the existing squad walkthrough earned the dispatch case and reached the same waiting point at (20.5, 73.5). From that build's own checkpoint, Jensen tried the same walking route across the footbridge at **128 departure times**, every quarter-second from 0 through 31.75 seconds. A clean crossing means reaching the far bank with the case and no alarm. This measures a player's timing choices on one approach.

| Port build | Clean crossings | What the test showed |
|---|---:|---|
| Original waterfront official | 128/128 | This stretch of road can be walked at any sampled departure time. |
| First inspection pair | 0/128 | The usual return route was punishing. A Terra tester still won this build in 380.1 s by carrying the dispatch case over the central bridge. |
| One inspector on the longer route | 52/128 | Relocating one inspector supplied most of the timing decision. |
| Two inspectors on the longer route | 46/128 | One continuous band of clean departures ran from 20.75 through 28.50 seconds after the checkpoint. |

**Next experiment.** preview the carrying route before Jensen leaves the freight bay. A tester clicked a destination west of the bay and was routed through its south door into an official's cone. Explicitly opening the trench door solved it. Preserve the central bridge as a legitimate alternative when the squad has already cleared it.

## Reproduce locally

```sh
node tools/patrol-lab.mjs pair
node .play/patrol-review/pair/server.mjs --port=5191
```

The lab lives in the ignored `.play/patrol-review/` directory. Its own server port keeps browser saves separate. To repeat the matched comparison, also build the `original`, `pilot` and `solo` conditions with the same tool and run `node tools/patrol-crossing.mjs`. Each lab includes the normal `tools/play.mjs` and `tools/sim.mjs` entry points. The mission 2 scripted control starts two seconds later to account for the new camera phase.
