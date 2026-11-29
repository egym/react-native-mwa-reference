export type RmwaProfileFile = {
  fileName: string;
  content: unknown;
};

declare global {
  interface NodeRequire {
    context(
      directory: string,
      recursive: boolean,
      filter: RegExp,
    ): { keys(): string[]; (key: string): unknown };
  }
}

/**
 * The profile files in the git-ignored folder rmwa-profiles that exist when Metro builds (README, RMWA mode).
 * Without the folder the list is empty. metro.config.js turns require.context on.
 */
export const readRmwaProfileFiles = (): RmwaProfileFile[] => {
  const folder = require.context(
    '../../rmwa-profiles',
    false,
    /\.rmwa-profile\.json$/,
  );
  return folder.keys().map(key => ({
    fileName: key.replace(/^\.\//, ''),
    content: folder(key),
  }));
};
