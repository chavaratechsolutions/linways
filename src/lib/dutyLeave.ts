import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getEffectiveLeaveYear } from "@/lib/constants";

/**
 * Parses and validates an additional Duty Leave day count (non-negative, supports 0.5 steps).
 * Returns null if the input is negative or not a finite number.
 */
export function parseAdditionalDutyLeaveInput(rawValue: string): number | null {
    const trimmed = rawValue.trim();
    if (trimmed === "") return 0;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return parsed;
}

/**
 * Persists a user's year-scoped additional Duty Leave allowance on their user document.
 */
export async function saveExtraDutyLeaves(
    userId: string,
    extraDays: number,
    year: number = getEffectiveLeaveYear()
): Promise<void> {
    if (!db) {
        throw new Error("Firestore is not initialized.");
    }
    await updateDoc(doc(db, "users", userId), {
        extraDutyLeaves: extraDays,
        extraDutyLeavesYear: year,
        updatedAt: serverTimestamp(),
    });
}
