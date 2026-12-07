import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const mobileRoot = path.join(__dirname, "..", "..");
const photoCaptureFolder = path.join(mobileRoot, "components", "PhotoCapture");
const photoRoute = path.join(mobileRoot, "app", "foods", "photo.tsx");

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const sourceFiles = [...filesUnder(photoCaptureFolder), photoRoute];

// Every module a file names, however it is named: an import, a type import, a re-export, a require or a dynamic import.
const MODULE_SPECIFIER = /(?:from\s+|require\(\s*|import\(\s*|import\s+)["']([^"']+)["']/g;

const importedModules = (source: string) =>
  Array.from(source.matchAll(MODULE_SPECIFIER), (match) => match[1] ?? "");

// A photo is never kept: no camera roll, no library, no image cache on the disk, nothing in the phone's small store.
const forbiddenModules = [
  "expo-media-library",
  "expo-image-picker",
  "expo-image",
  "@react-native-async-storage/async-storage",
];

const isForbidden = (specifier: string) =>
  forbiddenModules.some((module) => specifier === module || specifier.startsWith(`${module}/`));

describe("the photo screen's source", () => {
  it("should find the screen's files", () => {
    expect(sourceFiles.length).toBeGreaterThan(5);
    expect(sourceFiles).toContain(photoRoute);
  });

  it.each(sourceFiles.map((file) => [path.relative(mobileRoot, file), file]))(
    "should not reach the camera roll, a picture library, an image cache or AsyncStorage in %s",
    (_name, file) => {
      const source = readFileSync(file, "utf8");

      expect(importedModules(source).filter(isForbidden)).toEqual([]);
      expect(source).not.toMatch(/AsyncStorage/);
    },
  );

  it("should be listed in the foods stack, presented as the scanner is", () => {
    const layout = readFileSync(path.join(mobileRoot, "app", "foods", "_layout.tsx"), "utf8");

    expect(layout).toContain('<Stack.Screen name="photo" />');
  });
});
