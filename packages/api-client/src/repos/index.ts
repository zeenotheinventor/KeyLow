// Plain async functions over SupabaseClient<Database> land here from M2 onward.
export { getDiaryDay, getDiaryWeek, getLogEntry, listCompleteDays, listRecentFoods } from "./diary";
export type { DiaryDay, DiaryWeekDay, RecentFood } from "./diary";
export { CopyDayPartialWriteError, copyDay, undoCopyDay } from "./diaryCopy";
export type { CopiedDay, CopyDayInput } from "./diaryCopy";
export type {
  DayLog,
  DayTotals,
  FoodLogEntry,
  LogEntry,
  QuickLogEntry,
  RecipeLogEntry,
} from "./diarySchemas";
export { setDayComplete } from "./dayLogs";
export {
  logEntries,
  logFood,
  logQuickEntry,
  readLogEntryStamps,
  restoreLogEntry,
  softDeleteLogEntries,
  softDeleteLogEntry,
  updateLogEntry,
} from "./diaryWrites";
export type {
  EntryTimeChange,
  EntryUpdate,
  LogEntriesItem,
  LogEntryStamp,
  LogEntryState,
  LogFoodInput,
  LogQuickEntryInput,
  QuickEntryValues,
} from "./diaryWrites";
export {
  addFavouriteFood,
  addFavouriteRecipe,
  listFavouriteFoods,
  listFavouriteRecipes,
  removeFavouriteFood,
  removeFavouriteRecipe,
} from "./favourites";
export type { FavouriteFood, FavouriteRecipe } from "./favourites";
export {
  FoodsPartialWriteError,
  MIN_SEARCH_LENGTH,
  createFood,
  getFood,
  getFoodByBarcode,
  listFoodPortions,
  listOwnFoods,
  replaceFoodPortions,
  searchFoods,
  softDeleteFood,
  updateFood,
} from "./foods";
export type { CreatedFood, FoodSearchHit } from "./foods";
export { fetchOffProduct, searchOff } from "./off";
export {
  getMyTargets,
  getMyTimeZone,
  getMyWeightUnit,
  updateMyTargets,
  updateMyTimeZone,
} from "./targets";
export type { Targets } from "./targets";
export { getMySetupState, markMySetupDone, saveMySetup } from "./setup";
export type {
  SaveSetupOptions,
  SaveSetupResult,
  SetupProgram,
  SetupSave,
  SetupState,
  SetupStats,
  SetupWeighIn,
} from "./setup";
export {
  reauthenticateWithPassword,
  requestPasswordReset,
  updatePassword,
} from "./accountPassword";
export { acceptTerms, getMyTermsAcceptance } from "./terms";
export { createRecipe, duplicateRecipe, setRecipeArchived, updateRecipe } from "./recipeWrites";
export type { DuplicateRecipeInput, RecipeSave, RecipeUpdate } from "./recipeWrites";
export { getRecipe, listRecipes, searchRecipes } from "./recipes";
export type {
  RecipeDetail,
  RecipeListOptions,
  RecipeSearchOptions,
  RecipeSummary,
} from "./recipes";
export { logRecipe } from "./recipeEntries";
export type { LogRecipeInput } from "./recipeEntries";
export { applyRecipeRefresh } from "./recipeWrites";
export { previewRecipeRefresh } from "./recipes";
export type { RecipeRefreshDiff } from "./recipes";
export {
  WeighInNotEditableError,
  addWeighIn,
  importWeighIns,
  listWeighIns,
  softDeleteWeighIn,
  updateWeighIn,
} from "./weighIns";
export type { ImportResult, WeighInChange } from "./weighIns";
export type { WeighIn } from "./weighInSchemas";
export { importBodyMeasurements, listBodyMeasurements } from "./bodyMeasurements";
export type { BodyMeasurementImportResult } from "./bodyMeasurements";
export type { BodyMeasurement } from "./bodyMeasurementSchemas";
export { getActiveRoutine, hasLoggedSession, listSetsFrom, listWeekSessions } from "./training";
export { HEAT_LOOKBACK_DAYS, readMuscleState, readTrainingInputs } from "./trainingReads";
export type { TrainingInputs } from "./trainingReads";
export type {
  ActiveRoutine,
  LastPerformanceSession,
  LastPerformanceSet,
  SessionSet,
  SessionWithSets,
  TrainingSet,
  WeekSession,
} from "./trainingSchemas";
export {
  getActiveSession,
  getLastPerformance,
  getSession,
  getSessionsByIds,
} from "./trainingSessions";
export type { LastPerformanceOptions } from "./trainingSessions";
export { listTrendSets } from "./trainingTrend";
export type { TrendSetRow, TrendSetRows } from "./trainingSchemas";
export { getRoutine, listRoutines } from "./routines";
export type { ListRoutinesOptions } from "./routines";
export { saveRoutine, setActiveRoutine, setRoutineArchived } from "./routineWrites";
export { RoutineBuildError, RoutineRuleError } from "../errors";
export type { RoutineBuildStep } from "../errors";
export { buildRoutineFromGoal, checkUndoRoutineFromGoal, undoRoutineFromGoal } from "./goalRoutine";
export type {
  BuildFromGoalResult,
  RoutineBuilt,
  UndoCheckResult,
  UndoFromGoalResult,
  UndoUnavailableReason,
} from "./goalRoutine";
export type { RoutineSave } from "./routineWrites";
export type { RoutineDetail, RoutineListEntry, RoutineRecord } from "./routineSchemas";
export { deleteSession, finishSession, restoreSession, startSession } from "./sessionWrites";
export type { SessionFinish, SessionRestore, SessionStart } from "./sessionWrites";
export { addSet, getSet, removeSet, reorderSets, restoreSet, updateSet } from "./setWrites";
export type { SetAdd, SetPatch } from "./setWrites";
export { findPreviousSessionWeek, listSessionsInWeek } from "./trainingHistory";
export type { HistorySessionRow, HistorySetRow } from "./trainingSchemas";
export {
  closeTrainingGoals,
  getCurrentTrainingGoals,
  listTrainingGoalsHistory,
  saveTrainingGoals,
  saveTrainingGoalsReturningId,
} from "./trainingGoals";
export { exerciseHitOf, getExercise, readExercisesById, searchExercises } from "./exercises";
export type {
  ExerciseDetail,
  ExerciseLine,
  ExerciseSearchHit,
  ExerciseSearchOptions,
} from "./exercises";
export { getExerciseFormMedia } from "./exerciseFormMedia";
export { listSuggestionLibrary } from "./suggestionLibrary";
export type { SuggestionLibraryOptions } from "./suggestionLibrary";
export {
  acceptSuggestion,
  listAcceptedSuggestions,
  undoAcceptedSuggestion,
} from "./acceptedSuggestions";
export type {
  AcceptSuggestion,
  AcceptedSuggestionRow,
  AcceptedSuggestionsRead,
  SkippedAcceptedSuggestion,
} from "./acceptedSuggestions";
export { archiveExercise, restoreExercise, saveExercise } from "./exerciseWrites";
export type { ExerciseSave } from "./exerciseWrites";
export {
  getMyProgramSummary,
  listMyExpenditureSnapshots,
  listMyTargetsHistory,
  recomputeMyTargets,
  reopenProgram,
  updateMyProgram,
} from "./program";
export type {
  ExpenditureSnapshot,
  ProgramChanges,
  ProgramDetails,
  ProgramSummary,
  TargetsRow,
} from "./program";
export { getMyCheckinSchedule, runMyDueCheckins } from "./checkin";
export type { CheckinSchedule } from "./checkin";
export {
  addShoppingItem,
  clearTickedItems,
  deleteShoppingItem,
  getPlannedFoods,
  getShoppingSources,
  listShoppingItems,
  saveShoppingItems,
  setShoppingItemChecked,
} from "./shoppingList";
export type { ShoppingSourceRecipe } from "./shoppingList";
export {
  addPalatePreference,
  getPalateLoggedDays,
  isDuplicatePalatePreference,
  listPalateFoods,
  listPalatePreferences,
  listPalateStats,
  removePalatePreference,
  setNotUsual,
} from "./palatePreferences";
export type {
  NotUsualTarget,
  PalateFoodStat,
  PalatePreference,
  PalateStatement,
} from "./palatePreferences";
export {
  archiveMealPlan,
  confirmMealPlanDay,
  listMealPlans,
  replaceMealPlanDay,
  restoreMealPlan,
  saveMealPlan,
} from "./mealPlans";
export type {
  MealPlan,
  MealPlanDay,
  MealPlanItem,
  MealPlanItemInput,
  SaveMealPlanInput,
} from "./mealPlans";
export {
  MEAL_PLAN_REPEAT_LIMIT_MAX,
  getMealPlanRepeatLimit,
  setMealPlanRepeatLimit,
} from "./mealPlanRepeatLimit";
export { confirmPlannedDay } from "./plannedDay";
export { getAssistantConsent, getAssistantStatus, setAssistantConsent } from "./assistant";
export type { AssistantConsent, AssistantStatus } from "./assistant";
export { getPhotoFeatures, readPhoto } from "./photoLog";
export type { PhotoReadOutcome } from "./photoLog";
export {
  assistantTargetSources,
  createAssistantConversation,
  deleteAllAssistantConversations,
  getAssistantConversationPage,
  readAssistantActions,
  undoAssistantActions,
} from "./assistantConversations";
export type {
  AssistantActionsRead,
  AssistantConversationPage,
  AssistantTargetRead,
  AssistantTargetSource,
  AssistantUndoResult,
} from "./assistantConversations";
export { AccountExportError, exportMyData, readMyDataByTable } from "./accountExport";
export { AccountDeletionError, deleteMyAccount } from "./deleteAccount";
export type { AccountDeletionErrorCode, AccountDeletionResult } from "./deleteAccount";
export { createFeatureRequest, isDailyLimitFailure } from "./featureRequests";
export {
  appendFreezeEvents,
  fetchAchievementStats,
  fetchAchievementsBackfilledAt,
  markAchievementsSeen,
  recordAchievements,
} from "./achievements";
export { recordAchievementEvent } from "./achievementEvents";
export type { AchievementEventKind } from "./achievementEvents";
export type { AchievementSnapshot, HeldAchievement } from "./achievementStatsMapping";
export { mapAchievementStats } from "./achievementStatsMapping";
