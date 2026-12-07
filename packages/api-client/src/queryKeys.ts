import type { BodyMeasurementKind } from "@keylow/core/weight";

export const keys = {
  profiles: {
    all: ["profiles"] as const,
    detail: (id: string) => ["profiles", id] as const,
    termsAcceptance: ["profiles", "terms-acceptance"] as const,
    targets: ["profiles", "targets"] as const,
    timeZone: ["profiles", "time-zone"] as const,
    /** The weight unit the signed in user's profile shows loads in, `kg` or `lb`. */
    weightUnit: ["profiles", "weight-unit"] as const,
    /** What the setup wizard starts from: set up or not, the stats, the active program, the latest weigh-in. Health data, never persisted. */
    setupState: ["profiles", "setup-state"] as const,
  },
  /**
   * The program reads: the summary the program screen shows, and the two histories behind its charts. They
   * are health data and a family of their own, outside `profiles` and the lists the mobile app keeps
   * offline, so the program screen may show its loading state without a connection. A history is keyed by
   * its number of weeks and nothing else, so two ranges never share an entry. Every key sits under
   * `["program"]`, so one invalidation of `keys.program.all` refreshes all three.
   */
  program: {
    all: ["program"] as const,
    summary: ["program", "summary"] as const,
    expenditureHistory: (weeks: number) => ["program", "expenditure-history", weeks] as const,
    targetsHistory: (weeks: number) => ["program", "targets-history", weeks] as const,
    /** The targets history with the rows that held for no days kept, which holds other rows than `targetsHistory`. */
    targetsHistoryWithZeroDayRows: (weeks: number) =>
      ["program", "targets-history-with-zero-day-rows", weeks] as const,
  },
  /**
   * The achievements read: the stats snapshot, the held achievements and the freeze ledger behind the
   * engine's run. Health data, a family of its own outside every list a persisted cache keeps, so
   * nothing about it is stored on the device.
   */
  achievements: {
    all: ["achievements"] as const,
    state: ["achievements", "state"] as const,
  },
  foods: {
    all: ["foods"] as const,
    detail: (id: string) => ["foods", id] as const,
    portions: (id: string) => ["foods", id, "portions"] as const,
    search: (q: string) => ["foods", "search", q] as const,
    offSearch: (q: string) => ["foods", "off-search", q] as const,
    barcode: (code: string) => ["foods", "barcode", code] as const,
    own: ["foods", "own"] as const,
    favourites: ["foods", "favourites"] as const,
  },
  /**
   * That a branded food was asked of `off-product` to refresh its portions, so it is asked once while the app
   * runs. A family of its own, outside `foods`, because a foods invalidation would ask again. The code is the
   * food's Open Food Facts code. Never persisted.
   */
  offRefresh: (code: string) => ["off-refresh", code] as const,
  /**
   * The recipe reads. A family of its own, outside `diary` and the lists a persisted cache keeps, so
   * nothing about a recipe is stored on the device by the diary cache. Every key sits under
   * `["recipes"]`, so one invalidation of `keys.recipes.all` refreshes the library, a recipe and a search.
   * `archived` says whether archived recipes are included besides the live ones.
   */
  recipes: {
    all: ["recipes"] as const,
    list: (archived: boolean) => ["recipes", "list", archived] as const,
    detail: (id: string) => ["recipes", "detail", id] as const,
    /** What "Refresh ingredients" would change in one recipe. Read afresh each time, never persisted. */
    refresh: (id: string) => ["recipes", "refresh", id] as const,
    search: (q: string, archived = false) => ["recipes", "search", q, archived] as const,
    /** The live favourite recipes, newest first. Under `all`, so archiving a recipe refreshes it. */
    favourites: ["recipes", "favourites"] as const,
  },
  /**
   * The shopping list reads (ADR 0003, Amendment 15). A family of its own, outside `recipes` and the
   * lists a persisted cache keeps, so nothing about the list is stored on the device: changing the list
   * needs a connection. Every key sits under `["shopping-list"]`, so one invalidation of
   * `keys.shoppingList.all` refreshes the list and the recipes read for it.
   */
  shoppingList: {
    all: ["shopping-list"] as const,
    /** Every item of the signed in user's list, ticked ones included, in list order. */
    items: ["shopping-list", "items"] as const,
    /** The recipes the add dialog reads, with their ingredients, by their ids in the order given. */
    sources: (recipeIds: readonly string[]) => ["shopping-list", "sources", ...recipeIds] as const,
    /** The recipes and foods the add screen for a plan reads, by their ids. Which are which is part of the key. */
    planSources: (recipeIds: readonly string[], foodIds: readonly string[]) =>
      ["shopping-list", "plan-sources", [...recipeIds], [...foodIds]] as const,
  },
  /**
   * The palate reads (ADR 0003, Amendment 22): what the person stated and what the diary says they
   * eat. Health data, so a family of its own, outside every list a persisted cache keeps: nothing
   * about the palate is stored on the device. Every key sits under `["palate"]`, so one invalidation of
   * `keys.palate.all` refreshes both.
   */
  palate: {
    all: ["palate"] as const,
    /** The person's stated dislikes and allergies and their "not true" corrections. */
    preferences: ["palate", "preferences"] as const,
    /** What the person eats most over the last 90 days, one row per food or recipe. */
    stats: ["palate", "stats"] as const,
    /** How many of the last 90 days have anything logged. */
    loggedDays: ["palate", "logged-days"] as const,
    /** The foods the stats are about, by their ids in sorted order, so the same foods are the same key. */
    foods: (foodIds: readonly string[]) => ["palate", "foods", ...[...foodIds].sort()] as const,
  },
  /**
   * The meal plan reads (ADR 0003, Amendment 22): the person's plans with their days and items, and the
   * repeat limit they chose. A plan says what a person intends to eat, so it is health data, with a family of
   * its own outside every list a persisted cache keeps: nothing about a plan is stored on the device. Every
   * key sits under `["meal-plans"]`, so one invalidation of `keys.mealPlans.all` refreshes both.
   */
  mealPlans: {
    all: ["meal-plans"] as const,
    /** The plans that are not archived, with their days and items. */
    list: ["meal-plans", "list"] as const,
    /** The most times one recipe may appear in a week's plan, as the person chose it. */
    repeatLimit: ["meal-plans", "repeat-limit"] as const,
  },
  /**
   * The training reads. Unlike `recipes` and `weighIns`, these are persisted on mobile: the mobile app
   * keeps each family below by its prefix (`setsAll`, `activeRoutine`, `weekSessionsAll`), so heat, the
   * plan and the week open without a connection. The exercise search and the exercise read, at the
   * end of the family, are not persisted and sit under none of these prefixes. A key holds dates and
   * fixed words only, never a set value, a load or a muscle (the exercise search holds the text the
   * person typed, in memory only). What is stored is rows: heat, volume and the comparison are
   * worked out from them at read time, so they are never stale. Every key sits under `["training"]`.
   * `windowStart` and `weekStart` are `YYYY-MM-DD`, and `weekStart` is the Monday.
   *
   * The session reads follow the same rule. `session(id)`, under the `sessionsAll` prefix, and
   * `activeSession` are persisted on mobile, so a session in progress opens without a connection:
   * what is stored is the session row with its sets, and nothing worked out from them. `lastPerformance`
   * is not persisted, since it is only read while logging, which needs a connection. A session or
   * exercise id is the only thing those keys carry besides fixed words.
   *
   * The history list follows it as well: `history(weekStart)` and `historyList`, under the `historyAll`
   * prefix, are persisted on mobile so the list opens without a connection. What is stored is the
   * sessions with their sets, and the summaries run at read time. A key holds a date and fixed words only.
   *
   * The routine reads follow it too. `routines(archived)`, under `routinesAll`, and `routine(id)`, under
   * `routineAll`, are persisted on mobile so the routines open without a connection. A routine key
   * carries a flag or a routine id besides fixed words, never a routine name or an exercise. The
   * routines are written only with a connection: nothing is queued or replayed from storage.
   *
   * The accepted suggestions follow the same rule. `acceptedSuggestions(weekStart)`, under the
   * `acceptedSuggestionsAll` prefix, is persisted on mobile as rows, so the projection counts what the
   * user accepted into a day without a connection. Accepting and undoing need one.
   */
  training: {
    all: ["training"] as const,
    /** The prefix of every `sets` key. */
    setsAll: ["training", "sets"] as const,
    /** The live sets from `windowStart` on, to the end of the day they were read. Keyed by the day, never by a time. */
    sets: (windowStart: string) => ["training", "sets", windowStart] as const,
    /** The active routine with its days, exercises and muscle maps, or null when there is none. */
    activeRoutine: ["training", "active-routine"] as const,
    /** Whether the signed in user has any live session at all: a yes or no, never a session. Persisted on mobile. */
    hasLoggedSession: ["training", "has-logged-session"] as const,
    /** The prefix of every `weekSessions` key. */
    weekSessionsAll: ["training", "week-sessions"] as const,
    /** The live sessions of the week that starts on `weekStart`, each with its live sets. */
    weekSessions: (weekStart: string) => ["training", "week-sessions", weekStart] as const,
    /**
     * The prefix of every `history` key, and of `historyList`. The history list is persisted on mobile,
     * as rows: the summaries are worked out from them at read time, so they are never stale.
     */
    historyAll: ["training", "history"] as const,
    /** The live sessions of the week that starts on `weekStart`, newest first, each with its routine day's name and its live sets. */
    history: (weekStart: string) => ["training", "history", weekStart] as const,
    /** The history list as one infinite read whose pages are weeks, newest week first. */
    historyList: ["training", "history", "list"] as const,
    /** The prefix of every `session` key. */
    sessionsAll: ["training", "sessions"] as const,
    /** One live session of the signed in user with its routine day's name and its live sets, or null. */
    session: (id: string) => ["training", "sessions", id] as const,
    /** The signed in user's newest live session that has not ended, with its sets, or null. */
    activeSession: ["training", "active-session"] as const,
    /** The prefix of every `routines` key. */
    routinesAll: ["training", "routines"] as const,
    /**
     * The signed in user's routines by name, each with its days and their set counts. `archived` false
     * lists the live routines, and true adds the archived ones. Persisted on mobile, as rows.
     */
    routines: (archived: boolean) => ["training", "routines", archived] as const,
    /** The prefix of every `routine` key. */
    routineAll: ["training", "routine"] as const,
    /** One routine of the signed in user with its days and their exercises in order, or null. Persisted on mobile, as rows. */
    routine: (id: string) => ["training", "routine", id] as const,
    /** The prefix of every `lastPerformance` key, of every exercise. */
    lastPerformanceAll: ["training", "last-performance"] as const,
    /**
     * The working sets of one exercise from its latest earlier sessions. `excludeSessionId` is the
     * session being logged, which is left out. It is part of the key so a session started later never
     * shows the list read while an earlier one was open. Without it, the key is the prefix of all of
     * an exercise's reads, to invalidate them together.
     */
    lastPerformance: (exerciseId: string, excludeSessionId?: string) =>
      excludeSessionId === undefined
        ? (["training", "last-performance", exerciseId] as const)
        : (["training", "last-performance", exerciseId, excludeSessionId] as const),
    /** The prefix of every `exerciseTrend` key. */
    exerciseTrendAll: ["training", "exercise-trend"] as const,
    /**
     * The rows one exercise's weekly trend is worked out from: its live working sets from the Monday
     * `fromWeek` (`YYYY-MM-DD`) to the day they were read, and the sets of the last week it was trained
     * before. Persisted on mobile, as narrow rows: the trend is worked out from them at read time. The
     * key is an exercise id and a date, never a name or a load, and the range is not in it: each range
     * starts on a Monday of its own.
     */
    exerciseTrend: (exerciseId: string, fromWeek: string) =>
      ["training", "exercise-trend", exerciseId, fromWeek] as const,
    /** The prefix of every `routineTrend` key. */
    routineTrendAll: ["training", "routine-trend"] as const,
    /**
     * The same rows for every exercise of one routine, read in one request. Persisted on mobile, as rows.
     * A routine save refreshes it, since the exercises it reads can change.
     */
    routineTrend: (routineId: string, fromWeek: string) =>
      ["training", "routine-trend", routineId, fromWeek] as const,
    /**
     * The signed in user's current training goal (the `training_goals` row that has not ended), or null
     * when there is none. Persisted on mobile, as the row: the priorities are read from it at read time
     * and nothing worked out from them is stored. The key is fixed words only, never an answer. The goal
     * is saved only with a connection: nothing is queued or replayed from storage.
     */
    goals: ["training", "goals"] as const,
    /**
     * Every row the signed in user has saved, newest first. Not persisted: a later screen reads it with
     * a connection. Its second element is not `goals`, so the persisted `goals` prefix does not match it.
     */
    goalsHistory: ["training", "goals-history"] as const,
    /**
     * The prefix of every `exerciseSearch` key. Never persisted: searching exercises by text needs a
     * connection, as the diary's food search does, so it sits under none of the persisted prefixes above.
     */
    exerciseSearchAll: ["training", "exercise-search"] as const,
    /** Exercises whose name contains `q`, the signed in user's own first. The text is the person's search, held in memory only. */
    exerciseSearch: (q: string) => ["training", "exercise-search", q] as const,
    /**
     * One live exercise with its full muscle map, or null: global reference data or the user's own.
     * Never persisted: it is only read while logging or editing, which needs a connection. An exercise
     * id is the only thing the key carries besides fixed words.
     */
    exercise: (id: string) => ["training", "exercise", id] as const,
    /**
     * What one exercise has for its form: the curated video, its two photos, both or neither.
     * Never persisted: it is read only while a sheet, the routine editor or a chat card is open, which needs
     * a connection. An exercise id is the only thing the key carries besides fixed words.
     */
    exerciseFormMedia: (id: string) => ["training", "exercise-form-media", id] as const,
    /** The prefix of every `suggestionLibrary` key, to refresh them all when an exercise is saved or archived. */
    suggestionLibraryAll: ["training", "suggestion-library"] as const,
    /**
     * The exercises the suggestion reads (the library and the signed in user's own whose equipment is in
     * the user's), each with its muscle map. Never persisted: the library is global reference data and
     * big, and acting on a suggestion needs a connection, so it sits under none of the persisted prefixes
     * above and is kept for the session only. `equipmentKey` is the user's equipment sorted and joined
     * (`suggestionEquipmentKey`), never an exercise, a muscle, a priority or a time.
     */
    suggestionLibrary: (equipmentKey: string) =>
      ["training", "suggestion-library", equipmentKey] as const,
    /** The prefix of every `acceptedSuggestions` key. */
    acceptedSuggestionsAll: ["training", "accepted-suggestions"] as const,
    /**
     * The signed in user's live accepted suggestions with `local_date` in the week that starts on the
     * Monday `weekStart` (`YYYY-MM-DD`), parsed, and the ids and field paths of the rows that did not
     * parse. Persisted on mobile, as rows: an accepted suggestion counts as planned in the projection,
     * which is worked out from the rows at read time and never stored, so the body map and the gap
     * follow it without a connection. The key is a date and fixed words only, never an exercise, a
     * muscle or a suggestion. Accepting and undoing need a connection: nothing is queued or replayed
     * from storage.
     */
    acceptedSuggestions: (weekStart: string) =>
      ["training", "accepted-suggestions", weekStart] as const,
    /**
     * The exercises added to a session on screen that have no logged set yet, which the data model cannot
     * store (it stores sets). Never persisted: they survive the screen being hidden and shown again, and
     * not the app being closed. The session id is the only thing the key carries besides fixed words.
     */
    addedExercises: (sessionId: string) => ["training", "added-exercises", sessionId] as const,
  },
  /**
   * The weigh-in reads. A family of its own, outside `diary`, and not in the list a persisted cache keeps,
   * so no weigh-in is stored on the device by the diary cache. The trend is derived from `list` and has
   * no key. Every key sits under `["weigh-ins"]`, so one invalidation of `keys.weighIns.all` refreshes
   * everything after a write.
   */
  weighIns: {
    all: ["weigh-ins"] as const,
    /** Every live weigh-in of the signed in user, newest first. */
    list: ["weigh-ins", "list"] as const,
  },
  /**
   * The body composition reads (body fat and lean mass). A family of its own, outside `diary`, and not in
   * the list a persisted cache keeps, so no measurement is stored on the device by the diary cache. The
   * trend is derived from `list` and has no key. Every key sits under `["body-measurements"]`, so one
   * invalidation of `keys.bodyMeasurements.all` refreshes everything after an import.
   */
  bodyMeasurements: {
    all: ["body-measurements"] as const,
    /** Every live measurement of one kind for the signed in user, newest first. */
    list: (kind: BodyMeasurementKind) => ["body-measurements", "list", kind] as const,
  },
  /**
   * The diary reads. `day` and `week` are the two a persisted cache keeps. Every key sits under
   * `["diary"]`, so one invalidation of `keys.diary.all` refreshes a diary after a write.
   * `localDate` is `YYYY-MM-DD`, `weekStart` is the Monday of the week as `YYYY-MM-DD`, and
   * `month` is `YYYY-MM`.
   */
  diary: {
    all: ["diary"] as const,
    /** The prefix of every `day` key, to invalidate or update all the cached days. */
    days: ["diary", "day"] as const,
    /** The prefix of every `week` key. */
    weeks: ["diary", "week"] as const,
    /** The prefix of every `entry` key. */
    entries: ["diary", "entry"] as const,
    /** The prefix of every `completeDays` key. */
    completeDaysAll: ["diary", "complete-days"] as const,
    day: (localDate: string) => ["diary", "day", localDate] as const,
    /** One entry by its id, for the screen that edits it. */
    entry: (id: string) => ["diary", "entry", id] as const,
    week: (weekStart: string) => ["diary", "week", weekStart] as const,
    completeDays: (month: string) => ["diary", "complete-days", month] as const,
    recentFoods: ["diary", "recent-foods"] as const,
  },
  /** The assistant's reads. Every key sits under `["assistant"]`, so one invalidation of `keys.assistant.all` refreshes them all. */
  assistant: {
    all: ["assistant"] as const,
    consent: ["assistant", "consent"] as const,
    status: ["assistant", "status"] as const,
    conversation: ["assistant", "conversation"] as const,
    changes: ["assistant", "changes"] as const,
    /** Whether photo logging is on (`{ photo: boolean }`). The only photo answer a cache keeps. */
    photoFeatures: ["assistant", "photo-features"] as const,
  },
};
