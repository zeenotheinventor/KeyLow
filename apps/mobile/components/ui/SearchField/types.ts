import type { ReactNode, Ref } from "react";
import type { TextInput } from "react-native";

export type SearchFieldProps = {
  /** The field's text input, so a screen can move the cursor into it with `focus()`. */
  ref?: Ref<TextInput> | undefined;
  /** The field's accessible name, such as "Search foods". */
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Called when the keyboard's search key is pressed. */
  onSubmitEditing?: () => void;
  /** Opens the keyboard when the field appears. */
  autoFocus?: boolean;
  /**
   * A control that empties the field, drawn while the field has text. The boards draw none, so a
   * screen only gets one by passing it. Its `label` is what a screen reader says.
   */
  clear?: { label: string; onPress: () => void } | undefined;
  /** The slot at the trailing edge, for the scan control: a ghost `IconButton`. */
  trailing?: ReactNode;
  /**
   * `dock`, the default, is the sheet's field at the bottom of the screen above the keyboard, with a
   * hairline over it and the screen's sides. `inline` is the field alone, for a screen that places it among
   * its content, such as the recipe library's, which has no sides or keyboard lift of its own to give.
   */
  placement?: "dock" | "inline" | undefined;
  /**
   * A control drawn after the field in the dock, 8 points from it, such as the plate's Log foods button.
   * The field shrinks to the space it leaves. Only a `dock` field has one: an `inline` field is the field
   * alone. Leave it out and the dock is the field alone.
   */
  dockAction?: ReactNode;
  /** Dims the field to 40 percent and stops it taking text, such as while the list it filters loads. */
  disabled?: boolean | undefined;
};
