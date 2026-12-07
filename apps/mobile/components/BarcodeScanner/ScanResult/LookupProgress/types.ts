export type LookupProgressProps = {
  /** What is happening, from `@keylow/core/copy`. */
  message: string;
  /** A second, quieter line under the message, said with it as one status. Left out, there is none. */
  detail?: string | undefined;
};
