import {
  acceptCase,
  addTreatment,
  advanceCase,
  assignResources,
  submitCase,
} from "./engine.ts";
import { SLA_MINUTES } from "./triage.ts";
import type { AppState, Org } from "./types.ts";

export const CITY_CENTER: [number, number] = [12.9716, 77.5946];
/** Neutral starting view for pickers: the whole country, so nobody is shown someone else's city. */
export const INDIA_CENTER: [number, number] = [22.6, 79.0];

export const SEED_ORGS: Org[] = [
  { id: "ngo-1", name: "Paws & Hearts Rescue", kind: "ngo", lat: 12.9352, lng: 77.6245, verified: true, available: true, species: ["dog", "cat", "cow", "bird"], rescuers: ["Arjun", "Meera", "Imran"], vehicles: ["Ambulance KA-01-AB-1204", "Rescue Van KA-03-CD-8841"], registration: "KA/NGO/2016/0412" },
  { id: "ngo-2", name: "Cauvery Wildlife Aid", kind: "ngo", lat: 13.0358, lng: 77.597, verified: true, available: true, species: ["wildlife", "snake", "monkey", "bird", "all"], rescuers: ["Kiran", "Lakshmi"], vehicles: ["Wildlife Truck KA-05-EF-3310"], registration: "KA/NGO/2012/0187" },
  { id: "ngo-3", name: "Street Strays Foundation", kind: "ngo", lat: 12.9141, lng: 77.5106, verified: true, available: true, species: ["dog", "cat", "other"], rescuers: ["Sana", "Rohit"], vehicles: ["Rescue Van KA-02-GH-5521"], registration: "KA/NGO/2019/0933" },
  { id: "ngo-4", name: "Gau Seva Samiti", kind: "ngo", lat: 13.0, lng: 77.69, verified: true, available: true, species: ["cow", "buffalo", "horse", "other"], rescuers: ["Venkat", "Prakash"], vehicles: ["Cattle Carrier KA-04-JK-7712"], registration: "KA/NGO/2010/0055" },
  { id: "ngo-5", name: "New Leaf Animal Care", kind: "ngo", lat: 12.98, lng: 77.55, verified: false, available: true, species: ["dog", "cat"], rescuers: ["Neha"], vehicles: ["Scooter Rescue KA-01-LM-0099"], registration: "PENDING-2026-118", contactName: "Neha Rao", email: "neha@newleaf.example", phone: "+91 98450 11223", address: "Rajajinagar 2nd Block, Bengaluru, Karnataka 560010", createdAt: Date.now() - 86_400_000 },
  { id: "vet-1", name: "Dr. Rao Animal Hospital", kind: "vet", lat: 12.9719, lng: 77.6412, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "KSVC/VET/4471" },
  { id: "vet-2", name: "Sunrise Veterinary Clinic", kind: "vet", lat: 12.9279, lng: 77.5826, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "KSVC/VET/5120" },
  { id: "vet-3", name: "Wildlife Vet Unit (Govt.)", kind: "vet", lat: 13.0067, lng: 77.5696, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "GOVT/WL/0021" },
  { id: "sh-1", name: "Karuna Animal Shelter", kind: "shelter", lat: 12.8452, lng: 77.6602, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "KA/SH/2014/0210" },
  { id: "sh-2", name: "Vanya Wildlife Sanctuary Centre", kind: "shelter", lat: 13.1, lng: 77.55, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "GOVT/FD/0007" },
  { id: "gov-1", name: "Animal Welfare Board - Karnataka", kind: "authority", lat: 12.9784, lng: 77.5912, verified: true, available: true, species: ["all"], rescuers: [], vehicles: [], registration: "GOVT/AWB/KA" },
];

const MIN = 60_000;

/** Build a realistic starting dataset relative to `now` so timers and history look alive. */
export function buildSeed(now: number): AppState {
  let s: AppState = { cases: [], orgs: SEED_ORGS.map((o) => ({ ...o })), notifications: [], audit: [] };

  const run = (
    t0: number,
    input: Parameters<typeof submitCase>[1],
    steps: { at: number; fn: (st: AppState, id: string) => AppState }[],
  ) => {
    const r = submitCase(s, input, t0);
    s = r.state;
    for (const step of steps) s = step.fn(s, r.caseId);
  };
  const orgOf = (st: AppState, id: string) => st.cases.find((c) => c.id === id)!.orgId!;

  // 1) Fully closed case from this morning
  run(
    now - 6 * 60 * MIN,
    { species: "dog", type: "injured", description: "Street dog hit by a vehicle near the flyover, bleeding from hind leg and unable to walk.", lat: 12.9345, lng: 77.6101, landmark: "Koramangala flyover", reporterName: "Ananya", reporterContact: "seed-1" },
    [
      { at: 0, fn: (st, id) => acceptCase(st, id, orgOf(st, id), now - 6 * 60 * MIN + 4 * MIN) },
      { at: 0, fn: (st, id) => assignResources(st, id, "Arjun", "Ambulance KA-01-AB-1204", "Paws & Hearts Rescue", now - 6 * 60 * MIN + 6 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Paws & Hearts Rescue", now - 6 * 60 * MIN + 25 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Paws & Hearts Rescue", now - 5 * 60 * MIN) },
      { at: 0, fn: (st, id) => addTreatment(st, id, st.cases.find((c) => c.id === id)!.vetId!, { diagnosis: "Fractured tibia, deep laceration", treatment: "Wound cleaning, splint, sutures", medicines: "Amoxicillin 250mg, Meloxicam", recovery: "stable" }, now - 4.5 * 60 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Dr. Rao Animal Hospital", now - 4 * 60 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Paws & Hearts Rescue", now - 90 * MIN, "shelter") },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Karuna Animal Shelter", now - 60 * MIN) },
    ],
  );

  // 2) In veterinary treatment
  run(
    now - 3 * 60 * MIN,
    { species: "cat", type: "sick", description: "Kitten with maggot-infested open wound on the back, very weak and not eating.", lat: 12.9698, lng: 77.6405, landmark: "Indiranagar 100ft Rd", reporterName: "Rahul", reporterContact: "seed-2" },
    [
      { at: 0, fn: (st, id) => acceptCase(st, id, orgOf(st, id), now - 3 * 60 * MIN + 9 * MIN) },
      { at: 0, fn: (st, id) => assignResources(st, id, "Meera", "Rescue Van KA-03-CD-8841", "Paws & Hearts Rescue", now - 3 * 60 * MIN + 12 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Paws & Hearts Rescue", now - 2.5 * 60 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Paws & Hearts Rescue", now - 2 * 60 * MIN) },
      { at: 0, fn: (st, id) => addTreatment(st, id, st.cases.find((c) => c.id === id)!.vetId!, { diagnosis: "Myiasis (maggot wound), dehydration", treatment: "Maggot removal, IV fluids", medicines: "Ivermectin, Ringer lactate", recovery: "improving" }, now - 100 * MIN) },
    ],
  );

  // 3) Rescue in progress (large animal on highway)
  run(
    now - 40 * MIN,
    { species: "cow", type: "trapped", description: "Cow stuck in a drainage canal near the main road, struggling and unable to climb out.", lat: 13.0, lng: 77.68, landmark: "Hennur main road", reporterName: "Priya", reporterContact: "seed-3" },
    [
      { at: 0, fn: (st, id) => acceptCase(st, id, orgOf(st, id), now - 36 * MIN) },
      { at: 0, fn: (st, id) => assignResources(st, id, "Venkat", "Cattle Carrier KA-04-JK-7712", "Gau Seva Samiti", now - 33 * MIN) },
      { at: 0, fn: (st, id) => advanceCase(st, id, "Gau Seva Samiti", now - 20 * MIN) },
    ],
  );

  // 4) Freshly assigned, waiting on resources
  run(
    now - 12 * MIN,
    { species: "bird", type: "injured", description: "Crow with a broken wing sitting on the pavement, can't fly.", lat: 12.9507, lng: 77.5849, landmark: "Jayanagar 4th Block", reporterName: "Sneha", reporterContact: "seed-4" },
    [{ at: 0, fn: (st, id) => acceptCase(st, id, orgOf(st, id), now - 8 * MIN) }],
  );

  // 5) Critical case nobody responded to -> shows escalation. Left overdue on purpose.
  run(
    now - (SLA_MINUTES.critical + 3) * MIN,
    { species: "dog", type: "attacked", description: "Dog attacked by a pack, heavily bleeding and unconscious near the bus stop.", lat: 12.9141, lng: 77.5106, landmark: "Kengeri bus stand", reporterName: "Vikram", reporterContact: "seed-5" },
    [],
  );

  // 6) Suspicious duplicate/spam-style report for admin review
  run(
    now - 25 * MIN,
    { species: "dog", type: "other", description: "test test", lat: 12.99, lng: 77.6, landmark: "", reporterName: "Anonymous", reporterContact: "seed-6" },
    [],
  );

  // Everything here is sample data: admins can remove it in one click once real organisations join.
  s = { ...s, orgs: s.orgs.map((o) => ({ ...o, demo: true })), cases: s.cases.map((c) => ({ ...c, demo: true })) };
  return s;
}
