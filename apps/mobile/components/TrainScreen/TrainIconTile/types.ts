import type { IconName } from "../../ui";

export type TrainIconTileProps = {
  name: IconName;
  /** The icon's colour: the secondary ink of most tiles, or the warning one of the tile that says something went wrong. Defaults to `secondary`. */
  tone?: "secondary" | "warning" | undefined;
};
