/**
 * The one iOS camera purpose string for the whole app. It must name every use of the camera (barcode
 * scanning and meal photos), because App Review checks the string against each use. app.json cannot
 * import it, so apps/mobile/test/appConfig.test.ts holds the two together. Changing it moves the Expo
 * fingerprint and needs new builds.
 */
export const CAMERA_SYSTEM_PURPOSE =
  "Ki-Lo uses the camera to scan food barcodes and to take photos of your meals so it can name the foods for you.";
