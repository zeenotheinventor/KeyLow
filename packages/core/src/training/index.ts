export {
  MAX_DAYS_PER_ROUTINE,
  MAX_DAYS_PER_WEEK,
  MAX_EXERCISE_NAME_LENGTH,
  MAX_EXERCISES_PER_ROUTINE_DAY,
  MAX_LOAD_KG,
  MAX_MUSCLE_WEIGHT,
  MAX_MUSCLES_PER_EXERCISE,
  MAX_REPS,
  MAX_RIR,
  MAX_ROUTINE_DAY_NAME_LENGTH,
  MAX_ROUTINE_NAME_LENGTH,
  MAX_RPE,
  MAX_SESSION_MINUTES,
  MAX_SESSION_NOTE_LENGTH,
  MAX_SESSION_TIME_ZONE_LENGTH,
  FULL_SESSION_RULE,
  MAX_SETS_PER_SESSION,
  MAX_TARGET_REPS,
  MAX_TARGET_SETS,
  MAX_WEEKDAY,
  MIN_DAYS_PER_WEEK,
  MIN_REPS,
  MIN_RIR,
  MIN_RPE,
  MIN_SESSION_MINUTES,
  MIN_TARGET_REPS,
  MIN_TARGET_SETS,
  MIN_WEEKDAY,
  RPE_STEP,
} from "./bounds";
export { buildSetSnapshot } from "./buildSetSnapshot";
export type { SnapshotExercise } from "./buildSetSnapshot";
export { COMPARE_PARAMS_V2 } from "./compareParams";
export type { CompareParams } from "./compareParams";
export { compareWeek, PLAN_STATUSES } from "./compareWeek";
export type { MusclePlanComparison, PlanStatus } from "./compareWeek";
export {
  EQUIPMENT,
  EXERCISE_MECHANICS,
  EXERCISE_SOURCES,
  EXPERIENCE_LEVELS,
  MUSCLE_ROLES,
  SET_TYPES,
  TRAINING_FOCUSES,
  TRAINING_GOALS,
} from "./enums";
export type {
  Equipment,
  ExerciseMechanic,
  ExerciseSource,
  ExperienceLevel,
  MuscleRole,
  SetType,
  TrainingFocus,
  TrainingGoal,
} from "./enums";
export { expandPlan } from "./expandPlan";
export type { PlanExercise, PlannedSet, PlanRoutine, PlanRoutineDay } from "./expandPlan";
export {
  isMuscleId,
  MUSCLE_GROUPS,
  MUSCLE_IDS,
  MUSCLE_LIST_VERSION,
  MUSCLE_SIZE_CLASSES,
  MUSCLES,
} from "./muscles";
export type { MuscleDetails, MuscleGroup, MuscleId, MuscleSizeClass } from "./muscles";
export {
  muscleParams,
  muscleState,
  VOLUME_STATUSES,
  volumeStatusOf,
  weeklyVolume,
} from "./muscleState";
export type { HeatSet, MuscleState, MuscleVolume, VolumeStatus } from "./muscleState";
export {
  TRAINING_PARAMS_V1,
  TRAINING_PARAMS_V2,
  TRAINING_PARAMS_VERSION,
  TRAINING_PARAMS_VERSION_V2,
  VOLUME_BANDS_V2,
} from "./params";
export type {
  EffortParams,
  MuscleParams,
  TrainingParams,
  TrainingParamsV1,
  VolumeBands,
} from "./params";
export { parseSetSnapshot } from "./parseSetSnapshot";
export type { ParsedSetSnapshot, SetSnapshotProblem } from "./parseSetSnapshot";
export { projectedState, projectWeek } from "./projectWeek";
export type {
  AcceptedSuggestion,
  LoggedSession,
  LoggedSet,
  LoggedWeek,
  WeekProjection,
} from "./projectWeek";
export { setEffort } from "./setEffort";
export type { EffortSet } from "./setEffort";
export { targetedMuscles } from "./targetedMuscles";
export type { TargetedMusclesInput } from "./targetedMuscles";
export { SET_SNAPSHOT_VERSION } from "./versions";

export { displayLoad, loadToKg } from "./loads";
export type { LoadUnit } from "./loads";
export {
  exactKilogramsText,
  loggedLoad,
  parseEffortInput,
  parseLoadInput,
  parseRepsInput,
  setDraftOfValues,
  validateSetDraft,
} from "./setInput";
export type {
  EffortInputResult,
  EffortMode,
  LoadInputResult,
  RepsInputResult,
  SetDraft,
  SetDraftIssue,
  SetDraftResult,
  SetInputField,
  SetInputRule,
  SetValues,
} from "./setInput";
export { buildWorkoutSetInsert, isFullSessionRefusal } from "./buildWorkoutSetInsert";
export type { WorkoutSetInsert, WorkoutSetInsertInput } from "./buildWorkoutSetInsert";

export { groupSessionsByWeek, orderSessionSets, summariseSession } from "./historySummary";
export type {
  HistorySession,
  HistorySessionWithSets,
  HistorySet,
  SessionSummary,
  SessionWeek,
} from "./historySummary";

export type { EditorExercise, ExerciseField, ExerciseNames } from "./editorExercise";
export {
  draftOfState,
  routineDraftReducer,
  startingStateOf,
  summaryOf,
} from "./routineDraftReducer";
export { routineMarksOf } from "./routineMarks";
export type { DayMarks, ExerciseMarks, RoutineMarks } from "./routineMarks";
export { draftOfStoredRoutine, exerciseNamesOfStoredRoutine } from "./storedRoutineDraft";
export type { StoredRoutineForEditing } from "./storedRoutineDraft";
export type { EditorAction, EditorDay, EditorState, MoveDirection } from "./routineEditorState";
export { validateRoutineDraft } from "./routineDraft";
export type {
  RoutineDraft,
  RoutineDraftDay,
  RoutineDraftExercise,
  RoutineDraftIssue,
  RoutineDraftPath,
  RoutineDraftRule,
} from "./routineDraft";
export { applyRoutineChanges, routineFingerprint } from "./routineChanges";
export type {
  RoutineChange,
  RoutineChangeProblem,
  RoutineChangeRule,
  RoutineChangesResult,
} from "./routineChanges";
export { routinePayload } from "./routinePayload";
export type { RoutinePayload } from "./routinePayload";
export { scaffoldSession, scaffoldSessionWithAdditions } from "./scaffoldSession";
export type {
  ScaffoldedExercise,
  ScaffoldRoutineDay,
  ScaffoldRoutineExercise,
  SessionIdentity,
  SessionPlanJoin,
  SessionScaffold,
} from "./scaffoldSession";
export { buildRoutineDraft, summariseBuiltRoutine } from "./buildRoutineDraft";
export type {
  BuildRoutineProblem,
  BuildRoutineResult,
  BuildRoutineRule,
  BuiltRoutineDaySummary,
  BuiltRoutineSummary,
  RoutineToBuild,
} from "./buildRoutineDraft";
export { summariseRoutine } from "./summariseRoutine";
export type { RoutineDaySummary, RoutineSummary, SummarisedRoutine } from "./summariseRoutine";
export { estimateSessionMinutes, SESSION_TIME_PARAMS_V1 } from "./sessionTime";
export type { SessionLoad, SessionTimeParams } from "./sessionTime";

export {
  GAP_VALUES,
  gapValues,
  HEAT_STEP_CUTS_V1,
  heatStepOf,
  heatValues,
  isReadyHeat,
  LOADED_HEAT_PERCENT,
  volumeValues,
  warmestMuscles,
} from "./bodyMapValues";
export type { BodyMapView, WarmMuscle } from "./bodyMapValues";
export { exerciseRoleValues, musclesByRole, ROLE_FIGURE_VALUES } from "./exerciseRoles";
export type { MuscleRoleEntry, MusclesOfRole } from "./exerciseRoles";
export { readMuscleValue } from "./bodyFigureReading";
export type { BodyFigureScale, BodyFigureTone, MuscleValueReading } from "./bodyFigureReading";
export { bodyMapScaleOf } from "./bodyMapLink";
export type { BodyMapLinkScale } from "./bodyMapLink";
export {
  actualReadDateOf,
  bodyMapViewOf,
  heatDateOf,
  plannedSessionsOf,
  selectedDateOf,
} from "./bodyMapDay";
export type { PlannedSessionSource } from "./bodyMapDay";
export { dayMoments } from "./bodyMapMoments";
export type { DayMoment, DayMoments, DayMomentsInput } from "./bodyMapMoments";

export { goalAnswersSchema } from "./goalAnswers";
export type { GoalAnswers } from "./goalAnswers";
export {
  deriveMusclePriority,
  exerciseTargetFor,
  GOAL_PRESETS_V1,
  goalTargetedMuscles,
} from "./goalPresets";
export type {
  ExercisePrescription,
  ExerciseTarget,
  FocusOverlay,
  GoalPresets,
  MusclePriority,
  MusclePriorityLevel,
} from "./goalPresets";
export { trainingGoalsPayload } from "./trainingGoalsPayload";
export type { TrainingGoalsPayload } from "./trainingGoalsPayload";

export { muscleDetail } from "./muscleDetail";
export type {
  LastTrained,
  LastTrainedExercise,
  MuscleDetail,
  MuscleDetailInput,
  MuscleDetailSession,
  MuscleDetailSet,
  MuscleDetailView,
  WeeklySetsDetail,
} from "./muscleDetail";
export { setsBarPositionsOf, upcomingSessionsOf, weightingExampleOf } from "./muscleSheetContext";
export type { SetsBarPositions } from "./muscleSheetContext";
export { filterMuscleListGroups, muscleListGroups, musclesAboveRest } from "./muscleList";
export type { MuscleListGroup, MuscleListRow, MusclesAboveRest } from "./muscleList";
export { musclesAgainstPlan, musclesByVolume } from "./scaleMuscleList";
export type {
  GapMuscleRow,
  MusclesAgainstPlan,
  MusclesByVolume,
  VolumeMuscleRow,
} from "./scaleMuscleList";

export {
  BODY_ARTWORK,
  BODY_ARTWORK_SIDE_OF,
  BODY_GLOW_FILTER,
  BODY_MAP_RENDERERS,
} from "./bodyArtwork";
export type {
  BackMuscleId,
  BodyArtworkFigure,
  BodyArtworkSide,
  BodyMapRenderer,
  FrontMuscleId,
} from "./bodyArtwork";

export { bodyMapRendererFor, figureHas3dBody } from "./bodyMapRenderer";
export type { BodyMapRendererInput } from "./bodyMapRenderer";

export { DASHBOARD_BODY_CHARTS, dashboardBodyChartOf } from "./dashboardBodyChart";
export type { DashboardBodyChart } from "./dashboardBodyChart";

export { compareWeekSoFar } from "./compareWeekSoFar";

export { todayCard, todaySessionToView } from "./todayCard";
export type { MadeUpDay, NextPlannedDay, NextSet, TodayCard, TodayCardInput } from "./todayCard";
export {
  WEEK_DAY_STATUSES,
  latestFinishedSession,
  weekCaption,
  weekPlanDays,
} from "./weekPlanDays";
export type {
  PlannedDay,
  PlannedExercise,
  UnplacedDay,
  WeekCaption,
  WeekDayStatus,
  WeekPlan,
  WeekPlanDay,
  WeekPlanInput,
  WeekRoutine,
  WeekRoutineDay,
  WeekRoutineExercise,
  WeekSession,
  WeekSet,
} from "./weekPlanDays";

export {
  planProgress,
  sessionClock,
  sessionHeatValues,
  sessionMuscleSets,
} from "./sessionProgress";
export type {
  ExerciseProgress,
  MuscleSessionSets,
  PlanProgress,
  ProgressSet,
} from "./sessionProgress";
export { addedSetTime } from "./addedSetTime";
export { prefillNextSet, sameAgain, setValuesOfPrefill } from "./prefill";
export type { LastPerformanceSet, PrefillSessionSet, SetPrefill } from "./prefill";

export {
  NUTRITION_DIRECTIONS,
  NUTRITION_PROPOSALS_V1,
  proposeNutrition,
} from "./nutritionProposal";
export type {
  NutritionDirection,
  NutritionProposal,
  NutritionProposals,
} from "./nutritionProposal";
export { PRIORITY_GROUP_VOLUME_STATUS, summarisePriorities } from "./prioritySummary";
export type { PrioritySummary } from "./prioritySummary";
export { currentMuscleState } from "./suggest/currentMuscleState";
export { muscleStateRows } from "./muscleStateRows";
export { suggestionTargetOf, todayCardOf, withSessionInProgress } from "./suggestionTarget";
export type {
  SuggestionTarget,
  SuggestionTargetInput,
  SuggestionTargetRead,
  TodayPlanInput,
} from "./suggestionTarget";
export type { MuscleStateRow, MuscleStateRows } from "./muscleStateRows";
export { nextSessionSuggestion } from "./suggest/nextSessionSuggestion";
export type {
  NextSessionSuggestionInput,
  SuggestionRead,
  SuggestionUnavailableReason,
} from "./suggest/nextSessionSuggestion";
export { plannedDayOf } from "./suggest/plannedDayOf";
export { planRoutineOf } from "./suggest/planRoutineOf";
export type { StoredPlanRoutine } from "./suggest/planRoutineOf";
export { SUGGEST_PARAMS_V2 } from "./suggest/suggestParams";
export type { ExerciseTieBreak, SuggestParams } from "./suggest/suggestParams";
export { suggestSession } from "./suggest/suggestSession";
export type {
  NoRoom,
  NothingForNoRoom,
  NothingForOtherReason,
  NothingReason,
  OtherNothingReason,
  NothingToSuggest,
  SkippedMuscle,
  SuggestConstraints,
  SuggestedExercise,
  SuggestedSession,
  SuggestExercise,
  SuggestGoals,
  SuggestionReason,
  SuggestState,
  Suggestion,
} from "./suggest/suggestTypes";
export type { PlanAdjusted, PlanDayExercise, KeptExercise } from "./suggest/suggestTypes";
export { toAcceptedExercises } from "./suggest/toAcceptedExercises";
export type { AcceptedExercise } from "./suggest/toAcceptedExercises";

export {
  CUSTOM_EXERCISE_ROLE_WEIGHTS,
  customExerciseMechanic,
  customExerciseMuscles,
  customExercisePayload,
  validateCustomExerciseDraft,
} from "./customExercise";
export type {
  CleanCustomExercise,
  CustomExerciseChoice,
  CustomExerciseDraft,
  CustomExerciseDraftMuscle,
  CustomExerciseField,
  CustomExerciseIssue,
  CustomExerciseMuscle,
  CustomExercisePayload,
  CustomExerciseRule,
} from "./customExercise";
export { parseAcceptedSuggestion } from "./parseAcceptedSuggestion";
export type { ParsedAcceptedSuggestion } from "./parseAcceptedSuggestion";

export { exerciseSetRows, sessionExercises } from "./exerciseRows";
export type {
  ExerciseSetRow,
  SessionExercise,
  SessionRow,
  SessionRowEntry,
  SetRowState,
} from "./exerciseRows";
export {
  TREND_RANGES,
  TREND_RANGE_WEEKS,
  exerciseWeeklyTrend,
  trendReadWindow,
  weeksWithoutProgress,
} from "./exerciseTrend";
export type {
  ExerciseTrend,
  TrendChange,
  TrendEntry,
  TrendRange,
  TrendSet,
  TrendValue,
} from "./exerciseTrend";
export { bestSetPerWeek } from "./bestSetPerWeek";
export { trendSeries } from "./trendSeries";
export type { TrendSeries, TrendSeriesPoint } from "./trendSeries";
export { routineTrendsByDay } from "./routineTrends";
export type { RoutineDayTrends } from "./routineTrends";

export {
  CHECKIN_STREAK_DAYS,
  DEFAULT_TRAINING_REMINDER_SETTINGS,
  EASE_REMINDER_TIME,
  MISSED_LOOKBACK_DAYS,
  MISSED_REMINDER_TIME,
  PROGRESS_REMINDER_TIME,
  hasExerciseGainThisWeek,
  planTrainingReminders,
} from "./trainingReminders";
export type {
  PlannedTrainingReminder,
  TrainingReminderInput,
  TrainingReminderRoutineDay,
  TrainingReminderSession,
  TrainingReminderSettings,
} from "./trainingReminders";
export { weekDayLookOf, type WeekDayLook } from "./weekDayLook";
export { workingNumberOfRow } from "./exerciseRows";
export {
  changedGoalAnswers,
  firstUnansweredStep,
  goalAnswersOfRow,
  GOAL_STARTING_ANSWERS,
  goalDraftReducer,
  hasGoalDraftChanged,
  initialGoalDraft,
  isGoalStepAnswered,
} from "./goalDraft";
export type { GoalDraft, GoalDraftAction, GoalDraftAnswers } from "./goalDraft";
export { priorityFigureValues } from "./priorityFigureValues";
export { sessionHeatReadingTime } from "./sessionProgress";
export {
  DEFAULT_FORM_MEDIA_PREFERENCE,
  FORM_MEDIA_PREFERENCES,
  FREE_EXERCISE_DB_COMMIT,
  exerciseFormMediaDisplayOf,
  exerciseFormMediaOf,
  exerciseFormMediaSetOf,
  freeExerciseDbImagePathSchema,
  freeExerciseDbImageUrl,
  formMediaPreferenceOf,
  formMediaToShow,
  shownExerciseFormMediaSchema,
  youtubeThumbnailUrl,
  youtubeVideoIdSchema,
  youtubeWatchUrl,
} from "./formMedia";
export type {
  ExerciseFormMedia,
  ExerciseFormMediaDisplay,
  ExerciseFormMediaRow,
  ExerciseFormMediaSet,
  ExerciseFormMediaToShow,
  ExerciseFormMediaToShowDisplay,
  ExerciseFormPhotos,
  ExerciseFormVideo,
  FormMediaPreference,
} from "./formMedia";
export { buildWeekFromGoal } from "./buildWeekFromGoal";
export type {
  BuiltWeek,
  BuiltWeekDay,
  WeekGoal,
  WeekRefusal,
  WeekResult,
  WeekSplit,
} from "./buildWeekFromGoal";
export {
  DAY_KINDS,
  DAYS_PER_WEEK,
  SPLIT_LEANS,
  WEEK_BUILD_PARAMS_V2,
  WEEK_BUILD_PARAMS_V3,
} from "./weekBuildParams";
export { STAPLE_TIERS_V1 } from "./stapleExercises";
export type { StapleTier } from "./stapleExercises";
export type { DayKind, DaysPerWeek, SplitLean, WeekBuildParams } from "./weekBuildParams";
