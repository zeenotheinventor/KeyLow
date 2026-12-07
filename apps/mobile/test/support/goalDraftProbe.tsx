import { Text } from "react-native";

import { useGoalDraft } from "../../components/GoalQuestionnaire";

/** What a question would read from the flow's draft, as words, for the tests of the layout. */
export function DraftProbe() {
  const { draft, hasChanges } = useGoalDraft();

  return (
    <>
      <Text role="heading">{hasChanges ? "Changed" : "Unchanged"}</Text>
      <Text>{`${draft.session_minutes ?? 0} minutes`}</Text>
    </>
  );
}
