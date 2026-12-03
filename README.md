# p(doom) Tactics

An isometric, real-time stealth game about three people trying to stop a runaway AI. A security robot is watching the only door into the lab. Eliezer can lure it away with a paperclip. Daniel can forecast the next six seconds and slip through when it turns. Jensen can walk up and offer it a driver update.

**[Play the four-mission campaign in your browser](https://pdoom.cc/)** · [Watch the gameplay trailer](https://pdoom.cc/trailer/pdoom-tactics-trailer.mp4)

<p align="center"><img src="assets/ui/title_bg.jpg" width="660" alt="Game title art showing a lone figure looking across the water at an illuminated computing complex"></p>

The first three missions give each character a job of his own. Eliezer steals the Spec from an OpenBrain annex. Daniel trips three breakers at a datacenter in the pines. Jensen follows a cooling channel into an old aluminium works to find out whose chips are drawing all that power. Each has his own *p(doom)*, the odds he gives humanity of meeting its end. Every alarm adds another nine to Eliezer’s 99%. Jensen’s stays at zero.

At the port, all three are on the map at once. Leave Daniel opening the service gates, switch to Eliezer to cut the training feed, then get Jensen to the boat with three cases of GPUs. The export officials will wave him past empty-handed. On the return trip, watch where the pair stop and which way they turn before stepping onto the footbridge.

![The port mission in play. Two export officials patrol the waterfront road while Jensen approaches with a GPU case.](docs/concepts/port-inspection-patrol-playtest.jpg)

The campaign is an affectionate parody inspired by *AI 2027*, *Situational Awareness*, and *AI 2040: Plan A*.

## Play or build a mission

Click to move or interact, press **Space** to crouch, and use **A / S / D / F** for the selected character’s skills. **F5** saves and **F8** reloads. Progress and quicksaves stay in your browser. The [level editor](https://pdoom.cc/editor.html) lets you paint a map, lay out patrols, and play it with the same rules as the campaign.

To run the version behind the live campaign locally, use Node.js and the campaign branch.

```sh
git clone --branch field-notes-voice-trailer https://github.com/ibercovich/pdoom-tactics-game.git
cd pdoom-tactics-game
npm run dev
```

Open [localhost:5180](http://localhost:5180/). The [player and developer guide](docs/game-guide.md) covers this branch’s missions, controls, editor, and test tools.
