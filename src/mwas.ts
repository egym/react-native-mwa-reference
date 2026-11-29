/** One MWA button: what the app passes to `EgymMwa.open`. */
export type Mwa = {
  title: string;
  appId: string;
  channel: string;
  startingRoute: string;
  initialContext: Record<string, unknown>;
  /** When the member token in the initial context expires, in milliseconds since 1970. */
  expiresAt?: number;
};

const sampleContext = {
  email: 'email@example.com',
  firstName: 'Oleksandr',
  lastName: 'Usyk',
  dateOfBirth: '1990-01-01',
  gymLocation: 'DE01',
  language: 'de-DE',
  measurementSystem: 'METRIC',
  gender: 'MALE',
  // memberId: '<JWT>', // unique member id signed in a JWT
  cardNumber: '000123123123', // 12 digit number with leading zeros
};

/** A logged-in member or an RMWA profile: its MWAs open with this context on this channel. */
export type LoggedInMember = {
  initialContext: Record<string, unknown>;
  channel: string;
  expiresAt?: number;
};

const createMwa = (
  title: string,
  app: string,
  appId: string,
  member?: LoggedInMember,
): Mwa => ({
  title,
  appId,
  channel: member?.channel ?? 'reference',
  startingRoute: `/${app}/home`,
  initialContext: member?.initialContext ?? sampleContext,
  expiresAt: member?.expiresAt,
});

// The web reference MWA (egym/mwa-reference) demos the EGYM plugins, the MWA navigation plugin among them.
const referenceMwa: Mwa = {
  title: 'Reference MWA',
  appId: '9d727e58',
  channel: 'develop',
  startingRoute: '/home',
  initialContext: sampleContext,
};

// A BMA member drives Workouts and NFC; an RMWA profile drives Workouts and Bioage. The app never passes both.
// The reference MWA always runs with the sample context.
export const createMwas = (
  member?: LoggedInMember,
  rmwaProfile?: LoggedInMember,
): Mwa[] => [
  createMwa('Workouts MWA', 'workouts', '851e0894', rmwaProfile ?? member),
  createMwa('Bioage MWA', 'bioage', '068a3720', rmwaProfile),
  createMwa('NFC MWA', 'nfc', 'dcbe378a', member),
  referenceMwa,
];
