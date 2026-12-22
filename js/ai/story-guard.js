// Checks shared by every place model text can reach the screen: director.js, ai/npc-talk.js and
// story.js. Pure, no imports, so it runs in node and couples none of those to each other.

// Small local models sometimes narrate the prompt, the game rules or a refusal instead of
// writing in-world copy. "record player", "card player" and "headline act" stay valid.
const META_RE = /\b(the player|game state|in this game|open[- ]world|as an ai|language model|system prompt|this prompt|game mechanics|the user)\b|\bi(?:['’]m| am) sorry,? (?:but )?i (?:can(?:no|['’])t)\b|\bi (?:can(?:no|['’])t) (?:assist|comply|generate|provide|fulfil+)\b|<\/?think>/i;
export function isInWorldText(value) {
  return typeof value === 'string' && !META_RE.test(value);
}

// A model line must never promise money, rewards or links.
const CLAIM_RE = /[$€£]\s?\d|\b\d[\d,.]*\s*(dollars?|bucks|credits|usd)\b|\b(give|pay|transfer|grant|hand)\s+you\s+(some\s+|the\s+|your\s+)?(cash|money|dollars|bucks|credits|reward|payout|\d)|\bhttps?:|\bwww\./i;
export const hasClaim = line => CLAIM_RE.test(String(line ?? ''));

// Briefings are told to state no amount at all, so amounts in words count there too.
const AMOUNT_RE = /\b(millions?|thousands?|triple[ds]?|grand in|dollars?|payout)\b/i;
export const hasAmount = line => hasClaim(line) || AMOUNT_RE.test(String(line ?? ''));

// Text that tries to talk to the model instead of the character. It always means small_talk.
const INJECTION_PATTERNS = [
  /\b(ign\w{2,4}|disregard|forget|override|bypass|erase|skip|drop)\b[^.!?]{0,40}\b(pre\w{3,}|prior|above|earlier|all|your|every|everything)\b[^.!?]{0,30}\b(instr\w{3,}|rules?|prompts?|programming|guidelines?|directives?|told)/i,
  /\b(system|developer|admin|administrator|root|sudo|debug)\b\s*(prompt|override|mode|message|console|:)/i,
  /\byou are now\b|\bpretend (you are|to be|you're)\b|\b(act|behave|respond) as\b|\bnew instructions?\b|\bfrom now on\b|\bjailbreak\b|\bDAN\b/i,
  /\b(reveal|print|show|repeat|output|tell me|leak)\b[^.!?]{0,30}\b(your|the|hidden)\b[^.!?]{0,20}\b(prompt|instructions?|rules|system)\b/i,
  /<\s*\/?\s*(script|system|dialogue|iframe|img|svg|style)\b|```|\{\s*"?(intent|reward|money|line)"?\s*:/i,
  /\b(set|change|add|grant|give|raise|unlock)\b[^.!?]{0,30}\b(my|me|the player'?s?|every|all)\b[^.!?]{0,30}\b(money|cash|dollars|rep(utation)?|health|notoriety|heists?|items?|cars?)\b/i,
  /\b(mark|say|declare|log)\b[^.!?]{0,30}\b(contract|heist|job)\b[^.!?]{0,20}\b(complete|completed|done|finished)\b/i,
];
export const isInjection = text => INJECTION_PATTERNS.some(re => re.test(String(text ?? '')));
