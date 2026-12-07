export type FoodPhotoGateInputs = {
  /** The server's answer to whether photo logging is on. */
  serverSaysOn: boolean;
  /** Whether this build's configuration says it carries the camera. */
  buildCarriesCapture: boolean;
  isDevelopmentBuild: boolean;
};

/**
 * Whether the app may offer a photo of food, and open the photo screen. The server's answer always decides. A
 * development build is exempt from the build's flag, never from the server's answer, so production, where the
 * server says off, stays dark in every build.
 */
export function canOfferFoodPhoto({
  serverSaysOn,
  buildCarriesCapture,
  isDevelopmentBuild,
}: FoodPhotoGateInputs): boolean {
  return serverSaysOn && (buildCarriesCapture || isDevelopmentBuild);
}
