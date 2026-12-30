const test = require("node:test");
const assert = require("node:assert/strict");
const { gamesSupported, generateQuickPicks } = require("../randomLibrary");

const indexOf = (shortname) =>
  gamesSupported.findIndex((e) => e.shortname === shortname);

const inRange = (n, { minnumber, maxnumber }) =>
  Number.isInteger(n) && n >= minnumber && n <= maxnumber;

test("game names are unique", () => {
  for (const key of ["shortname", "longname"]) {
    const names = gamesSupported.map((e) => e[key]);
    assert.equal(new Set(names).size, names.length, key);
  }
});

test("only multistate games leave out the state", () => {
  for (const { longname, category } of gamesSupported) {
    assert.ok(category, `${longname} has no category`);
    assert.equal(
      / \([A-Z]{2}\)$/.test(longname),
      category !== "Multistate",
      longname
    );
  }
});

// Covers new games by itself
gamesSupported.forEach((game, index) => {
  test(`picks are valid: ${game.longname}`, () => {
    const unique = game.type === gamesSupported.UNIQUE;
    const picks = generateQuickPicks(index, 25);

    // One-number games can have fewer than 25 possible picks
    const possible = game.count === 1 ? game.maxnumber : 25;
    assert.equal(picks.length, Math.min(25, possible));
    assert.equal(new Set(picks.map((e) => JSON.stringify(e))).size, picks.length);

    for (const { numbers, pball } of picks) {
      assert.equal(numbers.length, game.count);
      assert.ok(numbers.every((n) => inRange(n, game)), String(numbers));
      if (unique) {
        assert.equal(new Set(numbers).size, numbers.length);
        assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
      }
      if (game.pball) {
        assert.ok(inRange(pball, game.pball), String(pball));
      } else {
        assert.equal(pball, undefined);
      }
    }
  });
});

test("required numbers and the extra ball are used", () => {
  const picks = generateQuickPicks(indexOf("powerball"), 25, [7, 69], 26);
  assert.equal(picks.length, 25);
  for (const { numbers, pball } of picks) {
    assert.ok(numbers.includes(7) && numbers.includes(69));
    assert.equal(new Set(numbers).size, 5);
    assert.equal(pball, 26);
  }
});

test("stops when there are no more different picks", () => {
  // All five numbers and the extra ball are fixed, so only one pick exists
  const picks = generateQuickPicks(indexOf("powerball"), 25, [1, 2, 3, 4, 5], 6);
  assert.deepEqual(picks, [{ numbers: [1, 2, 3, 4, 5], pball: 6 }]);
});
