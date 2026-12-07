import {
  photoFirstUseStorageKey,
  readPhotoFirstUseSeen,
  writePhotoFirstUseSeen,
} from "../../lib/photoLog";
import {
  asyncStorageFake,
  asyncStorageItems,
  resetAsyncStorageFake,
} from "../support/asyncStorageFake";

jest.mock(
  "@react-native-async-storage/async-storage",
  () =>
    jest.requireActual<typeof import("../support/asyncStorageFake")>("../support/asyncStorageFake")
      .asyncStorageFake,
);

describe("the photo first use mark", () => {
  beforeEach(() => {
    resetAsyncStorageFake();
  });

  it("should read as not seen when nothing is stored", async () => {
    expect(await readPhotoFirstUseSeen()).toBe(false);
  });

  it("should read as seen once it has been written", async () => {
    await writePhotoFirstUseSeen();

    expect(asyncStorageItems.get(photoFirstUseStorageKey)).toBe("true");
    expect(await readPhotoFirstUseSeen()).toBe(true);
  });

  it("should read as not seen when the store cannot be read, so the notice shows again", async () => {
    jest.spyOn(asyncStorageFake.default, "getItem").mockRejectedValueOnce(new Error("unreadable"));

    expect(await readPhotoFirstUseSeen()).toBe(false);
  });

  it("should not raise when the mark cannot be stored", async () => {
    jest.spyOn(asyncStorageFake.default, "setItem").mockRejectedValueOnce(new Error("full"));

    await expect(writePhotoFirstUseSeen()).resolves.toBeUndefined();
  });
});
