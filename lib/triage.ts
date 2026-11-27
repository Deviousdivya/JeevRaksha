import type { IncidentType, Priority } from "./types.ts";

export interface TriageInput {
  type: IncidentType;
  species: string;
  description: string;
}

export interface TriageResult {
  priority: Priority;
  score: number;
  reasons: string[];
  advice: string[];
  /** minutes an NGO has to accept before the case escalates */
  slaMinutes: number;
}

const BASE: Record<IncidentType, number> = {
  injured: 45,
  trapped: 50,
  attacked: 55,
  sick: 30,
  abandoned: 20,
  other: 15,
};

/** [regex, weight, human-readable reason] */
const SIGNALS: [RegExp, number, string][] = [
  [/bleed|blood|haemorrhag|hemorrhag/i, 25, "Active bleeding reported"],
  [/unconscious|not moving|can'?t move|cannot move|paraly|collaps/i, 25, "Animal is unresponsive or cannot move"],
  [/not breathing|gasping|struggling to breathe|choking/i, 30, "Breathing difficulty"],
  [/hit by|run over|accident|vehicle|car |truck|bike/i, 20, "Likely vehicle collision"],
  [/fracture|broken|bone|limp/i, 12, "Suspected fracture or limb injury"],
  [/burn|fire|acid/i, 20, "Burns reported"],
  [/poison|foam|vomit|seizure|convuls/i, 22, "Possible poisoning or neurological signs"],
  [/well|drown|water|canal|flood/i, 18, "Animal in water or a well"],
  [/highway|main road|traffic|railway|track/i, 10, "Located in a high-traffic hazard zone"],
  [/maggot|open wound|pus|infect/i, 10, "Open or infected wound"],
  [/puppy|kitten|calf|chick|newborn|fledgling|baby|young/i, 10, "Young animal - higher vulnerability"],
  [/pregnan|labou?r|giving birth/i, 12, "Pregnancy or birthing complication"],
  [/rabies|rabid|aggressive|biting/i, 8, "Possible rabies or aggression - handle with care"],
  [/stable|walking|eating|drinking|ok now|slightly/i, -12, "Animal appears mobile and eating"],
];

const SPECIES_BOOST: Record<string, [number, string]> = {
  cow: [8, "Large animal - needs specialised transport"],
  buffalo: [8, "Large animal - needs specialised transport"],
  horse: [8, "Large animal - needs specialised transport"],
  monkey: [6, "Wildlife - forest department coordination may be needed"],
  bird: [4, "Birds deteriorate quickly from stress"],
  snake: [6, "Wildlife - use a trained snake handler"],
  wildlife: [8, "Wildlife - forest department coordination may be needed"],
};

export function priorityFromScore(score: number): Priority {
  if (score >= 75) return "critical";
  if (score >= 55) return "high";
  if (score >= 35) return "medium";
  return "low";
}

export const SLA_MINUTES: Record<Priority, number> = { critical: 5, high: 15, medium: 30, low: 60 };

export function triage(input: TriageInput): TriageResult {
  let score = BASE[input.type] ?? 15;
  const reasons: string[] = [`Incident type: ${input.type}`];
  const text = input.description || "";

  for (const [re, w, why] of SIGNALS) {
    if (re.test(text)) {
      score += w;
      if (w > 0) reasons.push(why);
      else reasons.push(why);
    }
  }
  const boost = SPECIES_BOOST[input.species.toLowerCase()];
  if (boost) {
    score += boost[0];
    reasons.push(boost[1]);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const priority = priorityFromScore(score);

  const advice = [
    "Do not attempt a dangerous rescue yourself - keep a safe distance.",
    "Do not feed, force water, or move the animal unless it is in immediate traffic danger.",
  ];
  if (priority === "critical" || priority === "high") {
    advice.push("Keep the area quiet, keep people and dogs away, and stay reachable by phone.");
  }
  if (/bleed|blood/i.test(text)) advice.push("If safe, a clean cloth may be placed lightly over the wound - do not tie it tightly.");
  if (input.type === "trapped") advice.push("Do not pull or cut the animal free; wait for trained rescuers.");
  if (/rabies|aggressive|biting/i.test(text) || input.species.toLowerCase() === "snake") {
    advice.push("Do NOT touch this animal - bites or scratches can be dangerous.");
  }

  return { priority, score, reasons, advice, slaMinutes: SLA_MINUTES[priority] };
}
