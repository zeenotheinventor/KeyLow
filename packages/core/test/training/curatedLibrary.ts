import { readFileSync } from "node:fs";
import path from "node:path";

import { exerciseMuscleEntrySchema } from "../../src/schemas";
import { EQUIPMENT } from "../../src/training";

import type { ExerciseMuscleEntry } from "../../src/schemas";
import type { Equipment, ExerciseMechanic, SuggestExercise } from "../../src/training";

/*
 * The curated exercise library of `packages/db/data/exercises/exercises.curated.csv`, which is the library
 * production holds, read as `SuggestExercise` rows. The id is the source_ref, so a test can name an
 * exercise by the import key. The first five columns never hold a comma or a quote, so a split reads them,
 * and the override note after them is not needed.
 */

const CURATED_FILE = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "db",
  "data",
  "exercises",
  "exercises.curated.csv",
);

const equipmentOf = (value: string | undefined): Equipment => {
  const found = EQUIPMENT.find((each) => each === value);
  if (found === undefined) {
    throw new Error("The curated file holds an equipment that is not in the list");
  }
  return found;
};

const mechanicOf = (value: string | undefined): ExerciseMechanic => {
  if (value === "compound" || value === "isolation") {
    return value;
  }
  throw new Error("The curated file holds a mechanic that is not compound or isolation");
};

const musclesOf = (cell: string | undefined): ExerciseMuscleEntry[] =>
  (cell ?? "").split(";").map((entry) => {
    const [muscle_id, role, weight] = entry.split(":");
    return exerciseMuscleEntrySchema.parse({ muscle_id, role, weight: Number(weight) });
  });

const [, ...ROWS] = readFileSync(CURATED_FILE, "utf8").split("\n").filter(Boolean);

/** Every curated exercise, in the order of the file. */
export const CURATED_LIBRARY: readonly (SuggestExercise & { source_ref: string })[] = ROWS.map(
  (line) => {
    const [sourceRef = "", name = "", equipment, mechanic, muscles] = line.split(",");
    return {
      id: sourceRef,
      source_ref: sourceRef,
      name,
      equipment: equipmentOf(equipment),
      mechanic: mechanicOf(mechanic),
      muscles: musclesOf(muscles),
    };
  },
);
