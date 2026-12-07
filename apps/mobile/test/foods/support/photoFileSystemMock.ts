/** What the fake file system saw. A test reads it, and `resetFileSystem` clears it. */
export const fileSystem = {
  deletedFiles: jest.fn<undefined, [string]>(),
  deletedEntries: jest.fn<undefined, [string]>(),
  /** The folders the screen listed, as paths. */
  listedFolders: [] as string[],
  /** What is in the camera's cache folder, as paths. Anything else the app keeps is not listed. */
  cameraFolderEntries: [] as string[],
  cameraFolderExists: true,
};

const CACHE = "file:///cache";
const CAMERA_FOLDER = `${CACHE}/Camera`;

export function resetFileSystem(): void {
  fileSystem.deletedFiles.mockReset();
  fileSystem.deletedEntries.mockReset();
  fileSystem.listedFolders = [];
  fileSystem.cameraFolderEntries = [`${CAMERA_FOLDER}/left-behind.jpg`];
  fileSystem.cameraFolderExists = true;
}

type Part = string | { uri: string };
const pathOf = (parts: Part[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");

class FakeFile {
  constructor(readonly uri: string) {}

  delete(): void {
    fileSystem.deletedFiles(this.uri);
  }
}

class FakeDirectory {
  readonly uri: string;

  constructor(...parts: Part[]) {
    this.uri = pathOf(parts);
  }

  get exists(): boolean {
    return this.uri === CAMERA_FOLDER && fileSystem.cameraFolderExists;
  }

  list(): { delete: () => void }[] {
    fileSystem.listedFolders.push(this.uri);
    return (this.uri === CAMERA_FOLDER ? fileSystem.cameraFolderEntries : []).map((entry) => ({
      delete: () => {
        fileSystem.deletedEntries(entry);
      },
    }));
  }
}

export const mockExpoFileSystem = {
  File: FakeFile,
  Directory: FakeDirectory,
  Paths: { cache: { uri: CACHE } },
};
