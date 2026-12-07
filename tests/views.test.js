import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderApp } from "../scripts/render-views.mjs";
import { emptyProgress, statusFor } from "../src/progress.js";
const catalog = JSON.parse(
  readFileSync(new URL("../data/algorithms.json", import.meta.url)),
);
function context() {
  const progress = emptyProgress();
  progress.selected.push("pll-T");
  const byId = new Map(catalog.map((c) => [c.id, c]));
  return {
    state: {
      progress,
      preferences: { pllArrows: true, randomLastLayer: true },
      view: "home",
      learningPage: "study",
      section: "PLL",
      query: "",
      group: "all",
    },
    catalog,
    byId,
    variant: (c) => c.preferredVariant,
    selected: () => progress.selected.map((id) => byId.get(id)),
    status: (c) => statusFor(progress, c.id, c.preferredVariant),
  };
}
test("hidden practice offers known review independently of the learning set", () => {
  const ctx = context();
  ctx.state.progress.selected = [];
  ctx.state.progress.known = {
    "pll-T": [ctx.byId.get("pll-T").preferredVariant],
  };
  ctx.state.practiceOptions = { source: "known", section: "PLL" };
  const html = renderApp(ctx);
  assert.match(html, /aria-label="Practice cases"/);
  assert.match(html, /aria-label="Practice section"/);
  assert.match(html, /1 case available/);
  const start = html.match(/<button\b[^>]*data-action="start"[^>]*>/)[0];
  assert.doesNotMatch(start, /disabled/);
  ctx.state.practiceOptions = { source: "known", section: "OLL" };
  const empty = renderApp(ctx);
  assert.match(
    empty.match(/<button\b[^>]*data-action="start"[^>]*>/)[0],
    /disabled/,
  );
});

test("hidden practice exposes its own method and pool independently of course browsing", () => {
  const ctx = context();
  ctx.state.progress.selected = ["oll-5", "oll-27"];
  ctx.state.method = "full";
  ctx.state.practiceOptions = {
    source: "learning",
    section: "OLL",
    method: "two-look",
  };
  const twoLook = renderApp(ctx);
  assert.match(twoLook, /aria-label="Practice method"/);
  assert.match(twoLook, /1 case available/);
  ctx.state.method = "two-look";
  ctx.state.practiceOptions.method = "full";
  assert.match(renderApp(ctx), /2 cases available/);
});

test("known review hides relearning and case identity until reveal", () => {
  const ctx = context();
  ctx.state.view = "practice";
  ctx.state.session = {
    caseId: "pll-T",
    variant: ctx.byId.get("pll-T").preferredVariant,
    mode: "recognition",
    stage: "setup",
    setup: "R U R'",
    completed: 0,
    pool: ["pll-T"],
    source: "known",
    section: "PLL",
  };
  for (const setupHidden of [false, true]) {
    ctx.state.session.setupHidden = setupHidden;
    const html = renderApp(ctx);
    assert.doesNotMatch(
      html,
      /data-action="relearn"|class="answer-diagram"|T perm/,
    );
    assert.match(html, /Known review/);
  }
  ctx.state.session.stage = "answer";
  assert.match(renderApp(ctx), /data-action="relearn"/);
  ctx.state.session.source = "learning";
  assert.doesNotMatch(renderApp(ctx), /data-action="relearn"/);
});
test("hidden practice offers reveal and help directly with independently hidden setup moves", () => {
  const ctx = context();
  ctx.state.view = "practice";
  ctx.state.session = {
    caseId: "pll-T",
    mode: "recognition",
    stage: "setup",
    setup: "R U R'",
    completed: 0,
  };
  for (const setupHidden of [false, true]) {
    ctx.state.session.setupHidden = setupHidden;
    const html = renderApp(ctx);
    assert.match(html, /data-action="finished"[^>]*>Reveal answer/);
    assert.match(html, /data-action="hint"[^>]*>Need help/);
    assert.doesNotMatch(
      html,
      /data-action="ready"|data-action="rate"|T perm|pll-arrows|case-occurrence|class="algorithm"/,
    );
    const setup = html.match(/<div[^>]*id="practice-setup-moves"[^>]*>/)[0];
    assert.equal(/\bhidden(?:\s|=|>)/.test(setup), setupHidden);
    assert.match(html, new RegExp(`aria-expanded="${!setupHidden}"`));
  }
  ctx.state.session.stage = "answer";
  ctx.state.session.hinted = true;
  const answer = renderApp(ctx);
  assert.match(answer, /T perm/);
  assert.doesNotMatch(
    answer,
    /data-action="finished"|data-action="practice-setup"/,
  );
  for (const result of ["effort", "confident"])
    assert.match(
      answer.match(new RegExp(`<button[^>]*data-result="${result}"[^>]*>`))[0],
      /disabled/,
    );
});

test("library offers direct filtered practice and optional case picking, disabled for empty results", () => {
  const ctx = context();
  ctx.state.view = "library";
  for (const [method, query, count] of [
    ["full", "", 21],
    ["two-look", "", 6],
    ["full", "T perm", 1],
    ["full", "missing case", 0],
  ]) {
    Object.assign(ctx.state, { method, query });
    const html = renderApp(ctx);
    assert.match(html, new RegExp(`Practice shown \\(${count}\\)`));
    assert.match(html, /Choose cases…/);
    for (const action of ["practice-shown", "practice-filtered"]) {
      const button = html.match(
        new RegExp(`<button[^>]*data-action="${action}"[^>]*>`),
      )[0];
      assert.equal(/disabled/.test(button), count === 0);
    }
  }
});
test("revealing a hidden setup retains its exact moves alongside rating shortcuts", () => {
  const ctx = context();
  ctx.state.view = "practice";
  ctx.state.session = {
    caseId: "pll-T",
    mode: "recognition",
    stage: "answer",
    setup: "R U2 R' F2",
    setupHidden: true,
    completed: 0,
  };
  const html = renderApp(ctx);
  const setup = html.match(
    /<div[^>]*aria-label="Setup moves"[^>]*>[^]*?<\/div>/,
  )[0];
  assert.match(setup, /R U2 R' F2/);
  assert.doesNotMatch(setup, /\bhidden(?:\s|=|>)/);
  for (const key of [1, 2, 3])
    assert.match(html, new RegExp(`aria-keyshortcuts="${key}"`));
});
test("empty learning offers explicit starter selection without adding progress", () => {
  const ctx = context();
  ctx.state.progress.selected = [];
  const before = JSON.stringify(ctx.state.progress);
  let html = renderApp(ctx);
  assert.match(html, /Start with a few cases/);
  assert.match(
    html.match(/<button[^>]*data-action="starter-add"[^>]*>/)[0],
    /disabled/,
  );
  ctx.state.starter = { group: "PLL-0", selected: ["pll-Y"] };
  html = renderApp(ctx);
  assert.match(html, /aria-label="Y perm"[^>]*aria-checked="true"/);
  assert.match(
    html,
    /aria-label="PLL · Position corners"[^>]*aria-checked="mixed"/,
  );
  assert.doesNotMatch(
    html.match(/<button[^>]*data-action="starter-add"[^>]*>/)[0],
    /disabled/,
  );
  assert.equal(JSON.stringify(ctx.state.progress), before);
});
test("practice previews show exactly the chosen source, section and method pool", () => {
  const ctx = context();
  ctx.state.progress.known = { "pll-Y": [0], "oll-5": [0] };
  ctx.state.method = "two-look";
  ctx.state.practiceOptions = { source: "known", section: "both" };
  let html = renderApp(ctx);
  const preview = html.match(
    /<details class="practice-preview"[^]*?<\/details>/,
  )[0];
  assert.match(preview, /Preview cases \(1\)/);
  assert.match(preview, /Y perm/);
  assert.doesNotMatch(preview, /OLL 5|T perm/);
  ctx.state.practiceOptions.section = "OLL";
  html = renderApp(ctx);
  assert.doesNotMatch(html, /class="practice-preview"/);
  ctx.state.practiceOptions = { source: "learning", section: "PLL" };
  html = renderApp(ctx);
  assert.match(
    html.match(/<details class="practice-preview"[^]*?<\/details>/)[0],
    /T perm/,
  );
});
test("timer history renders only the requested newest batch without reading older rows", () => {
  const ctx = context();
  ctx.state.view = "timer";
  ctx.state.timer = { status: "ready", elapsed: 0, scramble: "R U" };
  const solves = Array.from({ length: 125 }, (_, i) => ({
    id: `history-${i}`,
    elapsed: 10000 + i * 100,
    date: new Date(Date.UTC(2026, 9, 17, 12, 0, i)).toISOString(),
    scramble: "R U",
  }));
  for (const [total, limit, expected] of [
    [125, undefined, 50],
    [0, undefined, 0],
    [49, undefined, 49],
    [50, undefined, 50],
    [51, undefined, 50],
    [125, 100, 100],
    [125, 150, 125],
  ]) {
    ctx.state.solves = solves.slice(0, total);
    ctx.state.timerHistoryLimit = limit;
    const html = renderApp(ctx);
    assert.equal(
      [...html.matchAll(/data-review-scope="timer"/g)].length,
      expected,
    );
    assert.equal(html.includes('id="timer-history-more"'), total > expected);
    assert.match(html, new RegExp(`Solve history \\(${total}\\)`));
    if (total) {
      assert.match(html, new RegExp(`Showing ${expected} of ${total} solves`));
      assert.match(html, new RegExp(`<ol[^>]+start="${total}"`));
      assert.match(html, new RegExp(`id="timer-solve-history-${total - 1}"`));
      if (total > expected)
        assert.doesNotMatch(
          html,
          new RegExp(`id="timer-solve-history-${total - expected - 1}"`),
        );
    }
  }
  ctx.state.timerHistoryLimit = undefined;
  ctx.state.solves = new Proxy(solves, {
    get(target, key, receiver) {
      if (typeof key === "string" && /^\d+$/.test(key) && Number(key) < 75)
        throw Error(
          "Older history rows must not be read to render the latest 50",
        );
      return Reflect.get(target, key, receiver);
    },
  });
  assert.equal(
    [...renderApp(ctx).matchAll(/data-review-scope="timer"/g)].length,
    50,
  );
  ctx.state.timer.status = "running";
  const more = renderApp(ctx).match(
    /<button\b[^>]*\bid="timer-history-more"[^>]*>/,
  )[0];
  assert.match(more, / disabled(?:=""|\s|>)/);
});

test("timer shows the session change after a faster solve and graphs the chosen range", () => {
  const ctx = context();
  ctx.state.view = "timer";
  ctx.state.timer = { status: "stopped", elapsed: 25000, scramble: "R U" };
  const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
  ctx.state.solves = [
    // Two hours ago: an earlier session.
    { id: "earlier", elapsed: 40000, date: ago(120), scramble: "R U" },
    { id: "first", elapsed: 30000, date: ago(2), scramble: "R U" },
    { id: "second", elapsed: 25000, date: ago(0), scramble: "R U" },
  ];
  ctx.state.currentSolveId = "second";
  const markup = () => renderApp(ctx).replace(/\s+/g, " ");
  // A readout cell's LCD text and trend, found by its label.
  const readout = (html, label) => {
    const match = html.match(
      new RegExp(
        `<div class="timer-readout"(?: data-trend="(\\w+)")?>\\s*<dt>${label}</dt>\\s*<dd>\\s*<strong[^>]*>([^<]*)</strong>(.*?)</dd>`,
      ),
    );
    assert.ok(match, `readout ${label}`);
    return { trend: match[1], text: match[2], after: match[3] };
  };
  let html = markup();
  // The finished solve is on the clock; the window above shows the one before.
  const previousTime = (html) =>
    html.match(
      /<p class="timer-previous">\s*Previous time:\s*<strong[^>]*>([^<]*)<\/strong>/,
    )[1];
  assert.equal(previousTime(html), "0:30.00");
  // The penalty keys and Review stay in the clock panel, live for the solve.
  const panel = html.slice(
    html.indexOf('class="timer-solve-keys"'),
    html.indexOf('class="timer-trend"'),
  );
  assert.ok(
    html.indexOf('class="timer-clock-panel"') <
      html.indexOf('class="timer-solve-keys"'),
  );
  for (const name of ["No penalty", "+2 sec", "DNF", "Review solve"])
    assert.doesNotMatch(
      panel.match(
        new RegExp(`<button[^>]*>${name.replace("+", "\\+")}</button>`),
      )[0],
      / disabled/,
    );
  assert.match(panel, /data-action="solve-details" data-id="second"/);
  assert.doesNotMatch(html, /class="timer-result"|than previous solve/);
  assert.equal(readout(html, "Solves").text, "2");
  assert.equal(readout(html, "Best").text, "0:25.00");
  assert.equal(readout(html, "Mean").text, "0:27.50");
  const previous = readout(html, "Vs previous");
  assert.equal(previous.text, "−5.00");
  assert.equal(previous.trend, "faster");
  assert.match(previous.after, /class="sr-only">faster</);
  const ao5Start = readout(html, "ao5 vs start");
  assert.equal(ao5Start.text, "—");
  assert.equal(ao5Start.trend, undefined);
  assert.doesNotMatch(ao5Start.after, /sr-only/);
  // Session and recent readouts share one grid of equal cells.
  const stats = html.match(
    /<section class="timer-readouts" aria-label="Solve statistics">.*?<\/section>/,
  )[0];
  assert.deepEqual(
    [...stats.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]),
    [
      "Solves",
      "Mean",
      "Best",
      "Vs previous",
      "ao5 vs start",
      "ao5",
      "Best of 5",
      "ao12",
      "Best of 12",
    ],
  );
  assert.match(
    stats,
    /aria-label="About these statistics" aria-describedby="timer-readouts-note".*?A 30-minute break starts a new session\./,
  );
  assert.doesNotMatch(html, /<p class="timer-note"> A 30-minute break/);
  const ranges = [
    ...html.matchAll(/<button\b[^>]*data-action="timer-range"[^>]*>/g),
  ];
  assert.deepEqual(
    ranges.map((button) => button[0].match(/data-range="([^"]+)"/)[1]),
    ["session", "30", "all"],
  );
  assert.match(html, /id="timer-range-session"[^>]*aria-pressed="true"/);
  const points = () =>
    [...markup().matchAll(/id="trend-solve-([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(points(), ["first", "second"]);
  assert.match(html, /data-review-fallback="timer-toggle"/);
  // The graph leads the number plates; its note moves behind an info key.
  assert.ok(
    html.indexOf('class="timer-trend"') <
      html.indexOf('aria-label="Solve statistics"'),
  );
  const trend = html.match(/<section class="timer-trend".*?<\/section>/)[0];
  assert.match(
    trend,
    /<details class="timer-info">.*?<summary class="secondary" aria-label="About this graph" aria-describedby="timer-trend-note"[^>]*>.*?<span id="timer-trend-note" class="timer-info-note" role="tooltip">\s*Hover, touch, or use arrow keys to inspect\./,
  );
  assert.doesNotMatch(trend, /<figcaption/);
  ctx.state.timerRange = "all";
  assert.deepEqual(points(), ["earlier", "first", "second"]);

  // A slower solve, and no comparison once the latest solve is a DNF.
  ctx.state.timerRange = "session";
  ctx.state.solves[2] = { ...ctx.state.solves[2], elapsed: 31230 };
  html = markup();
  assert.equal(previousTime(html), "0:30.00");
  assert.deepEqual(
    [readout(html, "Vs previous").trend, readout(html, "Vs previous").text],
    ["slower", "+1.23"],
  );
  ctx.state.solves[2] = { ...ctx.state.solves[2], penalty: "dnf" };
  html = markup();
  assert.equal(readout(html, "Vs previous").text, "—");
  assert.match(html, /<p class="timer-raw">\s*Raw time: 0:31\.23/);
  // Before the next solve, the latest solve becomes the previous time and
  // the keys stay in place, disabled.
  ctx.state.timer = { status: "ready", elapsed: 0, scramble: "R U" };
  html = markup();
  assert.equal(previousTime(html), "DNF");
  for (const name of ["No penalty", "\\+2 sec", "DNF", "Review solve"])
    assert.match(
      html.match(new RegExp(`<button[^>]*>${name}</button>`))[0],
      / disabled/,
    );
  assert.doesNotMatch(html, /class="timer-raw"/);

  // After a long break the next solve starts a new session.
  ctx.state.timer = { status: "ready", elapsed: 0, scramble: "R U" };
  ctx.state.solves = ctx.state.solves.map((s, i) => ({
    ...s,
    date: ago(200 - i),
  }));
  html = markup();
  assert.equal(readout(html, "Solves").text, "0");
  assert.match(html, /No solves this session yet/);
  assert.doesNotMatch(html, /id="trend-solve-/);
  ctx.state.timer.status = "running";
  assert.match(
    markup().match(/<button\b[^>]*id="timer-range-all"[^>]*>/)[0],
    / disabled(?:=""|\s|>)/,
  );
});

test("timer bulk mode labels selection as shown rows and keeps reviews, mixed state and running guards", () => {
  const ctx = context();
  ctx.state.view = "timer";
  ctx.state.timer = { status: "ready", elapsed: 0, scramble: "R U" };
  ctx.state.solves = Array.from({ length: 55 }, (_, i) => ({
    id: `s${i}`,
    elapsed: 1000,
    date: "2026-10-10T12:00:00Z",
    scramble: "R U",
  }));
  const markup = () => renderApp(ctx).replace(/\s+/g, " ");
  let html = markup();
  assert.match(html, /Select solves/);
  assert.doesNotMatch(html, /Select shown solves/);
  ctx.state.timerBulkEdit = { selected: ["s54"], cubeId: "keep" };
  html = markup();
  assert.match(html, /Select shown solves \(50\)/);
  assert.match(html, /Only selects the rows shown below/);
  assert.match(html, /1 selected/);
  assert.match(html, /id="timer-select-shown"[^>]*aria-checked="mixed"/);
  assert.match(html, /id="timer-select-s54"[^>]*aria-checked="true"/);
  assert.doesNotMatch(html, /id="timer-select-s4"/);
  assert.equal([...html.matchAll(/data-review-scope="timer"/g)].length, 50);
  assert.match(
    html.match(/<button[^>]*data-action="timer-bulk-apply"[^>]*>/)[0],
    / disabled/,
  );
  ctx.state.timerHistoryLimit = 100;
  ctx.state.timerBulkEdit = {
    selected: ["s54"],
    cubeId: "",
    confirmDelete: true,
    failed: true,
  };
  html = markup();
  assert.match(html, /Select shown solves \(55\)/);
  assert.match(html, /Delete 1 solve\?/);
  assert.match(html, /Your history and selection are preserved/);
  ctx.state.timer.status = "running";
  html = markup();
  for (const action of [
    "timer-select-mode",
    "timer-bulk-apply",
    "timer-bulk-delete",
    "timer-bulk-delete-confirm",
    "timer-bulk-clear",
  ])
    assert.match(
      html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`))[0],
      / disabled/,
    );
  assert.match(
    html.match(/<button[^>]*id="timer-select-s54"[^>]*>/)[0],
    / disabled/,
  );
});

test("hidden practice with arrows enabled does not reveal case or diagram before answer", () => {
  const ctx = context();
  ctx.state.view = "practice";
  for (const setupHidden of [false, true]) {
    ctx.state.session = {
      caseId: "pll-T",
      mode: "recognition",
      stage: "setup",
      setupHidden,
      setup: "R U",
      completed: 0,
    };
    const html = renderApp(ctx);
    assert.match(html, /Last Layer/);
    assert.doesNotMatch(
      html,
      /T perm|pll-arrows|class="algorithm"|case-occurrence|About occurrence/,
    );
  }
  ctx.state.session.stage = "answer";
  assert.match(renderApp(ctx), /T perm/);
  assert.match(renderApp(ctx), /pll-arrows/);
});

test("libraries and every case detail show reduced occurrence with separate probability attribution", () => {
  const ctx = context();
  ctx.state.view = "library";
  for (const section of ["OLL", "PLL"]) {
    ctx.state.section = section;
    const html = renderApp(ctx);
    const cases = catalog.filter((c) => c.section === section);
    assert.equal(
      [...html.matchAll(/class="case-occurrence"/g)].length,
      cases.length,
    );
    assert.match(html, /About occurrence/);
    assert.match(html, /including skips/);
    assert.match(
      html,
      /Two-look steps and practice sets have\s+different frequencies/,
    );
    assert.match(
      html,
      section === "OLL" ? /OLL skip: 1\/216/ : /PLL skip: 1\/72/,
    );
    for (const c of cases) {
      ctx.state.detail = c.id;
      const dialog = renderApp(ctx).split('id="detail-dialog"')[1];
      assert.equal([...dialog.matchAll(/class="case-occurrence"/g)].length, 1);
      assert.match(dialog, /Probability source:/);
      assert.match(dialog, /Algorithm source: J Perm/);
      assert.match(
        dialog,
        section === "OLL"
          ? /https:\/\/speedcubing.org\/pages\/full-oll/
          : /https:\/\/www.cubeskills.com\/uploads\/pdf\/tutorials\/pll-algorithms.pdf/,
      );
    }
    ctx.state.detail = null;
  }
});

test("occurrence remains a full-stage probability across filters, variants and two-look lessons", () => {
  const ctx = context();
  assert.match(renderApp(ctx), /Occurrence 1\/18/);
  ctx.state.view = "library";
  ctx.state.query = "H perm";
  assert.match(renderApp(ctx), /Occurrence 1\/72/);
  ctx.state.query = "";
  ctx.state.method = "two-look";
  ctx.state.detail = "pll-H";
  ctx.variant = () => 0;
  assert.match(
    renderApp(ctx).split('id="detail-dialog"')[1],
    /Occurrence 1\/72/,
  );
  ctx.variant = (c) => c.algorithms.length - 1;
  assert.match(
    renderApp(ctx).split('id="detail-dialog"')[1],
    /Occurrence 1\/72/,
  );
  ctx.state.detail = null;
  ctx.state.view = "practice";
  ctx.state.session = {
    caseId: "pll-H",
    mode: "recognition",
    stage: "answer",
    completed: 0,
  };
  assert.match(renderApp(ctx), /Occurrence 1\/72/);
});
test("both libraries retain every group heading with all groups selected", () => {
  const ctx = context();
  ctx.state.view = "library";
  for (const section of ["OLL", "PLL"]) {
    ctx.state.section = section;
    const groups = new Set(
      catalog.filter((c) => c.section === section).map((c) => c.group),
    );
    const html = renderApp(ctx);
    assert.equal(
      [...html.matchAll(/class="group-heading"/g)].length,
      groups.size,
    );
  }
});

test("bulk selection exposes case and mixed group checkboxes without replacing case details", () => {
  const ctx = context();
  ctx.state.view = "library";
  ctx.state.bulkEdit = {
    selected: ["pll-H"],
    known: "keep",
    learningSet: "keep",
  };
  const html = renderApp(ctx);
  assert.match(
    html,
    /aria-label="Select H perm"[^>]*aria-checked="true"|aria-checked="true"[^>]*aria-label="Select H perm"/,
  );
  assert.match(
    html,
    /aria-label="Select Edges Only"[^>]*aria-checked="mixed"|aria-checked="mixed"[^>]*aria-label="Select Edges Only"/,
  );
  assert.match(html, /aria-label="View H perm"/);
  assert.match(html, /Apply to 1 case/);
  assert.match(html, /1 selected/);
  ctx.state.bulkEdit = null;
  assert.doesNotMatch(renderApp(ctx), /aria-label="Select H perm"/);
});

test("two-look cases retain complete diagrams alongside stage aliases", () => {
  const ctx = context();
  ctx.state.method = "two-look";
  ctx.state.view = "library";
  let html = renderApp(ctx);
  assert.match(html, /aria-label="View T perm"/);
  assert.match(html, /class="case-alias">Adjacent swap/);
  ctx.state.detail = "pll-T";
  html = renderApp(ctx);
  assert.doesNotMatch(html, /Ignore the gray pieces/);
  const twoLookSvg = html.match(/<svg viewBox="0 0 138 138"[^]*?<\/svg>/)[0];
  assert.match(twoLookSvg, /data-kind="edge"/);
  assert.match(twoLookSvg, /data-kind="corner"/);
  assert.match(html, /https:\/\/jperm.net\/algs\/2look\/pll/);
  ctx.state.method = "full";
  html = renderApp(ctx);
  assert.doesNotMatch(html, /class="case-alias"|Ignore the gray pieces/);
  const fullT = html.match(
    /<button class="case-open"[^>]+aria-label="View T perm">(<svg[^]*?<\/svg>)/,
  )[1];
  assert.equal(twoLookSvg, fullT);
});

test("home falls back to a current learning case when previous focus is outside the selected pool", () => {
  const ctx = context();
  ctx.state.focusId = "pll-Ga";
  const html = renderApp(ctx);
  assert.match(html, /class="study-heading"><h2>T perm/);
  assert.doesNotMatch(html, /class="study-heading"><h2>Ga perm/);
});

test("every case popup discloses its verified catalog setup only when expanded", () => {
  const ctx = context();
  for (const c of catalog) {
    ctx.state.detail = c.id;
    ctx.state.detailSetupVisible = false;
    let html = renderApp(ctx);
    assert.match(
      html,
      /aria-expanded="false" aria-controls="case-setup-content"/,
    );
    assert.match(html, /id="case-setup-content" hidden/);
    ctx.state.detailSetupVisible = true;
    html = renderApp(ctx);
    assert.match(
      html,
      /aria-expanded="true" aria-controls="case-setup-content"/,
    );
    assert.doesNotMatch(html, /id="case-setup-content" hidden/);
    const setup = html.match(/aria-label="Case setup moves">([^<]+)</)[1];
    // Catalog setups are independently verified for case equivalence and F2L.
    assert.equal(setup.replaceAll("&#39;", "'"), c.setups[0]);
  }
});

test("Progress orders statistics, heatmap, graph and combined filters without custom dates or a duplicate chart", async () => {
  const { shiftDay } = await import("../src/dashboard.js");
  const { dayKey } = await import("../src/progress.js");
  const today = dayKey();
  const ctx = context();
  ctx.state.view = "progress";
  ctx.state.dashboard = { range: "7", tab: "solves", day: null, cube: "all" };
  ctx.state.solves = [-7, -6, 0, 1].map((offset, i) => ({
    id: `range-${i}`,
    day: shiftDay(today, offset),
    date: `${shiftDay(today, offset)}T12:00:00Z`,
    elapsed: 20000 + i * 1000,
    scramble: Array(10).fill("R U").join(" "),
  }));
  const html = renderApp(ctx);
  assert.match(html, /Individual solves \(2\)/);
  assert.match(html, /<strong>2<\/strong><span>Solves<\/span>/);
  assert.doesNotMatch(html, /data-id="range-[03]"/);
  for (const label of [
    "Last day",
    "Last week",
    "Last month",
    "Last 3 months",
    "All time",
  ])
    assert.match(html, new RegExp(`>${label}</button>`));
  assert.equal([...html.matchAll(/data-action="dashboard-range"/g)].length, 5);
  assert.equal(
    [...html.matchAll(/class="solve-chart daily-timeline"/g)].length,
    1,
  );
  assert.match(html, /id="case-map-title"/);
  assert.doesNotMatch(
    html,
    /aria-label="Progress view"|data-action="dashboard-tab"|solve-trends-title|Recent results/,
  );
  assert.doesNotMatch(
    html,
    /Custom dates|Selected period activity|daily-distribution|individual-times|dashboard-range-start/,
  );
  const stats = html.indexOf('aria-label="Timer summary"');
  const heatmap = html.indexOf('aria-label="Daily activity heatmap"');
  const graph = html.indexOf('class="solve-chart daily-timeline"');
  const ranges = html.indexOf('aria-label="Time range"');
  const cube = html.indexOf('id="dashboard-cube"');
  assert.ok(
    stats < heatmap && heatmap < graph && graph < ranges && ranges < cube,
  );
});

test("Progress places raw hh:mm:ss solving duration with activity and always shows learning content", async () => {
  const { dayKey } = await import("../src/progress.js");
  const today = dayKey();
  const ctx = context();
  ctx.state.view = "progress";
  // A stale view selection must not bring the removed Solves section back.
  ctx.state.dashboard = { range: "all", tab: "solves", cube: "all" };
  ctx.state.solves = [
    {
      id: "duration-a",
      day: today,
      date: `${today}T12:00:00Z`,
      elapsed: 3600999,
      penalty: "+2",
      scramble: "R U",
    },
    {
      id: "duration-b",
      day: today,
      date: `${today}T12:01:00Z`,
      elapsed: 60001,
      penalty: "dnf",
      scramble: "R U",
    },
  ];
  const html = renderApp(ctx);
  const activity = html.slice(
    html.indexOf('aria-label="Activity summary"'),
    html.indexOf('aria-label="Timer summary"'),
  );
  assert.match(
    activity,
    /<strong>01:01:01<\/strong><span>Time solving<\/span>/,
  );
  for (const label of ["Practice attempts", "Active days", "Confident cases"])
    assert.ok(activity.includes(label));
  assert.equal([...html.matchAll(/<span>Time solving<\/span>/g)].length, 1);
  assert.match(html, /id="case-map-OLL"/);
  assert.match(html, /id="case-map-PLL"/);
  assert.doesNotMatch(
    html,
    /data-action="dashboard-tab"|solve-trends-title|Recent results/,
  );
});

test("only revealed recognition offers adding to the learning set", () => {
  const ctx = context();
  ctx.state.progress.selected = [];
  ctx.state.view = "practice";
  ctx.state.session = {
    caseId: "pll-T",
    mode: "recognition",
    stage: "setup",
    setup: "R U",
    completed: 0,
  };
  assert.doesNotMatch(renderApp(ctx), /data-action="practice-add"/);
  ctx.state.session.stage = "answer";
  let html = renderApp(ctx);
  assert.doesNotMatch(
    html.match(/<button[^>]*data-action="practice-add"[^>]*>/)[0],
    /disabled/,
  );
  ctx.state.progress.selected = ["pll-T"];
  html = renderApp(ctx);
  assert.match(
    html.match(/<button[^>]*data-action="practice-add"[^>]*>/)[0],
    /disabled/,
  );
  ctx.state.session.mode = "rehearsal";
  assert.doesNotMatch(renderApp(ctx), /data-action="practice-add"/);
});

test("Dashboard keeps the dashboard layout with compact study and direct practice destinations", () => {
  const ctx = context();
  ctx.state.progress.resume = {
    beginner: "beginner-white-cross",
    cfop: "two-look-pll",
  };
  ctx.state.learningPage = "";
  const html = renderApp(ctx);
  assert.equal([...html.matchAll(/<h1[^>]*>Dashboard<\/h1>/g)].length, 1);
  assert.ok(
    html.indexOf("Continue learning") < html.indexOf("Your learning set"),
  );
  assert.ok(
    html.indexOf("Hidden practice") < html.indexOf("Your learning set"),
  );
  assert.ok(
    html.indexOf("Your learning set") < html.indexOf("Recent activity"),
  );
  assert.match(html, /data-learning-page="study"[^>]*>Open learning set/);
  assert.match(html, /data-learning-page="practice"/);
  assert.match(html, /dashboard-today/);
  assert.match(html, /Case of the day/);
  assert.doesNotMatch(html, /study-card|learning-starter|id="practice-method"/);
  for (const [course, module] of Object.entries(ctx.state.progress.resume)) {
    assert.match(
      html,
      new RegExp(`data-id="${module}"[^>]*data-course="${course}"`),
    );
  }
  assert.equal([...html.matchAll(/data-action="open-module"/g)].length, 2);
  assert.match(html, /data-view="progress"[^>]*>View progress/);
  const nav = html.match(
    /<nav aria-label="Main navigation">([\s\S]*?)<\/nav>/,
  )[1];
  assert.doesNotMatch(nav, /My learning/);
  assert.match(nav, /Profile/);
  assert.match(nav, /data-view="settings"[^>]*>[\s\S]*?Settings/);
  assert.equal([...nav.matchAll(/data-action="nav"/g)].length, 6);
});

test("the consolidated landing scans attempt history once and refreshes isolated datasets", () => {
  const ctx = context();
  ctx.state.learningPage = "";
  let visits = 0;
  ctx.state.progress.attempts = {
    *[Symbol.iterator]() {
      for (let i = 0; i < 10000; i++) {
        visits++;
        yield {
          caseId: "pll-T",
          variant: 0,
          mode: "recognition",
          result: "confident",
          day: "2026-01-01",
        };
      }
    },
  };
  const populated = renderApp(ctx);
  assert.equal(visits, 10000);
  assert.match(populated, /10000 practice attempts/);
  ctx.state.progress = emptyProgress();
  ctx.selected = () => [];
  ctx.state.account = {
    email: "isolated@example.test",
    profile: { username: "isolated" },
  };
  const isolated = renderApp(ctx);
  assert.doesNotMatch(isolated, /10000 practice attempts/);
  assert.match(isolated, /Your practice and solves will appear here/);
});

test("the nav row carries a theme switch beside the destinations, not among them", () => {
  const html = renderApp(context());
  const row = html.match(
    /<div class="nav-wrap">[\s\S]*?<\/nav>[\s\S]*?<\/div>/,
  )[0];
  const [nav, rest] = row.split("</nav>");
  assert.doesNotMatch(nav, /theme-switch/);
  const toggle = rest.match(/<button\b[^>]*>/)[0];
  assert.match(toggle, /class="[^"]*\btheme-switch\b/);
  assert.match(toggle, /role="switch"/);
  assert.match(toggle, /aria-label="Dark mode"/);
  // Rendered without a browser, the theme on show is light.
  assert.match(toggle, /aria-checked="false"/);
});

test("the landing preview stays compact for a full learning set and practice opens without study answers", () => {
  const ctx = context();
  ctx.state.learningPage = "";
  ctx.state.progress.selected = catalog.map((c) => c.id);
  const landing = renderApp(ctx);
  const preview = landing.match(
    /<ul class="learning-set-preview"[\s\S]*?<\/ul>/,
  )[0];
  assert.equal([...preview.matchAll(/<li>/g)].length, 4);
  // The rest are counted in the rack's last bay.
  assert.match(
    preview,
    /<li class="learning-set-more">\s*<strong>\+74<\/strong>\s*<small>more<\/small>/,
  );
  ctx.state.learningPage = "practice";
  const practice = renderApp(ctx);
  assert.match(practice, /aria-label="Practice method"/);
  assert.match(practice, /data-action="start"/);
  assert.doesNotMatch(
    practice,
    /study-card|Case of the day|learning-set-preview/,
  );
});

test("dashboard course resumes have one outer panel frame, with no framed panels inside", () => {
  const ctx = context();
  ctx.state.learningPage = "";
  ctx.state.progress.resume = { cfop: "full-pll" };
  const html = renderApp(ctx);
  const next = html.match(
    /<article[^>]*class="dashboard-panel dashboard-next"[\s\S]*?<\/article>/,
  )[0];
  assert.match(next, /data-action="open-module"[^>]*data-id="full-pll"/);
  assert.doesNotMatch(next, /class="course-continue"/);
  assert.match(next, /aria-label="\d+ of 6 sections complete"/);
});
