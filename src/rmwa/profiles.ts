import type { LoggedInMember } from '../mwas';
import { readRmwaProfileFiles, type RmwaProfileFile } from './profileFiles';

/** The mwa-api host of each environment; the MWAs add /mwa/api to it. */
const mwaApiURLs = {
  'ext-1': 'https://mwa-api.ext-1.test.co.egym.coffee',
  production: 'https://mwa-api.int.api.egym.com',
};

export type RmwaEnvironment = keyof typeof mwaApiURLs;

const isEnvironment = (value: unknown): value is RmwaEnvironment =>
  typeof value === 'string' && Object.keys(mwaApiURLs).includes(value);

export type RmwaProfile = {
  fileName: string;
  profileId: string;
  environment: RmwaEnvironment;
  channel: string;
  context: {
    clientId: string;
    gymLocation: string;
    email: string;
    memberId: string;
  };
  /** When the memberId token expires, in milliseconds since 1970: its exp claim, read without verification. */
  expiresAt: number;
};

export type InvalidRmwaProfile = {
  fileName: string;
  reason: string;
};

export type RmwaProfiles = {
  profiles: RmwaProfile[];
  invalid: InvalidRmwaProfile[];
};

const fileKeys = ['version', 'profileId', 'environment', 'channel', 'context'];
const contextKeys = ['clientId', 'gymLocation', 'email', 'memberId'];
const base64UrlChars =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const decodeBase64Url = (text: string): string | null => {
  const values = [...text].map(char => base64UrlChars.indexOf(char));
  if (values.includes(-1) || values.length % 4 === 1) {
    return null;
  }
  let decoded = '';
  for (let start = 0; start < values.length; start += 4) {
    const group = values.slice(start, start + 4);
    // Four characters carry 24 bits, three bytes; a shorter last group carries fewer bytes.
    const bits =
      group.reduce((sum, value) => sum * 64 + value, 0) *
      64 ** (4 - group.length);
    const bytes = [
      Math.floor(bits / 65536),
      Math.floor(bits / 256) % 256,
      bits % 256,
    ];
    decoded += String.fromCharCode(...bytes.slice(0, group.length - 1));
  }
  return decoded;
};

/** The exp claim of a JWT in milliseconds, or null. The app does not verify the token: the backend does. */
const tokenExpiry = (token: string): number | null => {
  const parts = token.split('.');
  const payload = parts.length === 3 ? decodeBase64Url(parts[1]) : null;
  if (payload === null) {
    return null;
  }
  try {
    const { exp } = JSON.parse(payload) as { exp?: unknown };
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
};

const unknownKey = (object: Record<string, unknown>, keys: string[]) =>
  Object.keys(object).find(key => !keys.includes(key));

const stringProblem = (value: unknown, name: string): string | null => {
  if (value === undefined) {
    return `Field "${name}" is missing.`;
  }
  if (typeof value !== 'string') {
    return `Field "${name}" is not a string.`;
  }
  return value.trim() === '' ? `Field "${name}" is blank.` : null;
};

const parseProfile = ({
  fileName,
  content,
}: RmwaProfileFile): RmwaProfile | InvalidRmwaProfile => {
  const invalid = (reason: string) => ({ fileName, reason });
  if (!isObject(content)) {
    return invalid('The file is not a JSON object.');
  }
  const extraKey = unknownKey(content, fileKeys);
  if (extraKey !== undefined) {
    return invalid(`Unknown field "${extraKey}".`);
  }
  if (content.version === undefined) {
    return invalid('Field "version" is missing.');
  }
  if (content.version !== 1) {
    return invalid(
      `Version ${JSON.stringify(content.version)} is not supported; use 1.`,
    );
  }
  for (const key of ['profileId', 'environment', 'channel']) {
    const problem = stringProblem(content[key], key);
    if (problem) {
      return invalid(problem);
    }
  }
  if (!isEnvironment(content.environment)) {
    return invalid(
      `Environment "${content.environment}" is not supported; use ext-1 or production.`,
    );
  }
  const context = content.context;
  if (!isObject(context)) {
    return invalid(
      context === undefined
        ? 'Field "context" is missing.'
        : 'Field "context" is not an object.',
    );
  }
  const extraContextKey = unknownKey(context, contextKeys);
  if (extraContextKey !== undefined) {
    return invalid(`Unknown field "context.${extraContextKey}".`);
  }
  for (const key of contextKeys) {
    const problem = stringProblem(context[key], `context.${key}`);
    if (problem) {
      return invalid(problem);
    }
  }
  const expiresAt = tokenExpiry(context.memberId as string);
  if (expiresAt === null) {
    return invalid('Field "context.memberId" is not a JWT with an exp claim.');
  }
  return {
    fileName,
    profileId: content.profileId as string,
    environment: content.environment,
    channel: content.channel as string,
    context: {
      clientId: context.clientId as string,
      gymLocation: context.gymLocation as string,
      email: context.email as string,
      memberId: context.memberId as string,
    },
    expiresAt,
  };
};

/** Reads the local RMWA profiles; an invalid file is listed with the reason and never opens an MWA. */
export const loadRmwaProfiles = (
  files: RmwaProfileFile[] = readRmwaProfileFiles(),
): RmwaProfiles => {
  const result: RmwaProfiles = { profiles: [], invalid: [] };
  for (const parsed of files.map(parseProfile)) {
    if ('reason' in parsed) {
      result.invalid.push(parsed);
    } else {
      result.profiles.push(parsed);
    }
  }
  return result;
};

export const isExpired = (profile: RmwaProfile, now: number) =>
  profile.expiresAt <= now;

/** Workouts and Bioage open on the profile's channel with this context. */
export const rmwaMember = (profile: RmwaProfile): LoggedInMember => ({
  channel: profile.channel,
  initialContext: {
    ...profile.context,
    url: mwaApiURLs[profile.environment],
    language: 'en-US',
    measurementSystem: 'METRIC',
  },
  expiresAt: profile.expiresAt,
});
