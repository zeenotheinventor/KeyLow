import { Redirect } from "expo-router";

import { BuiltRoutineScreen, useGoalRoutineBuild } from "../../components/GoalQuestionnaire";
import { trainPath } from "../../lib/routineRoutes";

// The routine the goal flow built, which Your priorities pushes once the build lands. The routine is held by
// the flow's build, and an address cannot carry one, so an address opened with nothing built, as after a cold
// link, has nothing to show and goes to Train.
export default function GoalRoutineRoute() {
  const { builtRoutine } = useGoalRoutineBuild();

  if (builtRoutine === null) {
    return <Redirect href={trainPath()} />;
  }

  return <BuiltRoutineScreen routine={builtRoutine} />;
}
