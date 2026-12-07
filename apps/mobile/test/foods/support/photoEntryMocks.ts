import { mockPhotoExpoCamera } from "./photoCameraMock";
import { mockPhotoApiClient } from "./photoReadMock";
import { mockSearchApiClient } from "./searchApiClientMock";

/**
 * The two answers the way in to photo logging asks of the outside world: whether the server says photo logging
 * is on, and whether the build's configuration carries the camera. A test sets them, and `resetPhotoEntryGate`
 * puts them back to off.
 */
export const photoEntryGate = { serverSaysOn: false, buildCarriesCapture: false };

export function resetPhotoEntryGate(): void {
  photoEntryGate.serverSaysOn = false;
  photoEntryGate.buildCarriesCapture = false;
}

/** The search's api client with the photo screen's hooks beside it, and the server's answer from `photoEntryGate`. */
export const mockPhotoEntryApiClient = {
  ...mockSearchApiClient,
  usePhotoRead: mockPhotoApiClient.usePhotoRead,
  useAssistantStatus: mockPhotoApiClient.useAssistantStatus,
  usePhotoLogAvailable: () => photoEntryGate.serverSaysOn,
};

/** `expo-constants`, reporting the flag the build carries from `photoEntryGate`. */
export const mockPhotoEntryConstants = {
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: photoEntryGate.buildCarriesCapture ? { photoCapture: true } : {} };
    },
  },
};

/** How many times the camera permission hook has run, which is how a test shows the camera screen never mounted. */
export const photoEntryCamera = { permissionHookCalls: 0 };

export function resetPhotoEntryCamera(): void {
  photoEntryCamera.permissionHookCalls = 0;
}

/** The photo screen's fake camera, with the permission hook counted. */
export const mockPhotoEntryExpoCamera = {
  ...mockPhotoExpoCamera,
  useCameraPermissions: () => {
    photoEntryCamera.permissionHookCalls += 1;
    return mockPhotoExpoCamera.useCameraPermissions();
  },
};
