// The case in words: what each contract means to you, what it proves, and what your answers change.
// All of it is unvoiced. Recorded lines stay where they are (conversation-system, heists, case-file);
// nothing here may be added to them, because every one of those has a clip.
import { LEADS, FINAL_LEAD } from './case-file.js';
import { createConversationSystem } from './conversation-system.js';

export const CASE = {
  'after-hours-ledger': {
    stake: 'Her guest list names whoever bought you.',
    question: 'Who wanted my debt?',
    answer: 'Three buyers, working together. The guest list has four names, and the fourth is mine.',
  },
  'harbor-ghost': {
    stake: 'The drives show how they got your signature.',
    question: 'How did they get my signature?',
    answer: 'They copied it from the community drives. The originals were in the harbor all along.',
  },
  'dead-drop-frequency': {
    stake: 'The codes show who else is for sale.',
    question: 'Is it only me?',
    answer: 'No. The transmitter read out whole streets of debts. We were all for sale.',
  },
  'heights-ransom': {
    stake: 'The archive names the company behind the buyers.',
    question: 'Who are the buyers?',
    answer: 'One company, Quarto Holdings. On paper, I run it.',
  },
  'eastside-dawn': {
    stake: 'The fund shows whose money they used.',
    question: 'Where did the money come from?',
    answer: 'Eastside’s community fund. They bought our debts with our own money.',
  },
};

// The short talk at the start of a contract: who is asking, what you take, why you care.
export const PLANS = {
  'after-hours-ledger': {
    who: 'Mara Chen. I run Violet Hour. I sold one ledger to three buyers, and you are going to lift it before they collect.',
    why: 'Somebody bought your debt and signed your name. My guest list has the names of the people buying. Get it and you learn who owns you.',
    how: 'Photograph the guest list inside the club, loop the street cameras, crack the ledger. The alarm will go off. Take a car, lose every star, then bring it to me.',
  },
  'harbor-ghost': {
    who: 'Patch. I fix engines down here. A ghost container holds drives seized from the community centers, and they get wiped soon.',
    why: 'Your signature was copied from drives like these. Bring me the originals and you will see how it was done.',
    how: 'Copy the manifest, open the container, secure the drives. The yard alarm will go off. Get a car, lose every star, then bring the drives to me.',
  },
  'dead-drop-frequency': {
    who: 'Dex Holloway. I put on air what others will not. A transmitter is reading private debts on a dead band, and I want its core.',
    why: 'Tonight it reads yours. Its codes show who else is being sold, so you learn whether this is only about you.',
    how: 'Tune the relay, clone the codes, pull the core. They will hear it go quiet. Take a car, lose every star, then hand me the core.',
  },
  'heights-ransom': {
    who: 'Victor Sato. I advise people in The Heights. One of them has been buying debts, and keeps the record in an archive.',
    why: 'The archive says who stands behind the buyers. You want that name more than I do.',
    how: 'Clone the executive key, blind the grid, copy the archive. Security will call it in. Take a car, lose every star, then deliver it to me.',
  },
  'eastside-dawn': {
    who: 'Luna Reyes. I organize on the Eastside. Our community fund was run through a market ledger and taken.',
    why: 'Somebody paid for all those debts. Follow our fund and you see whose money it was.',
    how: 'Collect the paint and plans, recover the fund, replace the ledger. It will get loud. Take a car, lose every star, then bring the record home.',
  },
};

// The plan talk as dialogue nodes. Every choice only moves the talk on or ends it.
export function planScene(id) {
  const plan = PLANS[id];
  if (!plan) return null;
  const why = { text: 'Why does this matter to me?', next: 'why' };
  const how = { text: 'Walk me through it.', next: 'how' };
  const go = { text: 'I am ready. Let’s go.', next: null };
  return { start: 'who', nodes: {
    who: { text: plan.who, choices: [why, how, go] },
    why: { text: plan.why, choices: [how, go] },
    how: { text: plan.how, choices: [why, go] },
  } };
}

// What you told a fixer (the `memory` of the conversation choice) and what it is worth when the
// contract pays. `cash` and `rep` are fixed here; no model sees or sets them. `if` says when it counts.
export const CHOICES = {
  'after-hours-ledger': {
    'clean-job': { told: 'You told Mara nobody gets hurt.', if: 'quiet', cash: 250, line: 'You kept it quiet. Mara added $250.', missed: 'You promised quiet. Mara noticed.' },
    'payout-first': { told: 'You told Mara the payout comes first.', if: 'fast', cash: 250, line: 'Fast, as promised. Mara added $250.', missed: 'Mara paid what she owed, and nothing more.' },
  },
  'harbor-ghost': {
    'harbor-contract': { told: 'You asked Patch for the container job.', rep: { trust: 1 }, line: 'Patch says you kept your word.' },
    'driving-advice': { told: 'You asked Patch how to handle a stolen car.', rep: { trust: 1 }, line: 'Patch says you kept your word.' },
  },
  'dead-drop-frequency': {
    'protect-sources': { told: 'You told Dex the names stay private.', if: 'quiet', cash: 250, line: 'No name went on air. Dex added $250.', missed: 'Dex kept the names off the air. The noise was yours.' },
  },
  'heights-ransom': {
    'asked-about-debt': { told: 'You asked Victor who owns the debts.', rep: { influence: 1 }, line: 'You asked who owns the debts. Victor sent you the company file.' },
  },
  'eastside-dawn': {
    'fund-for-community': { told: 'You told Luna the fund goes back to the neighborhood.', rep: { community: 3 }, line: 'You brought the whole fund home.' },
  },
};

// The wire after each contract. Agrees with the recorded radio reports.
export const NEWS = {
  'after-hours-ledger': ['Break-in at Mara Chen’s club', 'The club says nothing of value is missing. Three regulars left town before breakfast.'],
  'harbor-ghost': ['Container opened in the harbor', 'Drives with thousands of copied signatures were left at owners’ doors overnight.'],
  'dead-drop-frequency': ['The midnight voice goes silent', 'A frequency that read out private debts is off the air. Nobody knows who has the recordings.'],
  'heights-ransom': ['Quarto Holdings under audit', 'A copied archive ties one company to debts all over the city. Its director says the signature is false.'],
  'eastside-dawn': ['Lights back on in Eastside', 'The community fund is home. The market opens tonight under a new mural.'],
};
export const NEWS_PROTECTED = 'A frequency that read out private debts is off the air. No names were published.';

// Who is who, for the journal. Places come from where they stand, never from here.
export const PEOPLE = {
  'Mara Chen': ['club owner', 'Sold one ledger three times. Your name turned up on it.'],
  'Patch': ['mechanic', 'Fixes engines and knows what comes through the harbor.'],
  'Dex Holloway': ['pirate broadcaster', 'Puts on air what others will not.'],
  'Victor Sato': ['executive fixer', 'Advises the people who own things.'],
  'Luna Reyes': ['community organizer', 'Fights for the Eastside fund.'],
};

const spoken = line => line.slice(line.indexOf('“') + 1, line.lastIndexOf('”'));
const fromLead = (from, line, i) => ({ from, text: spoken(line), clip: 'lead.' + i });
const ROOK = createConversationSystem().scripts.Rook.opening;

// The phone calls, each made once. `clip` is a recorded line; a call without one is only read.
export const CALLS = {
  'rook-car': { from: 'Rook', text: ROOK + ' Parked cars are free. Take one with a driver in it and the police will care.', clip: 'conv.rook.opening' },
  'lead-1': fromLead('Patch', LEADS[1], 1),
  'lead-2': fromLead('Dex Holloway', LEADS[2], 2),
  'lead-3': fromLead('Victor Sato', LEADS[3], 3),
  'lead-4': fromLead('Luna Reyes', LEADS[4], 4),
  'dex-first-star': { from: 'Dex Holloway', text: 'They lost you. Do not go back to where they saw you last.' },
  'luna-final': fromLead('Luna Reyes', FINAL_LEAD, LEADS.length),
};
