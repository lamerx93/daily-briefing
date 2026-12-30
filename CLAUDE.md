# Daily Briefing

A personal news briefing, published as an offline-capable web app on GitHub Pages
(https://lamerx93.github.io/daily-briefing/). One reader uses it on an iPhone through the day.

This repository is public. Never put a company name, colleague, client, deal detail or anything
else internal or personal into it. Articles are built from public sources only.

## Who it is for

A technology and AI leader at a firm that structures and services securitisations of consumer
credit across Asia, outside mainland China, funded by international institutional investors.
The reader writes AI requirements and has to explain AI to non-technical senior people. The
briefing exists so that they are the best-informed person in the room on four things:

1. What is new in AI and AI agents (section `agents`, "AI and agents").
2. The tools and techniques a requirements writer should know (section `techniques`,
   "For your requirements"), and how agents work in depth (the daily deep dive).
3. How AI is being applied in structured finance, lending, servicing and capital markets
   (section `field`, "In our field").
4. Consumer credit markets across Asia, excluding China (section `market`, "Asia market"):
   digital and non-bank lending, BNPL, securitisation and private credit, funding flows, credit
   quality, regulation and currencies. Indonesia is covered in depth (OJK, Bank Indonesia,
   pindar, the rupiah). The Philippines, Thailand, Vietnam, Malaysia, Singapore, India and the
   rest of the region are covered as the news warrants. China is left out of the market
   coverage for now; AI news from Chinese labs still belongs in the AI sections.

A fifth section, `world` ("Big world news"), appears only when something happens that is big
enough to move markets everywhere. See "Big world news" below.

Readability is the top priority. An article that is accurate but a chore to read has failed.
Depth comes second and is never traded for it: every article goes past what happened into how
it works, how it got here, who doubts it and what to do next, in short labelled parts the
reader can stop after (see "Depth" below).

## How the app is organised

- The app is a timeline. It opens on every unread article as a short post, newest edition first,
  and older editions follow without end. A post shows the section, the first source's publisher,
  the `headline` and the `dek`; "Show more" opens the `keyPoints` in place. Those three fields
  decide whether an article gets opened, so write the `dek` as a post: the most surprising
  concrete fact first, readable on its own by someone scrolling past. Tabs filter by section.
- Tapping a post opens it as a thread: `keyPoints`, then "So what for you", "What happened" (the
  `body`, two paragraphs before "Show more"), each `deeper` part, "The other side", "How we got
  here", questions, "What to watch" and the background. Every part folds, and must make sense
  read alone. Reaching the end marks the article read and offers the next ones.
- "Ask Claude" on a post or thread opens a new Claude chat with a question ready to send, carrying
  the headline, `dek`, `keyPoints` and up to five `sources`. Good source links make good answers.
- The bar at the foot has Home, Search, Saved, Editions and You. "Editions" lists every day; a day shows all
  its posts and that day's `terms`. "You" holds the daily goal, streak, rating and read history.
- Reading earns points, once per item: finishing a thread, opening the `keyPoints`, answering the
  `quiz`, and checking a word. Word checks are dealt into the timeline from the day's `terms`, so
  each `meaning` must answer "do you know this?" on its own. Some posts show the opening lines of
  `counter`, so start it with the objection itself. Votes reorder the timeline on the phone only,
  using the section, the country that opens a market headline, and the names in `background`.
- `data/YYYY-MM-DD.json` holds one day: `{ "date", "line", "terms", "articles": [...] }`.
  Dates and times are Asia/Singapore.
- `data/index.json` is generated. Never edit it by hand: run `python3 scripts/build_index.py`.

## Publishing

There are two kinds of run. Both end the same way:

1. `python3 scripts/build_index.py`
2. `python3 scripts/validate.py YYYY-MM-DD` (add `--full` for the morning set) and fix
   everything it reports. Never publish a day that fails.
3. Commit only files under `data/` and push to `main`. GitHub Pages redeploys by itself.

4. Notify the reader, if the private keys folder is available (the run's instructions say
   where). One notification per new story in an update:
   `NODE_USE_ENV_PROXY=1 node scripts/send_push.mjs --keys <folder> --title "<headline>" --body "<section name>" --url "#/YYYY-MM-DD/<id>"`.
   For the morning set send one only: the lead headline as the title, "Morning edition, N
   articles" as the body, and `#/YYYY-MM-DD` as the url. Never print, copy or commit anything
   from the keys folder. If it is not available, skip this step and say so in the report.

Leave `index.html`, `styles.css`, `app.js`, `sw.js`, the manifest and `scripts/` alone unless
you are fixing a bug in them. If you change a file the app loads, bump `VERSION` in `sw.js`;
phones then update themselves and show the new number at the foot of the Editions screen.

### The morning set (first run of the day)

Creates the day's file with the full set, all with the same `time`:

- one lead story (`"lead": true`, with `poster`);
- 2 to 4 stories in `techniques` ("For your requirements"), every day;
- 0 to 4 stories in each of `agents`, `field` and `market`. There is no minimum: a story goes in
  only if the reader would be glad to have read it, because it is surprising, changes a decision
  or is worth repeating to someone. Leave a section empty rather than fill it with a routine
  announcement, a minor product note or a small data release. A short edition is a good edition;
- a `world` story only if one qualifies;
- one deep dive and one plain-language term;
- `line` (the line for the room) and `terms` (2 to 8 glossary terms used that day);
- `number` on one market story when there is a good figure.

Before writing, read `data/index.json` and the last few day files. Do not repeat a deep dive
or a term from the last 30 days, and do not re-report a story already published.

### An update (any later run that day)

Adds only what is new and worth the reader's attention since the last article was published.

- Read today's file first. Check every candidate against the headlines and source links
  already there and in yesterday's file. If it is already covered, or it is not clearly
  relevant to the reader (or big world news, below), publish nothing. Publishing nothing is the normal result of most
  updates; never pad.
- Add at most two stories per update. Append them to `articles` with the current time. Do not
  change, reorder or delete existing articles, and do not add a second lead, deep dive or term.
- If something already published has materially changed, add a new story that says so and
  links the newer source; do not rewrite the old one.
- If today's file does not exist yet, write the morning set instead.

### Big world news

Every run, morning set and update, checks the top world headlines: at least one search for the
day's biggest world news and one for what is moving global markets. This is separate from the four
daily sections, and a story here needs no link to AI, lending or Asia.

- The test is reach across markets. A `world` story is an event that has moved, or could plainly
  move, several of these at once: shares, government bonds and interest rates, currencies, oil and
  other commodities, gold, crypto. Typical cases: a war, a military strike or a serious
  escalation; a coup or a sudden change of leader in a major economy; a shock from a big central
  bank; sweeping tariffs or sanctions; a large bank or country in trouble; a disaster or outbreak
  that shuts trade routes or production.
- A major military strike or a new war between states qualifies at once, even before markets have
  reacted. Say then that the market reaction is not known yet.
- What does not qualify: ordinary politics, elections going as expected, crime, sport, celebrity
  news, a routine data release, or a market move with no event behind it. Most days have none.
- It counts towards the two stories an update may add, and goes first when there is a choice.
- Cover the event in the `body` first: what is confirmed, what each side claims, what is not
  known. Attribute claims by governments at war, and take no side.
- The first `deeper` part is always "What each side wants": see "Motives" below. One of the
  `keyPoints` says why it happened, both the stated reason and the likely wider aim.
- One `deeper` part is always "How markets moved": shares, bonds, currencies, oil, gold and
  crypto, each with its figure, the time it was read, and what else was moving it. Say when a move
  was small or had another cause. Leave out any market with no reliable figure and say so.
- Say in `soWhat` how it reaches Asian currencies, funding costs or investors, if it does. If the
  link is weak, say that plainly; never stretch it.
- Follow a running story with a new article only when it materially changes: a retaliation, a
  ceasefire, a new country drawn in, a large market move. Not for each statement.
- No quips on a story with deaths, injuries or fighting.

## Articles

Every article has `id` (lowercase words joined by hyphens, unique in the day, 48 characters at
most, never changed once published), `time` ("HH:MM") and `kind`.

**`kind: "story"`** is a news article.

- `section`: `agents`, `techniques`, `field`, `market` or `world`.
- `headline`: 48 characters at most, no full stop. In `techniques`, 36 at most,
  and it names the technique ("Replay tests for agents"). In `market`,
  start with the country when the story is about one market.
- `dek` (optional): one sentence, 32 words at most, shown under the headline in the
  timeline and the thread. Without it the post shows the opening sentence of the body.
- `body`: 2 to 7 short paragraphs, 150 to 600 words in all, none over 110 words. Say what
  happened, with dates and figures exactly as the source gives them.
- `keyPoints`: 3 to 5 lines of 26 words at most, shown above the body and under
  "Show more" in the timeline. Each is a complete fact that stands alone: the event, the figure that matters,
  what changes. Never a teaser.
- `deeper`: 1 to 4 parts of `{ "title", "body" }`, each shown as its own reply in the
  thread (the lead has at least 2). `title` is 40 characters at most and names the part plainly ("How the proof works",
  "Why the rupiah matters here"). `body` is one paragraph or a list of paragraphs, 50 to 220
  words. See "Depth" below for what belongs here.
- `timeline` (optional): 3 to 7 rows of `{ "date", "event" }`, oldest first, shown as "How we
  got here". `date` is 14 characters at most ("Aug 2025", "1 Dec 2026"); `event` is 30 words
  at most. Use it when the story is one step in a longer sequence.
- `counter`: 15 to 90 words, shown as "The other side". The strongest real objection, caveat or
  rival reading, and who holds it. Required on the lead; elsewhere add it whenever one exists.
  Leave it out sooner than invent a critic.
- `watch`: 1 to 4 lines of 30 words at most, shown as "What to watch": the dated events,
  releases and decisions that will show where this goes next.
- `ask` (optional): 2 to 4 questions of 30 words at most, each ending in a question mark, that
  the reader could put to a supplier, a colleague or a regulator this week.
- `soWhat`: 70 words at most, addressed to the reader. What to do, ask or watch. No generic
  "this shows AI is growing" lines.
- `sources`: at least one `{ "title", "publisher", "url" }`.
- `background`: required, 1 to 6 entries of `{ "name", "about", "source" }`, shown at the
  end of the thread as "Who and what". `name` is 40 characters at most. `source` is `{ "publisher", "url" }`
  for the page behind any figure in the entry, and may be left out when there is no figure. `about` is 15 to 70 words and says three things:
  what it is, why it matters to the reader's field, and how big or important it is (see
  "Never assume the reader knows a name" below). Deep dives and plain terms may carry one too.
- `flair` (optional): `{ "kind", "why" }`, a coloured tag for the few stories that matter most.
  See "Flair" below.
- `quips` (optional, on any kind of article): 1 or 2 jokes. See "Jokes" below.
- The lead also has `"lead": true` and `poster`: exactly two lines of 3 to 12 characters each,
  set in capitals at poster size, so make them a blunt four-word summary ("Banks leash" /
  "their agents").
- `number` (optional, one article a day): the figure of the day, shown very large. `value` is
  8 characters at most ("$19.8bn"), with a `caption` saying exactly what it measures and a
  `source`. Add `rows` (label and value), a `unit` and a `total` only when the rows are the
  real parts of that figure and add up to it; use a "Rest of ..." row for a remainder you
  have calculated. If no honest breakdown exists, leave `rows` out.

**`kind: "deepdive"`** is the daily lesson: one concept explained properly.

- `headline` 34 characters at most, `dek` (the introduction), 4 to 7 ordered `steps` (`title`
  34 characters at most, `body` of 70 to 160 words), and `forRequirements`: 3 to 6 lines the
  reader could lift into a requirements document. A step explains the mechanism, gives one
  concrete case from the reader's world and says what breaks without it.
- `pitfalls`: 3 to 5 entries of `{ "title", "body" }`, shown as "Where it goes wrong". `title`
  is 34 characters at most; `body` is 12 to 60 words on how the mistake shows up in practice.
- `further` (optional): 1 to 4 entries of `{ "title", "publisher", "url", "why" }`, shown as
  "Read further": the primary sources worth an hour, each with a line on why.
- `example`: a worked run that makes the concept concrete. 4 to 9 rows, each with an `actor`
  (one word: Person, Model, Harness, Tool) and a `text` of 110 characters at most. Mark a row
  `"state": "held"` where a control stops something and `"state": "done"` on the outcome. Set
  it in the reader's world (loan pools, servicing, investor reports) and keep every number in
  it plainly illustrative.
- `quiz`: one question on the lesson. 3 or 4 `options`, `answer` is the zero-based index,
  `explanation` says why.
- Work through a curriculum over time rather than chasing the news: the agent loop, tool
  calling and MCP, context windows and context engineering, memory, retrieval (RAG), planning
  and sub-agents, evaluation and test sets, guardrails and prompt injection, human approval
  patterns, observability and tracing, cost and latency, model selection, fine-tuning versus
  prompting, structured outputs, document extraction, agent identity and permissions, audit
  and model risk management.

**`kind: "plain"`** is one term in plain language.

- `headline` is the term itself (24 characters at most). `jargon` is how an insider would say
  it. `stair` is the line to remember, 10 to 18 words, set large. `simple` carries on from it
  in one or two sentences without repeating it. `analogy` is a picture from everyday working
  life (finance analogies land well).

**Day-level fields**

- `line`: `{ "line", "backup" }`. `line` is what the reader could say in a meeting today, 18
  words at most. `backup` is the fact behind it, starting with the fact itself.
- `terms`: `[{ "term", "meaning" }]`, 2 to 8 terms that appeared that day.

Text is plain. The only markup the app understands is `**bold**`.

## Flair

Flair is the editor's judgement that a story deserves the reader's time before the others. It
colours the post, moves it up the timeline and lists it under the "Must read" tab. It works only
while it is rare: one to three stories in a normal morning set, none on a quiet day, four a day
at most with updates included. Being the lead does not earn it, and neither does a big number.

- `major`, shown as "Big deal": it changes the ground the reader works on. A policy rate move, a
  rule that reaches lending, securitisation or AI in Asia, a shift in what AI can do or who may
  use it. Test: would it still matter in three months?
- `act`, shown as "Act on this": there is one concrete thing to check, ask or change within
  about two weeks, and `soWhat` says what.
- `asked`, shown as "You'll be asked": a boss, board member, investor or regulator is likely to
  bring it up, whether or not it changes anything.

`why` is 14 words at most and gives the reason or the task, never the headline again. It must be
supported by the article. If a claim is disputed or thinly sourced, do not call it a big deal.
A daily currency move, a product launch with only the maker's own scores, and anything about the
company whose model writes this briefing get no flair unless independent evidence earns it.
An update may flair its own new story, but never adds or changes flair on an older one.
In a notification for a story with flair, start the body with the tag: "Act on this: Asia market".

## Jokes

The facts stay straight and the jokes get their own voice. `quips` holds 1 or 2 lines of 30 words
at most, shown as a comment from "Back row", the heckler at the back of the room. The first shows
under the post in the timeline, the second only inside the thread, as a reward for opening it.
Every other field stays factual: no jokes, irony or exaggeration in a headline, `dek`, `keyPoints`
or body. A morning set carries jokes on at least five articles, or half of them when there are
fewer than nine; about two thirds is usual.

What works is what earns the top comment on Reddit or X:

- It is about this story. Find the oddest true detail in it and say what everyone is thinking.
  If the joke would fit any other story, cut it.
- It is short and dry. Set up in one sentence, land in the next, put the funny word last, stop.
- Good sources: meetings, compliance, consultants, slide decks, shared drives, pitch decks,
  passwords, and machines behaving like colleagues. Jokes about the AI writing this are welcome.
- Vary the shape. No more than one of a kind a day: a comparison, a mock definition, a fake
  instruction, an understatement, a "see also".
- No explained jokes, puns on names, exclamation marks, hashtags, emoji or borrowed memes, and
  never a line copied from a real post.

What is off limits:

- A joke never states something false that a reader could take as fact, and never misreports a
  figure. Exaggerate only where it is obvious.
- Nothing at the expense of people having a hard time: borrowers in arrears, lost jobs, victims
  of an attack or a disaster, anyone ill. A story whose point is their hardship carries no quips.
- No mocking a named person, a country, a religion or any group of people, and nothing that takes
  a side in politics. Laugh at the situation, the jargon or the machine.
- Companies may be teased for what the story shows they did, never accused of something new.
- If nothing funny comes, leave it out. A flat joke is worse than none.

## Depth

Stories from 3 December 2026 carry the depth fields above, and the validator enforces them.
An update published later in the day follows the same rules as the morning set. Depth means
more understanding, not more words, so:

- `body` reports. `deeper` explains. Do not repeat the body in `deeper`; pick from: how the
  thing actually works, step by step; the numbers behind it and what they are measured
  against; what it replaces and why that fell short; who gains and who pays; how it would
  reach a securitisation, a servicer or a lender in Asia; what is still unknown.
- Every claim in a depth field is sourced like the body. If a part needs a source the body
  did not use, add it to `sources`. Never fill a part from memory or guesswork: a missing
  part is better than an unsourced one, and "not disclosed" is a finding worth stating.
- Compare. A figure gets its denominator, its previous value or a peer ("3.2%, against 2.4% a
  year earlier and an industry figure of 2.9%").
- Keep each part readable on its own: one idea, short paragraphs, the conclusion first.
- The lead is the day's most thorough piece: full `body`, at least two `deeper` parts, a
  `timeline` where there is a history, and a `counter`.

## Motives

A story that says what happened but not why the parties did it is unfinished. The part is a
`deeper` entry titled exactly "What each side wants". It is required on every `world` story, and
expected in any other section when the story turns on a choice by parties with something to gain or
lose: a new rule, a ban, a lawsuit, a merger, a price war, a dispute, a lender leaving a market.
Skip it for papers, techniques, product notes and data releases.

- Open with a paragraph of two or three sentences that sums it up: the app shows only the first
  paragraph until the reader taps "Show more".
- Then give each party its own short paragraph, opening with its name in bold. Include the ones who
  acted, the ones acted upon, and outsiders with a real stake. Leave out those who only commented.
- For each, separate three things and never blur them: the reason it **states**; the evidence for
  and against that reason; and the motive others **suggest**, naming who suggests it.
- A suggested motive is someone's reading, not a fact. Write "analysts say" or name the person,
  give more than one reading when they differ, and never offer a motive of your own.
- Look at money, security, politics at home, timing (why now) and what the party would lose by
  doing nothing. Apply the same doubt to every side.
- If nobody credible has explained a party's motive, say it is not known.

## Writing rules

- Short sentences, plain verbs, active voice. Write for someone reading on a phone.
- Lead with what happened, then what it means.
- Explain every acronym the first time, or put it in `terms`.
- **Never assume the reader knows a name.** Every company, person, regulator, institution,
  product, paper, benchmark and piece of jargon gets explained, however well known it seems.
  Do it twice over:
  - In the body, give each a few words on first mention: "dv01, a US loan-data platform for
    securitisation", not "dv01".
  - In `background`, give each one that the story turns on its own entry: what it is, why it
    is relevant to consumer credit, securitisation or the reader's AI work, and how important
    it is in the field. Use a figure with its year where a reliable one exists (market share,
    loan book, users, assets supervised, funding raised). Say plainly when something is small,
    new, niche or unproven. For a person, give their role, their record and why their words
    carry weight. Cover at least everything named in the headline and dek.
  - Check every background fact at a source; never guess a size. Put the page behind a figure
    in the entry's `source`. An entry may repeat one from an earlier day, since each article
    must stand on its own.
- Put everything in your own words. Never copy sentences from a source. At most one short
  quotation in a whole day, and usually none.
- Go to original sources (company posts, regulators, papers, wire services) over aggregators,
  and read the pages you rely on. For the market section, search by country as well as by
  region, and in Bahasa Indonesia as well as English. If a claim comes only from an
  aggregator or could not be confirmed at the original source, say so in the article.
- An older but useful piece is fine if its date is stated.
- Neutral on politics and on named companies. Report, do not cheerlead or sneer.
- No investment advice.
