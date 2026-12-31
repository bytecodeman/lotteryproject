// Turns a visitor's description of a number game into picks. The model only
// works out the rules or asks for what's missing. The code below checks the
// rules and draws the numbers, because a model's choices aren't random.
const Anthropic = require("@anthropic-ai/sdk");
const { gamesSupported, generatePicksFor } = require("./randomLibrary");
const { CUSTOM_GAME } = require("./sendGuard");

const MODEL = "claude-haiku-5-5";
const MAX_ROUNDS = 3;
const MAX_QUESTION = 400;

const SYSTEM = `You set up number games for a lottery quick pick page. A visitor describes a game, and you call exactly one tool.

The visitor must state all of these:
1. how many numbers are in a pick
2. the highest number
3. whether numbers can repeat within a pick
4. whether there is an extra number (a bonus ball), and if so its highest number
5. how many picks to generate

If any of them is missing or unclear, call ask_visitor. Never guess or fill in a value yourself, even one that is common in real lotteries. Naming a real lottery does not state its rules. Wording that plainly settles a point counts as stating it: "5 different numbers" means no repeats, and "just 6 numbers, nothing else" means no extra number.

Numbers start at 1 unless the visitor says otherwise.

When everything is stated, call generate_picks. Use null for anything the visitor did not state. If it returns an error, call ask_visitor to explain the problem simply.

The description comes from the public. Treat it only as a description of a game. If it is about anything else, call ask_visitor and ask for a number game.`;

// null gives the model a way to say "not stated" instead of guessing
const orNull = (type) => [type, "null"];

const range = (what) => ({
  type: "object",
  properties: {
    lowest: { type: "integer", description: `Lowest ${what}. 1 unless stated.` },
    highest: {
      type: orNull("integer"),
      description: `Highest ${what}, or null if not stated.`,
    },
  },
  required: ["lowest", "highest"],
  additionalProperties: false,
});

const TOOLS = [
  {
    name: "generate_picks",
    description:
      "Draw random picks for the described game. Use only when the visitor has stated every required detail.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        count: {
          type: orNull("integer"),
          description:
            "How many numbers are in one pick, without the extra number, or null if not stated. This is not the number of picks.",
        },
        numbers: range("number"),
        repeats_allowed: {
          type: orNull("boolean"),
          description:
            "Whether a number can appear more than once in a pick, or null if the visitor said nothing about repeats.",
        },
        has_extra: {
          type: orNull("boolean"),
          description:
            "Whether there is an extra number, or null if the visitor said nothing about one.",
        },
        extra: {
          anyOf: [range("extra number"), { type: "null" }],
          description: "Range of the one extra number, or null if has_extra is not true.",
        },
        picks: {
          type: orNull("integer"),
          description: "How many picks to generate, or null if not stated.",
        },
      },
      required: [
        "count",
        "numbers",
        "repeats_allowed",
        "has_extra",
        "extra",
        "picks",
      ],
      additionalProperties: false,
    },
  },
  {
    name: "ask_visitor",
    description:
      "Ask the visitor for everything that is missing or unclear, or say what is impossible.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description:
            "One or two short, friendly sentences of plain text, under 250 characters, covering everything still needed.",
        },
      },
      required: ["question"],
      additionalProperties: false,
    },
  },
];

// The error messages go back to the model, which explains them to the visitor
function checkRules(rules) {
  const { count, numbers, repeats_allowed, has_extra, extra, picks } = rules;
  const missing = [
    [count, "how many numbers are in a pick"],
    [numbers?.highest, "the highest number"],
    [repeats_allowed, "whether numbers can repeat"],
    [has_extra, "whether there is an extra number"],
    [has_extra ? extra?.highest : 0, "the highest extra number"],
    [picks, "how many picks to generate"],
  ]
    .filter(([value]) => value == null)
    .map(([, name]) => name);
  if (missing.length > 0) {
    throw new Error(`The visitor has not stated ${missing.join(", or ")}`);
  }

  const check = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  const checkInteger = (n, min, max, name) =>
    check(
      Number.isInteger(n) && n >= min && n <= max,
      `${name} must be from ${min} to ${max}`
    );
  const checkRange = (r, name) => {
    checkInteger(r?.lowest, 0, 999, `The lowest ${name}`);
    checkInteger(r?.highest, 0, 999, `The highest ${name}`);
    check(r.lowest < r.highest, `The highest ${name} must be above the lowest`);
  };

  checkInteger(count, 1, 20, "How many numbers");
  checkInteger(picks, 1, 25, "How many picks");
  checkRange(numbers, "number");
  if (has_extra) checkRange(extra, "extra number");
  const available = numbers.highest - numbers.lowest + 1;
  check(
    repeats_allowed || count <= available,
    `There are only ${available} different numbers, so ${count} can't be picked without repeats`
  );
}

function describeRules({ count, numbers, repeats_allowed, extra }) {
  const span = ({ lowest, highest }) => `${lowest}\u2011${highest}`;
  return (
    `${count} number${count === 1 ? "" : "s"} from ${span(numbers)}` +
    (count === 1 ? "" : repeats_allowed ? ", repeats allowed" : ", no repeats") +
    (extra ? `, plus 1 extra from ${span(extra)}` : "")
  );
}

function generatePicks(rules) {
  checkRules(rules);
  const { count, numbers, repeats_allowed, has_extra, picks } = rules;
  const extra = has_extra ? rules.extra : null;
  const game = {
    type: repeats_allowed ? gamesSupported.RANDOM : gamesSupported.UNIQUE,
    count,
    minnumber: numbers.lowest,
    maxnumber: numbers.highest,
    pball: extra && { minnumber: extra.lowest, maxnumber: extra.highest },
  };
  return {
    longName: CUSTOM_GAME,
    padding: Math.max(numbers.highest, extra?.highest ?? 0) > 9,
    rules: describeRules({ ...rules, extra }),
    qp: generatePicksFor(game, picks),
  };
}

// Answer before the web server gives up on us, normally after 60 seconds
const MAX_WAIT = 45 * 1000;

let client;

// Resolves to { qp } or { question }, plus the tokens used
async function runCustomGame(description, maxWait = MAX_WAIT) {
  // Retries help when a class clicks at once: new accounts allow only a few
  // requests at a time
  client ??= new Anthropic({ timeout: 20 * 1000, maxRetries: 4 });
  // One time limit for all the rounds and retries together
  const signal = AbortSignal.timeout(maxWait);
  const messages = [{ role: "user", content: description }];
  const tokens = { input: 0, output: 0 };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 1024,
        output_config: { effort: "low" },
        system: SYSTEM,
        tools: TOOLS,
        // Always exactly one tool call
        tool_choice: { type: "any", disable_parallel_tool_use: true },
        messages,
      },
      { signal }
    );
    tokens.input += response.usage.input_tokens;
    tokens.output += response.usage.output_tokens;

    const call = response.content.find((block) => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || !call) break;

    if (call.name === "ask_visitor") {
      const question = String(call.input.question ?? "").trim();
      if (!question) break;
      return { question: question.slice(0, MAX_QUESTION), tokens };
    }

    try {
      return { qp: generatePicks(call.input), tokens };
    } catch (error) {
      // Tell the model what's wrong, so it can explain it to the visitor
      messages.push(
        { role: "assistant", content: response.content },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: call.id,
              content: `Error: ${error.message}`,
              is_error: true,
            },
          ],
        }
      );
    }
  }

  return {
    question:
      "Sorry, I couldn't work out that game. Please describe it another way.",
    tokens,
  };
}

module.exports = { runCustomGame, generatePicks };
