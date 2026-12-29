import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe
} from "firebase/firestore";
import {
  normalizeBodyWeightEntry,
  sortBodyWeightsAsc,
  type BodyWeightEntry
} from "./bodyWeight";
import { db } from "./firebase";

function bodyWeightsColRef(uid: string) {
  return collection(db, "users", uid, "bodyWeights");
}

function bodyWeightDocRef(uid: string, date: string) {
  return doc(db, "users", uid, "bodyWeights", date);
}

function bodyWeightsStorageKey(uid: string): string {
  return `health_note_body_weights_v1_${uid}`;
}

function dedupeByDateAsc(entries: BodyWeightEntry[]): BodyWeightEntry[] {
  const byDate = new Map<string, BodyWeightEntry>();
  entries.forEach((entry) => {
    const existing = byDate.get(entry.date);
    if (!existing || entry.updatedAt >= existing.updatedAt) {
      byDate.set(entry.date, entry);
    }
  });
  return sortBodyWeightsAsc(Array.from(byDate.values()));
}

export function loadLocalBodyWeights(uid: string): BodyWeightEntry[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(bodyWeightsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .map((item) => normalizeBodyWeightEntry(item))
      .filter((e): e is BodyWeightEntry => e !== null);
    return dedupeByDateAsc(valid);
  } catch {
    return [];
  }
}

export function saveLocalBodyWeights(uid: string, list: BodyWeightEntry[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      bodyWeightsStorageKey(uid),
      JSON.stringify(dedupeByDateAsc(list))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function subscribeBodyWeights(
  uid: string,
  onData: (list: BodyWeightEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    bodyWeightsColRef(uid),
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeBodyWeightEntry({ ...d.data(), date: d.id }))
        .filter((e): e is BodyWeightEntry => e !== null);
      onData(sortBodyWeightsAsc(items));
    },
    (err) => onError(err)
  );
}

export async function saveBodyWeightDoc(
  uid: string,
  entry: BodyWeightEntry
): Promise<void> {
  const normalized = normalizeBodyWeightEntry({
    ...entry,
    updatedAt: new Date().toISOString()
  });
  if (!normalized) throw new Error("유효하지 않은 체중 기록입니다.");
  await setDoc(bodyWeightDocRef(uid, normalized.date), normalized);
}

export async function deleteBodyWeightDoc(
  uid: string,
  date: string
): Promise<void> {
  await deleteDoc(bodyWeightDocRef(uid, date));
}
