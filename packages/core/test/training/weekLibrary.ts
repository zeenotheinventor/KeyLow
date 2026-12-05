import type { ExerciseMuscleEntry } from "../../src/schemas";
import type { Equipment, ExerciseMechanic, MuscleId, SuggestExercise } from "../../src/training";

/*
 * A small hand-written library for the week builder tests: made-up exercises with literal ids, names and
 * muscle maps, on barbell, dumbbell and EZ bar. Every day kind has something to pick on barbell and on
 * dumbbell. The library has no EZ bar exercise for a lower body day, and two exercises (the deadlift and
 * the thruster) that only a full body day can hold, because their primary muscles span the upper and lower
 * body. Nothing here comes from a person's data.
 */

const primary = (muscle_id: MuscleId, weight = 1): ExerciseMuscleEntry => ({
  muscle_id,
  role: "primary",
  weight,
});

const secondary = (muscle_id: MuscleId, weight = 0.5): ExerciseMuscleEntry => ({
  muscle_id,
  role: "secondary",
  weight,
});

const exercise = (
  id: string,
  name: string,
  equipment: Equipment,
  mechanic: ExerciseMechanic,
  muscles: readonly ExerciseMuscleEntry[],
): SuggestExercise => ({ id, name, equipment, mechanic, muscles });

const BARBELL_EXERCISES: readonly SuggestExercise[] = [
  exercise("00000002-0000-4000-8000-000000000001", "Barbell Bench Press", "barbell", "compound", [
    primary("chest_upper"),
    primary("chest_lower"),
    secondary("delt_front"),
    secondary("triceps"),
  ]),
  exercise("00000002-0000-4000-8000-000000000002", "Barbell Row", "barbell", "compound", [
    primary("lats"),
    primary("traps_mid"),
    secondary("biceps"),
    secondary("delt_rear"),
  ]),
  exercise(
    "00000002-0000-4000-8000-000000000003",
    "Barbell Overhead Press",
    "barbell",
    "compound",
    [primary("delt_front"), secondary("delt_side"), secondary("triceps")],
  ),
  exercise("00000002-0000-4000-8000-000000000004", "Barbell Back Squat", "barbell", "compound", [
    primary("quads"),
    primary("glute_max"),
    secondary("hamstrings"),
    secondary("adductors"),
  ]),
  exercise(
    "00000002-0000-4000-8000-000000000005",
    "Barbell Romanian Deadlift",
    "barbell",
    "compound",
    [primary("hamstrings"), primary("glute_max"), primary("lower_back")],
  ),
  exercise("00000002-0000-4000-8000-000000000006", "Barbell Front Squat", "barbell", "compound", [
    primary("quads"),
    primary("abs"),
    secondary("glute_max"),
  ]),
  exercise("00000002-0000-4000-8000-000000000007", "Barbell Curl", "barbell", "isolation", [
    primary("biceps"),
    secondary("forearms"),
  ]),
  exercise("00000002-0000-4000-8000-000000000008", "Barbell Deadlift", "barbell", "compound", [
    primary("lower_back"),
    primary("glute_max"),
    primary("hamstrings"),
    primary("traps_upper"),
    secondary("lats"),
  ]),
  exercise("00000002-0000-4000-8000-000000000009", "Barbell Calf Raise", "barbell", "isolation", [
    primary("calves"),
  ]),
  exercise("00000002-0000-4000-8000-00000000000a", "Barbell Shrug", "barbell", "isolation", [
    primary("traps_upper"),
  ]),
];

const DUMBBELL_EXERCISES: readonly SuggestExercise[] = [
  exercise("00000002-0000-4000-8000-000000000011", "Dumbbell Bench Press", "dumbbell", "compound", [
    primary("chest_upper"),
    primary("chest_lower"),
    secondary("triceps"),
  ]),
  exercise("00000002-0000-4000-8000-000000000012", "Dumbbell Row", "dumbbell", "compound", [
    primary("lats"),
    secondary("traps_mid"),
    secondary("biceps"),
  ]),
  exercise(
    "00000002-0000-4000-8000-000000000013",
    "Dumbbell Shoulder Press",
    "dumbbell",
    "compound",
    [primary("delt_front"), primary("delt_side"), secondary("triceps")],
  ),
  exercise("00000002-0000-4000-8000-000000000014", "Goblet Squat", "dumbbell", "compound", [
    primary("quads"),
    primary("glute_max"),
    secondary("adductors"),
  ]),
  exercise("00000002-0000-4000-8000-000000000015", "Dumbbell Lunge", "dumbbell", "compound", [
    primary("quads"),
    primary("glute_med"),
    secondary("glute_max"),
  ]),
  exercise(
    "00000002-0000-4000-8000-000000000016",
    "Dumbbell Romanian Deadlift",
    "dumbbell",
    "compound",
    [primary("hamstrings"), primary("glute_max"), secondary("lower_back")],
  ),
  exercise("00000002-0000-4000-8000-000000000017", "Dumbbell Curl", "dumbbell", "isolation", [
    primary("biceps"),
  ]),
  exercise(
    "00000002-0000-4000-8000-000000000018",
    "Dumbbell Triceps Extension",
    "dumbbell",
    "isolation",
    [primary("triceps")],
  ),
  exercise(
    "00000002-0000-4000-8000-000000000019",
    "Dumbbell Lateral Raise",
    "dumbbell",
    "isolation",
    [primary("delt_side")],
  ),
  exercise(
    "00000002-0000-4000-8000-00000000001a",
    "Dumbbell Rear Delt Raise",
    "dumbbell",
    "isolation",
    [primary("delt_rear"), secondary("traps_mid")],
  ),
  exercise("00000002-0000-4000-8000-00000000001b", "Dumbbell Calf Raise", "dumbbell", "isolation", [
    primary("calves"),
  ]),
  exercise("00000002-0000-4000-8000-00000000001c", "Dumbbell Hip Thrust", "dumbbell", "compound", [
    primary("glute_max"),
    primary("glute_med"),
    secondary("hamstrings"),
  ]),
  exercise("00000002-0000-4000-8000-00000000001d", "Dumbbell Wrist Curl", "dumbbell", "isolation", [
    primary("forearms"),
  ]),
  exercise("00000002-0000-4000-8000-00000000001e", "Dumbbell Thruster", "dumbbell", "compound", [
    primary("quads"),
    primary("delt_front"),
    secondary("glute_max"),
  ]),
  exercise("00000002-0000-4000-8000-00000000001f", "Dumbbell Fly", "dumbbell", "isolation", [
    primary("chest_upper"),
    secondary("delt_front"),
  ]),
  exercise("00000002-0000-4000-8000-000000000020", "Dumbbell Shrug", "dumbbell", "isolation", [
    primary("traps_upper"),
  ]),
  exercise("00000002-0000-4000-8000-000000000021", "Dumbbell Sumo Squat", "dumbbell", "compound", [
    primary("adductors"),
    primary("glute_max"),
  ]),
];

/** The only EZ bar exercises: an arm each, and nothing for the lower body. */
export const EZ_BAR_EXERCISES: readonly SuggestExercise[] = [
  exercise("00000002-0000-4000-8000-000000000031", "EZ Bar Curl", "ez_bar", "isolation", [
    primary("biceps"),
    secondary("forearms"),
  ]),
  exercise("00000002-0000-4000-8000-000000000032", "EZ Bar Skullcrusher", "ez_bar", "isolation", [
    primary("triceps"),
  ]),
];

/** Barbell, dumbbell and EZ bar exercises. */
export const WEEK_LIBRARY: readonly SuggestExercise[] = [
  ...BARBELL_EXERCISES,
  ...DUMBBELL_EXERCISES,
  ...EZ_BAR_EXERCISES,
];

/**
 * Three exercises that each work three muscles at full weight, the other two as secondary muscles. One day
 * of them takes each of the three to 12 sets with 4 sets an exercise, past where Productive starts.
 */
export const SHARED_MUSCLE_LIBRARY: readonly SuggestExercise[] = [
  exercise("00000002-0000-4000-8000-000000000041", "Shared One", "dumbbell", "isolation", [
    primary("biceps"),
    secondary("triceps", 1),
    secondary("calves", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000042", "Shared Two", "dumbbell", "isolation", [
    primary("triceps"),
    secondary("biceps", 1),
    secondary("calves", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000043", "Shared Three", "dumbbell", "isolation", [
    primary("calves"),
    secondary("biceps", 1),
    secondary("triceps", 1),
  ]),
];

/**
 * Five isolation exercises that chain across a three day week (upper, lower, full body) at 4 sets each.
 * The three upper exercises give quads and calves 12 sets on day one, so the lower day finds nothing to
 * pick and is filled fresh. The two lower exercises then give lats 8 more sets, which takes lats to 12
 * only if the fresh day's sets count towards the week.
 */
export const CREDIT_CHAIN_LIBRARY: readonly SuggestExercise[] = [
  exercise("00000002-0000-4000-8000-000000000051", "Chain Biceps", "dumbbell", "isolation", [
    primary("biceps"),
    secondary("quads", 1),
    secondary("calves", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000052", "Chain Triceps", "dumbbell", "isolation", [
    primary("triceps"),
    secondary("quads", 1),
    secondary("calves", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000053", "Chain Lats", "dumbbell", "isolation", [
    primary("lats"),
    secondary("quads", 1),
    secondary("calves", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000054", "Chain Quads", "dumbbell", "isolation", [
    primary("quads"),
    secondary("lats", 1),
  ]),
  exercise("00000002-0000-4000-8000-000000000055", "Chain Calves", "dumbbell", "isolation", [
    primary("calves"),
    secondary("lats", 1),
  ]),
];
