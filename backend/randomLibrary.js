const gamesSupported = [];
gamesSupported.UNIQUE = 0;
gamesSupported.RANDOM = 1;

// Joined by a non-breaking hyphen, so a range never splits across two lines
const range = (min, max) => `${min}\u2011${max}`;

// Pick unique numbers from 1 to maxnumber, plus an optional extra ball from 1
// to extraBall.max
const uniqueGame = (shortname, longname, count, maxnumber, extraBall) => ({
  shortname,
  longname,
  padding: true,
  description:
    (count === 1
      ? `Pick 1 number from ${range(1, maxnumber)}`
      : `Pick ${count} unique numbers from ${range(1, maxnumber)}`) +
    (extraBall
      ? ` and 1 ${extraBall.name} from ${range(1, extraBall.max)}`
      : ""),
  type: gamesSupported.UNIQUE,
  count,
  minnumber: 1,
  maxnumber,
  pball: extraBall ? { minnumber: 1, maxnumber: extraBall.max } : null,
});

// Pick digits from 0 to 9, repeats allowed
const digitGame = (shortname, longname, count) => ({
  shortname,
  longname,
  padding: false,
  description: `Pick ${count} numbers from ${range(0, 9)} - duplicates ok`,
  type: gamesSupported.RANDOM,
  count,
  minnumber: 0,
  maxnumber: 9,
  pball: null,
});

// The page's dropdown lists the categories in the order they appear below
const inCategory = (category, games) =>
  games.map((game) => ({ ...game, category }));

// longname must be unique: emailed picks are matched to their game by it.
// Games sold in one state end with its abbreviation; multistate games don't.
gamesSupported.push(
  ...inCategory("Multistate", [
    uniqueGame("powerball", "Powerball", 5, 69, { name: "Powerball", max: 26 }),
    uniqueGame("megamillions", "Mega Millions", 5, 70, {
      name: "Mega Ball",
      max: 24,
    }),
    uniqueGame("millionaireforlife", "Millionaire for Life", 5, 58, {
      name: "Millionaire Ball",
      max: 5,
    }),
    uniqueGame("lottoamerica", "Lotto America", 5, 52, {
      name: "Star Ball",
      max: 10,
    }),
    // Maine, New Hampshire and Vermont share these games
    uniqueGame("tristatemegabucks", "Tri-State Megabucks", 5, 41, {
      name: "Megaball",
      max: 6,
    }),
    uniqueGame("gimme5", "Tri-State Gimme 5", 5, 39),
    digitGame("tristatepick3", "Tri-State Pick 3", 3),
    digitGame("tristatepick4", "Tri-State Pick 4", 4),
  ]),
  ...inCategory("California", [
    uniqueGame("casuperlottoplus", "SuperLotto Plus (CA)", 5, 47, {
      name: "Mega number",
      max: 27,
    }),
    uniqueGame("cafantasy5", "Fantasy 5 (CA)", 5, 39),
    digitGame("cadaily3", "Daily 3 (CA)", 3),
    digitGame("cadaily4", "Daily 4 (CA)", 4),
  ]),
  ...inCategory("Connecticut", [
    uniqueGame("ctlotto", "Lotto! (CT)", 6, 44),
    uniqueGame("ctcash5", "Cash5 (CT)", 5, 35),
    digitGame("ctplay3", "Play3 (CT)", 3),
    digitGame("ctplay4", "Play4 (CT)", 4),
  ]),
  ...inCategory("Florida", [
    uniqueGame("fllotto", "Florida Lotto (FL)", 6, 53),
    uniqueGame("fljackpottripleplay", "Jackpot Triple Play (FL)", 6, 46),
    uniqueGame("flfantasy5", "Fantasy 5 (FL)", 5, 36),
    uniqueGame("fllifetimemoneymatch", "Lifetime MoneyMatch (FL)", 6, 50),
    digitGame("flpick2", "Pick 2 (FL)", 2),
    digitGame("flpick3", "Pick 3 (FL)", 3),
    digitGame("flpick4", "Pick 4 (FL)", 4),
    digitGame("flpick5", "Pick 5 (FL)", 5),
    uniqueGame("flcashpop", "Cash Pop (FL)", 1, 15),
  ]),
  ...inCategory("Maine", [
    uniqueGame("mecashpop", "Cash Pop (ME)", 1, 15),
  ]),
  ...inCategory("Massachusetts", [
    // "megabucks" and "numbers" keep their original API names
    uniqueGame("megabucks", "Megabucks (MA)", 6, 44),
    uniqueGame("mamasscash", "Mass Cash (MA)", 5, 35),
    digitGame("numbers", "Numbers Game (MA)", 4),
    uniqueGame("mawheelofluck", "Wheel of Luck (MA)", 1, 36),
  ]),
  ...inCategory("New York", [
    uniqueGame("nylotto", "New York Lotto (NY)", 6, 59),
    uniqueGame("nytake5", "Take 5 (NY)", 5, 39),
    digitGame("nynumbers", "Numbers (NY)", 3),
    digitGame("nywin4", "Win 4 (NY)", 4),
    uniqueGame("nypick10", "Pick 10 (NY)", 10, 80),
  ]),
  ...inCategory("Rhode Island", [
    uniqueGame("riwildmoney", "Wild Money (RI)", 5, 38),
    digitGame("rinumbers", "The Numbers (RI)", 4),
  ])
);

const compareObjects = (a, b) => {
  if (a === b) return true;

  if (typeof a != "object" || typeof b != "object" || a == null || b == null)
    return false;

  let keysA = Object.keys(a),
    keysB = Object.keys(b);

  if (keysA.length != keysB.length) return false;

  for (let key of keysA) {
    if (!keysB.includes(key)) return false;

    if (typeof a[key] === "function" || typeof b[key] === "function") {
      if (a[key].toString() != b[key].toString()) return false;
    } else {
      if (!compareObjects(a[key], b[key])) return false;
    }
  }

  return true;
};

/**
 * Shuffles array in place.
 * @param {Array} a items An array containing the items.
 */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateUniques(start, max, count, mustInclude) {
  const arr = [...Array(max - start + 1).keys()].map((e) => e + start);
  mustInclude.forEach((e) => {
    const tempIndex = arr.indexOf(e);
    if (tempIndex !== -1) {
      arr.splice(tempIndex, 1);
    }
  });
  shuffle(arr);
  arr.splice(count - mustInclude.length);
  mustInclude.forEach((e) => arr.push(e));
  return arr.sort((x, y) => x - y);
}

function randomNumber(start, max) {
  return Math.floor((max - start + 1) * Math.random()) + start;
}

function generateNumbers(start, max, count) {
  return Array(count)
    .fill()
    .map((e) => randomNumber(start, max));
}

function generateQuickPicks(
  gameIndex,
  noOfQP,
  mustInclude = [],
  desiredPowerBall = 0
) {
  if (gameIndex < 0 || gameIndex >= gamesSupported.length) {
    return null;
  }

  return generatePicksFor(
    gamesSupported[gameIndex],
    noOfQP,
    mustInclude,
    desiredPowerBall
  );
}

// Works for any game with these fields, not only the ones listed above
function generatePicksFor(
  theGame,
  noOfQP,
  mustInclude = [],
  desiredPowerBall = 0
) {
  // How many different picks are possible for this request
  let maxCount = 0;
  if (theGame.type === gamesSupported.UNIQUE) {
    const combinations = (n, r) => {
      let result = 1;
      for (let i = 0; i < r; i++) {
        result = (result * (n - i)) / (i + 1);
      }
      return result;
    };
    maxCount = combinations(
      theGame.maxnumber - theGame.minnumber + 1 - mustInclude.length,
      theGame.count - mustInclude.length
    );
  } else if (theGame.type === gamesSupported.RANDOM) {
    maxCount = (theGame.maxnumber - theGame.minnumber + 1) ** theGame.count;
  }
  if (theGame.pball && desiredPowerBall === 0) {
    maxCount *= theGame.pball.maxnumber - theGame.pball.minnumber + 1;
  }

  const target = Math.min(noOfQP, maxCount);
  let picks = [];
  while (picks.length < target) {
    let numbers;
    if (theGame.type === gamesSupported.UNIQUE) {
      numbers = generateUniques(
        theGame.minnumber,
        theGame.maxnumber,
        theGame.count,
        mustInclude
      );
    } else if (theGame.type === gamesSupported.RANDOM) {
      numbers = generateNumbers(
        theGame.minnumber,
        theGame.maxnumber,
        theGame.count
      );
    }

    const pick = {
      numbers,
    };
    if (theGame.pball) {
      pick.pball =
        desiredPowerBall === 0
          ? randomNumber(theGame.pball.minnumber, theGame.pball.maxnumber)
          : desiredPowerBall;
    }

    if (picks.every((e) => !compareObjects(e, pick))) {
      picks.push(pick);
    }
  }

  return picks;
}

module.exports = {
  gamesSupported,
  generateQuickPicks,
  generatePicksFor,
};
