import { Component, createElement } from "react";
import { View } from "react-native";

import { mockExpoCamera } from "../../support/expoCameraMock";

import type { CameraCapturedPicture, CameraPictureOptions, CameraViewProps } from "expo-camera";

/** What the fake camera does. A test sets these, and `resetPhotoCamera` puts them back. */
export const photoCamera = {
  /** The props of the latest render, which outlive an unmount so a test can raise `onCameraReady` late. */
  props: undefined as CameraViewProps | undefined,
  takePictureAsync: jest.fn<Promise<CameraCapturedPicture>, [CameraPictureOptions?]>(),
  getAvailablePictureSizesAsync: jest.fn<Promise<string[]>, []>(),
};

/** A short synthetic string. It is not a photo, and no photo file is read or kept for any test. */
export const fakeBase64 = "c3ludGhldGljIHBob3RvIGJ5dGVz";
export const fakePictureUri = "file:///cache/Camera/synthetic-picture.jpg";

/** What the camera resolves with: where it wrote the file, and the photo's base64 as it came. */
export const fakePicture: CameraCapturedPicture = {
  uri: fakePictureUri,
  width: 720,
  height: 1280,
  format: "jpg",
  base64: fakeBase64,
};

/** A picture the camera wrote with no base64 in the answer. */
export const fakePictureWithoutBase64: CameraCapturedPicture = {
  uri: fakePictureUri,
  width: 720,
  height: 1280,
  format: "jpg",
};

export function resetPhotoCamera(): void {
  photoCamera.props = undefined;
  photoCamera.takePictureAsync.mockReset();
  photoCamera.takePictureAsync.mockResolvedValue(fakePicture);
  photoCamera.getAvailablePictureSizesAsync.mockReset();
  photoCamera.getAvailablePictureSizesAsync.mockResolvedValue(["1920x1080", "1280x720", "Photo"]);
}

// A class, as the real `CameraView` is, so a `ref` reaches an instance with the two methods the screen calls.
class FakeCameraView extends Component<CameraViewProps> {
  takePictureAsync = (options?: CameraPictureOptions) => photoCamera.takePictureAsync(options);
  getAvailablePictureSizesAsync = () => photoCamera.getAvailablePictureSizesAsync();

  render() {
    photoCamera.props = this.props;
    return createElement(View, null);
  }
}

export const mockPhotoExpoCamera = { ...mockExpoCamera, CameraView: FakeCameraView };
