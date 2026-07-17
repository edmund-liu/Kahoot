# ⚡ QuizBlast

A fast, colorful quiz game inspired by classroom quiz platforms like Kahoot — built to make learning fun. Answer quickly to earn more points, build streaks for bonuses, and climb the local leaderboard.

Zero dependencies. Pure HTML, CSS, and vanilla JavaScript.

## 🚀 Play it

Just open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## 🎮 How it works

- **Pick a quiz** — 5 built-in learning quizzes (General Knowledge, Math Sprint, Science Lab, World Explorer, Code Cadet), each with fun facts revealed after every question.
- **Race the clock** — every question has a countdown. Correct answers earn 500–1,000 points depending on how fast you answer.
- **Build streaks** — consecutive correct answers add a bonus of +100 per streak level (capped at +500). One wrong answer resets it.
- **Learn from mistakes** — every reveal shows the correct answer plus a short explanatory fact.
- **High scores** — the top 5 scores per quiz are saved in your browser (localStorage).
- **Make your own** — the Quiz Builder lets you create custom quizzes on any subject (2–4 answers per question). They're saved locally and appear alongside the built-in ones.

## ⌨️ Controls

| Key | Action |
| --- | --- |
| `1`–`4` | Choose an answer |
| `Enter` | Next question (on the reveal screen) / start game (in the lobby) |

## 🗂 Project structure

```
index.html   — all screens (home, quiz select, lobby, game, results, scores, builder)
styles.css   — theme, layout, animations
quizzes.js   — built-in quiz content
app.js       — game engine: timer, scoring, streaks, sounds, confetti, builder, storage
```

## ✨ Details

- Sound effects are generated with the Web Audio API — no audio files needed.
- Confetti on good results is drawn on a `<canvas>`.
- Question order is shuffled on every play, so replays stay fresh.
- Fully responsive — works on phones (answers stack into a single column).
