# Golf Keeper

<img src="icons/icon-192.png" alt="Fairway app icon" width="96" />

Golf Keeper is a golf scorekeeping app that runs in your web browser. Tap once per stroke as you play, and it keeps your score, saves your rounds, and estimates your handicap. In the app itself, it goes by the name **Fairway**.

### [▶ Open Golf Keeper in your browser](https://86m95d9b42-bot.github.io/Golf-Keeper/)

There is no account to create and nothing to install.

## Features

- **Stroke counting:** large buttons for adding a stroke and finishing a hole, with undo for mistakes.
- **Scorecard:** a strip across the top shows every hole, color-coded by result (birdie, par, bogey and so on).
- **Par for each hole:** choose par 3, 4 or 5 as you play, and correct it later if needed.
- **Saved courses:** the app remembers each named course and its pars for your next visit.
- **Round history:** look back at the total, score against par, and hole-by-hole results of past rounds.
- **Handicap estimate:** calculated from your recent rounds.
- **Offline use:** after the first visit, the app also works without a connection.

## How to use it

1. Tap **New Game**, then enter a course name or pick a saved course.
2. Select the par for the hole.
3. Tap **+ Stroke** for each shot, including the one that goes in.
4. Tap **In The Hole** to move to the next hole.
5. The round ends and saves automatically after 18 holes. To stop sooner, tap **End round**.

To fix the par on a completed hole, tap that hole on the scorecard, in the round summary, or in a past round.

> **Note:** A round is saved only when it ends. Reloading or closing the page mid-round loses that round.

## Add it to your phone

Open the [app](https://86m95d9b42-bot.github.io/Golf-Keeper/) on your phone, then:

- **iPhone or iPad (Safari):** tap Share, then **Add to Home Screen**.
- **Android (Chrome):** open the menu, then tap **Add to Home screen** or **Install app**.

## About the handicap

The handicap is an estimate, not an official USGA handicap, because it does not use course rating or slope. It averages your best scores against par from your 20 most recent rounds of at least 9 holes, scales shorter rounds to 18 holes, and multiplies the result by 0.96. A plus sign means over par.

## Your data

Rounds and courses are stored only in the browser you use. They do not sync between devices, and clearing the site's browser data deletes them.

## Run it locally

The app is plain HTML, CSS and JavaScript, with no build step or dependencies.

```sh
git clone https://github.com/86m95d9b42-bot/Golf-Keeper.git
cd Golf-Keeper
python3 -m http.server 8000
```

Then open <http://localhost:8000>.
