export type { Database } from "./database.types";
export { invokeEdgeFunction } from "./edge";
export { KeyLowProvider, useFunctionsUrl, useSupabase } from "./KeyLowProvider";
export { keys } from "./queryKeys";
export {
  addToLibrary,
  libraryNames,
  setLibraryFlag,
  summaryOf,
  summaryOfStoredRecipe,
} from "./recipeCache";
export { CustomFoodValidationError } from "./customFoodInput";
export {
  EdgeFunctionError,
  EntryNotFoundError,
  FavouriteRuleError,
  OffProductNotFoundError,
  RateLimitedError,
  toEdgeErrorKind,
} from "./errors";
export type { EdgeErrorKind, FavouriteRule } from "./errors";
export {
  useAcceptTerms,
  useArchiveRecipe,
  useCompleteDays,
  useCopyDay,
  useCreateFeatureRequest,
  useCreateFood,
  useCreateRecipe,
  useDebouncedValue,
  useDeleteEntry,
  useDeleteFood,
  useDiaryDay,
  useDiaryWeek,
  useDuplicateRecipe,
  useFavouriteFoods,
  useFavouriteRecipes,
  useFood,
  useFoodByBarcode,
  useFoodPortions,
  useFoodSearch,
  useFoodWithPortions,
  useFoodsWithPortionsLoader,
  useLogEntries,
  useLogEntry,
  useLogFood,
  useMaterialiseOffProduct,
  useOwnFoods,
  useQuickAdd,
  useRecentFoods,
  useRecipe,
  useRecipes,
  useRecipeSearch,
  useRefreshOutdatedOffFood,
  useRestoreEntry,
  useSetDayComplete,
  useProfileTimeZone,
  useSyncTimeZone,
  useTargets,
  useReauthenticateWithPassword,
  useRequestPasswordReset,
  useTermsAcceptance,
  useToggleFavouriteFood,
  useToggleFavouriteRecipe,
  useUndoCopyDay,
  useUpdateEntry,
  useUpdateFood,
  useUpdateRecipe,
  useUpdatePassword,
  useUpdateTargets,
} from "./hooks";
export { TargetsValidationError } from "./hooks";
export { targetsForDay } from "./hooks";
export type {
  DiaryReadOptions,
  FoodByBarcodeError,
  FoodByBarcodeLookup,
  FoodByBarcodeResult,
  FoodSearchLocalError,
  FoodSearchOffError,
  FoodSearchResult,
  FoodWithPortionsState,
  RecipeSearchError,
  RecipeSearchResult,
  RecipeState,
  UseFoodByBarcodeOptions,
  UseFoodByBarcodeReturn,
  UseFoodSearchOptions,
  UseRecipeSearchOptions,
  UseRecipesOptions,
  UseSyncTimeZoneInput,
} from "./hooks";
export {
  CopyDayPartialWriteError,
  FoodsPartialWriteError,
  MIN_SEARCH_LENGTH,
  acceptTerms,
  addFavouriteFood,
  addFavouriteRecipe,
  copyDay,
  createFood,
  createRecipe,
  duplicateRecipe,
  fetchOffProduct,
  getDiaryDay,
  getDiaryWeek,
  getFood,
  getFoodByBarcode,
  getLogEntry,
  getMyTargets,
  getMyTermsAcceptance,
  getMyTimeZone,
  getMyWeightUnit,
  getRecipe,
  listCompleteDays,
  listFavouriteFoods,
  listFavouriteRecipes,
  listFoodPortions,
  listOwnFoods,
  listRecentFoods,
  listRecipes,
  logEntries,
  logFood,
  logQuickEntry,
  removeFavouriteFood,
  removeFavouriteRecipe,
  reauthenticateWithPassword,
  requestPasswordReset,
  replaceFoodPortions,
  restoreLogEntry,
  searchFoods,
  searchOff,
  searchRecipes,
  setDayComplete,
  setRecipeArchived,
  softDeleteFood,
  softDeleteLogEntry,
  undoCopyDay,
  updateFood,
  updateLogEntry,
  updateMyTargets,
  updateMyTimeZone,
  updatePassword,
  updateRecipe,
} from "./repos";
export type {
  CopiedDay,
  CopyDayInput,
  CreatedFood,
  DayLog,
  DayTotals,
  DiaryDay,
  DiaryWeekDay,
  DuplicateRecipeInput,
  EntryTimeChange,
  EntryUpdate,
  FoodLogEntry,
  FoodSearchHit,
  LogEntriesItem,
  LogEntry,
  LogFoodInput,
  LogQuickEntryInput,
  QuickEntryValues,
  QuickLogEntry,
  RecentFood,
  RecipeDetail,
  RecipeListOptions,
  RecipeSave,
  RecipeSearchOptions,
  RecipeSummary,
  RecipeUpdate,
  Targets,
} from "./repos";
export { useSaveSetup, useSetupState, useSkipSetup } from "./hooks";
export { useSetupDraft } from "./hooks";
export type { SaveSetupInput } from "./hooks";
export { getMySetupState, markMySetupDone, saveMySetup } from "./repos";
export type {
  SaveSetupOptions,
  SaveSetupResult,
  SetupProgram,
  SetupSave,
  SetupState,
  SetupStats,
  SetupWeighIn,
} from "./repos";
export { useLogRecipeServing } from "./hooks";
export { isDailyLimitFailure } from "./repos";
export { logRecipe } from "./repos";
export type { LogRecipeInput, RecipeLogEntry } from "./repos";
export { useRecipeRefreshPreview, useRefreshRecipeIngredients } from "./hooks";
export type { RecipeRefreshPreviewState } from "./hooks";
export { applyRecipeRefresh, previewRecipeRefresh } from "./repos";
export type { RecipeRefreshDiff } from "./repos";
export {
  useAddWeighIn,
  useDeleteWeighIn,
  useImportWeighIns,
  useUpdateWeighIn,
  useWeighInEntry,
  useWeighIns,
  useWeightTrend,
} from "./hooks";
export type { UseWeighInEntryInput } from "./hooks";
export {
  WeighInNotEditableError,
  addWeighIn,
  importWeighIns,
  listWeighIns,
  softDeleteWeighIn,
  updateWeighIn,
} from "./repos";
export type { ImportResult, WeighIn, WeighInChange } from "./repos";
export {
  useBodyCompositionKind,
  useBodyMeasurements,
  useBodyTrend,
  useImportBodyMeasurements,
} from "./hooks";
export type { BodyCompositionKind } from "./hooks";
export { importBodyMeasurements, listBodyMeasurements } from "./repos";
export type { BodyMeasurement, BodyMeasurementImportResult } from "./repos";
export {
  useActiveRoutine,
  useActiveSession,
  useBodyMap,
  useDashboardBodyMap,
  useExerciseProgress,
  useExerciseTrendSets,
  useHasLoggedSession,
  useHeatSets,
  useLastPerformance,
  useMuscleDetail,
  useMuscleList,
  useMuscleScaleList,
  useMuscleState,
  useRoutineProgress,
  useRoutineTrendSets,
  useSession,
  useSessionBarView,
  useTrainHome,
  useWeekComparison,
  useWeekSessionRows,
  useWeightUnit,
} from "./hooks";
export {
  describeFinishDetails,
  describeSessionDetail,
  heatSetsOf,
  isPendingSetId,
  useAddToPastSession,
  useAddedExercises,
  useChangeSetType,
  useDiscardSession,
  useEditSet,
  usePendingSets,
  useRemoveSetWithUndo,
  useSessionDetail,
  useSessionView,
  useSetLogging,
  useStartSessionAction,
} from "./hooks";
export type {
  AddSetEntry,
  AddToPastSession,
  AddToPastSessionOpening,
  AddedExercise,
  ChangeSetTypeRequest,
  EditSet,
  EditSetOpening,
  EditSetOpeningState,
  ExercisePlan,
  FinishDetails,
  LogSetRequest,
  PendingSet,
  PendingSets,
  PickedExercise,
  PlannedExerciseName,
  RemoveSetRequest,
  ScreenSet,
  SessionBarView,
  SessionDetailContent,
  SessionDetailExercise,
  SessionDetailMuscles,
  SessionDetailSet,
  SessionDetailSettings,
  SessionDetailView,
  SessionStartRequest,
  SessionView,
  SessionViewExercise,
  SetChanges,
  SetLogRequest,
  SetLogging,
  SetNotices,
} from "./hooks";
export { planRoutineOf } from "./hooks";
export type {
  PickDayOption,
  TodayCardView,
  TrainHome,
  TrainHomeSettings,
  TrainWeekView,
} from "./hooks";
export { weekStartOf } from "./weekStartOf";
export { todayPlanOf } from "./todayPlanOf";
export { RESTING_HEAT } from "./restingHeat";
export type {
  BodyMap,
  BodyMapDay,
  BodyMapScale,
  DashboardBodyMap,
  DashboardToday,
  TrainingReadResult,
  UseBodyMapInput,
  UseLastPerformanceOptions,
  UseMuscleDetailInput,
  UseMuscleListInput,
  UseMuscleScaleListInput,
} from "./hooks";
export {
  getActiveRoutine,
  getActiveSession,
  getLastPerformance,
  getSession,
  listSetsFrom,
  listTrendSets,
  listWeekSessions,
} from "./repos";
export type {
  ActiveRoutine,
  LastPerformanceOptions,
  LastPerformanceSession,
  LastPerformanceSet,
  SessionSet,
  SessionWithSets,
  TrainingSet,
  TrendSetRow,
  TrendSetRows,
  WeekSession,
} from "./repos";
export {
  useArchiveRoutine,
  useRoutine,
  useRoutines,
  useArchiveRoutineWithUndo,
  useMakeRoutineActive,
  useRestoreRoutine,
  useSaveRoutine,
  useSetActiveRoutine,
  useBuildRoutineFromGoal,
} from "./hooks";
export type { BuildOutcome, RoutineNotices, UndoCheck, UndoOutcome } from "./hooks";
export type { UseRoutinesOptions, UseTrendSetsOptions } from "./hooks";
export type {
  ExerciseChartData,
  ExerciseProgress,
  ExerciseProgressBody,
  ExerciseWeekItem,
  RoutineProgress,
  RoutineProgressDayItem,
  RoutineProgressExercise,
  RoutineProgressState,
} from "./hooks";
export { RoutineBuildError, RoutineRuleError } from "./errors";
export type { RoutineBuildStep, RoutineRule } from "./errors";
export {
  buildRoutineFromGoal,
  checkUndoRoutineFromGoal,
  undoRoutineFromGoal,
  getRoutine,
  listRoutines,
  saveRoutine,
  setActiveRoutine,
  setRoutineArchived,
} from "./repos";
export type {
  BuildFromGoalResult,
  ListRoutinesOptions,
  RoutineBuilt,
  RoutineDetail,
  RoutineListEntry,
  RoutineRecord,
  RoutineSave,
  UndoCheckResult,
  UndoFromGoalResult,
  UndoUnavailableReason,
} from "./repos";
export { useDeleteSession, useFinishSession, useStartSession } from "./hooks";
export type { FinishSessionInput } from "./hooks";
export { deleteSession, finishSession, startSession } from "./repos";
export type { SessionFinish, SessionStart } from "./repos";
export { useAddSet, useRemoveSet, useReorderSets, useRestoreSet, useUpdateSet } from "./hooks";
export type { ReorderSetsInput, UpdateSetInput } from "./hooks";
export { addSet, removeSet, reorderSets, restoreSet, updateSet } from "./repos";
export type { SetAdd, SetPatch } from "./repos";
export { useHistory, useHistoryWeek } from "./hooks";
export type { HistoryEntry, HistoryWeek, UseHistoryOptions, UseHistoryResult } from "./hooks";
export { findPreviousSessionWeek, listSessionsInWeek } from "./repos";
export type { HistorySessionRow, HistorySetRow } from "./repos";
export { useSaveTrainingGoals, useTrainingGoals, useTrainingGoalsHistory } from "./hooks";
export { getCurrentTrainingGoals, listTrainingGoalsHistory, saveTrainingGoals } from "./repos";
export {
  useArchiveExercise,
  useExercise,
  useExerciseFormMedia,
  useExerciseMuscles,
  useExerciseSearch,
  useSaveExercise,
} from "./hooks";
export type {
  ExerciseFormMediaState,
  ExerciseMusclesState,
  ExerciseSearchError,
  ExerciseSearchResult,
  ExerciseState,
  UseExerciseSearchOptions,
} from "./hooks";
export { useSuggestion } from "./hooks";
export type { SuggestionRead, SuggestionUnavailableReason, UseSuggestionInput } from "./hooks";
export { useSuggestionCard } from "./hooks";
export type { SuggestionCardState, SuggestionNotices, UseSuggestionCardInput } from "./hooks";
export { listSuggestionLibrary } from "./repos";
export type { SuggestionLibraryOptions } from "./repos";
export { useAcceptedSuggestions, useAcceptSuggestion, useUndoAcceptedSuggestion } from "./hooks";
export type { AcceptSuggestionInput } from "./hooks";
export { acceptSuggestion, listAcceptedSuggestions, undoAcceptedSuggestion } from "./repos";
export type {
  AcceptSuggestion,
  AcceptedSuggestionRow,
  AcceptedSuggestionsRead,
  SkippedAcceptedSuggestion,
} from "./repos";
export { ExerciseRuleError } from "./errors";
export type { ExerciseRule } from "./errors";
export {
  archiveExercise,
  exerciseHitOf,
  getExercise,
  getExerciseFormMedia,
  saveExercise,
  searchExercises,
} from "./repos";
export type {
  ExerciseDetail,
  ExerciseSave,
  ExerciseSearchHit,
  ExerciseSearchOptions,
} from "./repos";
export {
  useEditProgram,
  useExpenditureHistory,
  useProgramSummary,
  useRunDueCheckins,
  useTargetsHistory,
} from "./hooks";
export type { EditProgramInput, ProgramHistoryOptions } from "./hooks";
export {
  useCheckinSummary,
  useExpenditureChart,
  useProgramScreen,
  useRunCheckinsIfDue,
  useSettlingChecklist,
} from "./hooks";
export type {
  ExpenditureChartState,
  ProgramScreenState,
  UseCheckinSummaryOptions,
  UseExpenditureChartOptions,
  UseProgramScreenOptions,
  UseSettlingChecklistOptions,
  UseRunCheckinsIfDueOptions,
} from "./hooks";
export {
  getMyCheckinSchedule,
  getMyProgramSummary,
  listMyExpenditureSnapshots,
  listMyTargetsHistory,
  recomputeMyTargets,
  runMyDueCheckins,
  updateMyProgram,
} from "./repos";
export type {
  CheckinSchedule,
  ExpenditureSnapshot,
  ProgramChanges,
  ProgramDetails,
  ProgramSummary,
  TargetsRow,
} from "./repos";
export {
  useAddRecipesToList,
  useAddPlanToList,
  useAddShoppingItem,
  usePlanShoppingPreview,
  useClearTickedItems,
  useRemoveShoppingItem,
  useShoppingList,
  useShoppingPreview,
  useToggleShoppingItem,
} from "./hooks";
export type {
  AddPlanToListInput,
  AddRecipesToListInput,
  ShoppingPreviewState,
  ShoppingRecipeChoice,
  ToggleShoppingItemInput,
} from "./hooks";
export {
  addShoppingItem,
  clearTickedItems,
  deleteShoppingItem,
  getPlannedFoods,
  getShoppingSources,
  listShoppingItems,
  saveShoppingItems,
  setShoppingItemChecked,
} from "./repos";
export type { ShoppingSourceRecipe } from "./repos";
export {
  useAddPalatePreference,
  usePalateFoods,
  usePalateLoggedDays,
  usePalatePreferences,
  usePalateStats,
  useRemovePalatePreference,
  useSetNotUsual,
} from "./hooks";
export {
  addPalatePreference,
  getPalateLoggedDays,
  isDuplicatePalatePreference,
  listPalatePreferences,
  listPalateStats,
  removePalatePreference,
  setNotUsual,
} from "./repos";
export type { NotUsualTarget, PalateFoodStat, PalatePreference, PalateStatement } from "./repos";
export {
  useArchiveMealPlan,
  useConfirmMealPlanDay,
  useConfirmPlanDay,
  useMealPlanRepeatLimit,
  useMealPlans,
  useReplaceMealPlanDay,
  useSaveMealPlan,
  useSetMealPlanRepeatLimit,
} from "./hooks";
export {
  MEAL_PLAN_REPEAT_LIMIT_MAX,
  archiveMealPlan,
  confirmMealPlanDay,
  confirmPlannedDay,
  getMealPlanRepeatLimit,
  listMealPlans,
  replaceMealPlanDay,
  saveMealPlan,
  setMealPlanRepeatLimit,
} from "./repos";
export type {
  MealPlan,
  MealPlanDay,
  MealPlanItem,
  MealPlanItemInput,
  SaveMealPlanInput,
} from "./repos";
export type { FavouriteFood, FavouriteRecipe } from "./repos";
export {
  useAssistantChat,
  useAssistantConsent,
  useAssistantStatus,
  useAssistantTurn,
  usePhotoLogAvailable,
  usePhotoRead,
  useSetAssistantConsent,
} from "./hooks";
export { PHOTO_FEATURES_STALE_MS } from "./hooks";
export type { PhotoReadOptions } from "./hooks";
export { getAssistantConsent, getAssistantStatus, setAssistantConsent } from "./repos";
export { getPhotoFeatures, readPhoto } from "./repos";
export type { PhotoReadOutcome } from "./repos";
export type { AssistantConsent, AssistantStatus } from "./repos";
export {
  useAssistantChanges,
  useAssistantConversation,
  useDeleteAllAssistantConversations,
  useNewAssistantConversation,
  useUndoAssistantAction,
} from "./hooks";
export type {
  AssistantConversation,
  UndoAssistantActionInput,
  UseAssistantChatInput,
} from "./hooks";
export { useAssistantCardUndo, useHeldWords, MINIMUM_WORDS_TIME_MS } from "./hooks";
export type { AssistantCardUndo } from "./hooks";
export {
  createAssistantConversation,
  deleteAllAssistantConversations,
  getAssistantConversationPage,
  readAssistantActions,
  undoAssistantActions,
} from "./repos";
export type { AssistantActionsRead, AssistantConversationPage, AssistantUndoResult } from "./repos";
export type { AssistantLiveTurn } from "./assistantLiveTurn";
export type { SkippedKind, StreamingFetch, StreamingResponse } from "./runAssistantTurn";

export { AccountExportError, exportMyData, readMyDataByTable } from "./repos";
export { AccountDeletionError, deleteMyAccount } from "./repos";
export type { AccountDeletionErrorCode, AccountDeletionResult } from "./repos";
export type { ReauthenticationOutcome } from "@keylow/core/accounts";
export { useAccountExportFile } from "./hooks";
export { useDeleteMyAccount } from "./hooks";
export type {
  AccountExportFile,
  AccountExportScreenEvent,
  UseAccountExportFile,
  UseAccountExportFileInput,
} from "./hooks";

export {
  PlateFoodGoneError,
  PlateFoodNeedsReviewError,
  plateEntriesOf,
  useLogPlateEntries,
} from "./hooks";
export type { LogPlateEntriesInput, PlateFoodReaders, PlateLoggedWhen } from "./hooks";
export { useAchievementState, useRecordAchievementEvent } from "./hooks";
export type { AchievementState } from "./hooks";
export {
  appendFreezeEvents,
  recordAchievementEvent,
  fetchAchievementStats,
  fetchAchievementsBackfilledAt,
  markAchievementsSeen,
  recordAchievements,
} from "./repos";
export type { AchievementEventKind, AchievementSnapshot, HeldAchievement } from "./repos";
