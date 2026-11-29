import React from 'react';
import { Button, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { EgymMwa } from '@egym-private/mwa-sdk/react-native';
import type { RmwaProfileFile } from '../src/rmwa/profileFiles';
import { loadRmwaProfiles } from '../src/rmwa/profiles';
import { RmwaHome } from '../src/rmwa/RmwaHome';

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('@egym-private/mwa-sdk/react-native', () => ({
  EgymMwa: { open: jest.fn(), close: jest.fn().mockResolvedValue(false) },
}));

const openMock = jest.mocked(EgymMwa.open);

const { btoa } = globalThis as unknown as { btoa(data: string): string };

const base64Url = (value: object) =>
  btoa(JSON.stringify(value))
    .replace(/[=]+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

// An unsigned stand-in: the app reads exp and never checks the signature.
const token = (payload: object) =>
  `${base64Url({ alg: 'RS256', typ: 'JWT' })}.${base64Url(payload)}.signature`;

const nowSeconds = () => Math.floor(Date.now() / 1000);

const profileFile = (
  profileId: string,
  channel: string,
  exp: number,
  environment = 'ext-1',
): RmwaProfileFile & { content: Record<string, any> } => ({
  fileName: `${profileId}.rmwa-profile.json`,
  content: {
    version: 1,
    profileId,
    environment,
    channel,
    context: {
      clientId: 'rmwabrand',
      gymLocation: '999',
      email: 'member@example.com',
      memberId: token({ sub: '12345', exp }),
    },
  },
});

const changed = (change: (content: Record<string, any>) => void) => {
  const file = profileFile('ext-1-test', 'rmwadevelop', nowSeconds() + 3600);
  change(file.content);
  return file;
};

describe('loadRmwaProfiles', () => {
  test('no file means only the sample context', () => {
    expect(loadRmwaProfiles([])).toEqual({ profiles: [], invalid: [] });
  });

  test('a valid file gives the profile and the expiry of its token', () => {
    const exp = nowSeconds() + 3600;
    const file = profileFile('ext-1-rmwabrand', 'rmwadevelop', exp);

    expect(loadRmwaProfiles([file])).toEqual({
      profiles: [
        {
          fileName: 'ext-1-rmwabrand.rmwa-profile.json',
          profileId: 'ext-1-rmwabrand',
          environment: 'ext-1',
          channel: 'rmwadevelop',
          context: file.content.context,
          expiresAt: exp * 1000,
        },
      ],
      invalid: [],
    });
  });

  test.each<[string, RmwaProfileFile, string]>([
    [
      'a file that is not an object',
      { fileName: 'list.rmwa-profile.json', content: [] },
      'The file is not a JSON object.',
    ],
    [
      'a missing version',
      changed(content => delete content.version),
      'Field "version" is missing.',
    ],
    [
      'another version',
      changed(content => (content.version = 2)),
      'Version 2 is not supported; use 1.',
    ],
    [
      'another environment',
      changed(content => (content.environment = 'prod')),
      'Environment "prod" is not supported; use ext-1 or production.',
    ],
    [
      'a missing channel',
      changed(content => delete content.channel),
      'Field "channel" is missing.',
    ],
    [
      'a blank profile id',
      changed(content => (content.profileId = ' ')),
      'Field "profileId" is blank.',
    ],
    [
      'an unknown field',
      changed(content => (content.url = 'https://example.com')),
      'Unknown field "url".',
    ],
    [
      'a missing context',
      changed(content => delete content.context),
      'Field "context" is missing.',
    ],
    [
      'an unknown context field',
      changed(content => (content.context.firstName = 'Member')),
      'Unknown field "context.firstName".',
    ],
    [
      'a missing email',
      changed(content => delete content.context.email),
      'Field "context.email" is missing.',
    ],
    [
      'a context value that is not a string',
      changed(content => (content.context.gymLocation = 999)),
      'Field "context.gymLocation" is not a string.',
    ],
    [
      'a member id that is not a JWT',
      changed(content => (content.context.memberId = '12345')),
      'Field "context.memberId" is not a JWT with an exp claim.',
    ],
    [
      'a member id token without exp',
      changed(content => (content.context.memberId = token({ sub: '12345' }))),
      'Field "context.memberId" is not a JWT with an exp claim.',
    ],
  ])('rejects %s and says why', (_, file, reason) => {
    expect(loadRmwaProfiles([file])).toEqual({
      profiles: [],
      invalid: [{ fileName: file.fileName, reason }],
    });
  });
});

describe('RmwaHome', () => {
  const valid = profileFile(
    'ext-1-rmwabrand',
    'rmwadevelop',
    nowSeconds() + 3600,
  );
  const expired = profileFile(
    'ext-1-expired',
    'rmwadevelop',
    nowSeconds() - 60,
  );
  const broken: RmwaProfileFile = {
    fileName: 'broken.rmwa-profile.json',
    content: { ...valid.content, version: 2 },
  };

  const renderHome = async (files: RmwaProfileFile[]) => {
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <RmwaHome rmwaProfiles={loadRmwaProfiles(files)} />,
      );
    });
    return renderer!.root;
  };

  const options = (root: ReactTestRenderer.ReactTestInstance) =>
    root.findAll(node => node.props.accessibilityRole === 'radio', {
      deep: false,
    });

  const optionLabels = (root: ReactTestRenderer.ReactTestInstance) =>
    options(root).map(option => option.findByType(Text).props.children);

  const texts = (root: ReactTestRenderer.ReactTestInstance) =>
    root.findAllByType(Text).map(text => text.props.children);

  const select = async (
    root: ReactTestRenderer.ReactTestInstance,
    label: string,
  ) => {
    const option = options(root).find(candidate =>
      candidate.findByType(Text).props.children.endsWith(` ${label}`),
    );
    await ReactTestRenderer.act(async () => option!.props.onPress());
  };

  const press = async (
    root: ReactTestRenderer.ReactTestInstance,
    title: string,
  ) => {
    const button = root
      .findAllByType(Button)
      .find(candidate => candidate.props.title === title);
    await ReactTestRenderer.act(async () => button!.props.onPress());
  };

  beforeEach(() => {
    jest.clearAllMocks();
    openMock.mockResolvedValue({ closedBy: 'dismiss' });
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('the picker lists the sample context first and each profile file, and says why a file is not used', async () => {
    const root = await renderHome([valid, expired, broken]);

    expect(optionLabels(root)).toEqual([
      '● Sample context',
      '○ ext-1-rmwabrand',
      '○ ext-1-expired',
    ]);
    expect(texts(root)).toContain(
      'broken.rmwa-profile.json is not used: Version 2 is not supported; use 1.',
    );
    expect(
      root.findAllByType(Button).map(button => button.props.title),
    ).toEqual(['Workouts MWA', 'Bioage MWA', 'NFC MWA', 'Reference MWA']);
  });

  test('without profile files the picker says how to add one', async () => {
    const root = await renderHome([]);

    expect(optionLabels(root)).toEqual(['● Sample context']);
    expect(texts(root)).toContain(
      'No RMWA profile. To add one, see "RMWA mode" in the README.',
    );
  });

  test('the sample context stays the default', async () => {
    const root = await renderHome([valid]);

    await press(root, 'Workouts MWA');

    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'reference',
        initialContext: expect.objectContaining({ email: 'email@example.com' }),
      }),
    );
  });

  test.each([
    ['Workouts MWA', 'workouts', '851e0894'],
    ['Bioage MWA', 'bioage', '068a3720'],
  ])(
    '%s opens as the selected profile on its channel',
    async (title, app, appId) => {
      const root = await renderHome([valid]);
      await select(root, 'ext-1-rmwabrand');

      await press(root, title);

      expect(openMock).toHaveBeenCalledWith({
        appId,
        channel: 'rmwadevelop',
        startingRoute: `/${app}/home`,
        initialContext: {
          clientId: 'rmwabrand',
          gymLocation: '999',
          email: 'member@example.com',
          memberId: valid.content.context.memberId,
          url: 'https://mwa-api.ext-1.test.co.egym.coffee',
          language: 'en-US',
          measurementSystem: 'METRIC',
        },
      });
    },
  );

  test('NFC keeps the sample context with a profile selected', async () => {
    const root = await renderHome([valid]);
    await select(root, 'ext-1-rmwabrand');

    await press(root, 'NFC MWA');

    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: 'dcbe378a',
        channel: 'reference',
        initialContext: expect.objectContaining({ email: 'email@example.com' }),
      }),
    );
  });

  test('the selected profile shows when its token expires', async () => {
    const root = await renderHome([valid]);

    await select(root, 'ext-1-rmwabrand');

    expect(optionLabels(root)).toEqual([
      '○ Sample context',
      '● ext-1-rmwabrand',
    ]);
    expect(texts(root)).toContainEqual(
      expect.stringMatching(
        /^ext-1: rmwabrand, gym 999, channel rmwadevelop\. The token expires at \d\d:\d\d, in 60 min\.$/,
      ),
    );
  });

  test('a production profile opens on the production host and says it is production', async () => {
    const production = profileFile(
      'production-test',
      'rmwabrandproduction',
      nowSeconds() + 3600,
      'production',
    );
    const root = await renderHome([valid, production]);
    await select(root, 'production-test');

    await press(root, 'Workouts MWA');

    expect(texts(root)).toContainEqual(
      expect.stringMatching(
        /^production: rmwabrand, gym 999, channel rmwabrandproduction\. /,
      ),
    );
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'rmwabrandproduction',
        initialContext: expect.objectContaining({
          memberId: production.content.context.memberId,
          url: 'https://mwa-api.int.api.egym.com',
        }),
      }),
    );
  });

  test('an expired token does not open the MWA and asks for a refresh', async () => {
    const root = await renderHome([expired]);
    await select(root, 'ext-1-expired');

    await press(root, 'Workouts MWA');
    await press(root, 'Bioage MWA');

    expect(openMock).not.toHaveBeenCalled();
    expect(texts(root)).toContainEqual(
      expect.stringMatching(
        /The token expired at \d\d:\d\d\. Run scripts\/rmwa-profile\.sh --refresh, then reload the app\.$/,
      ),
    );
  });

  test('a token that expires while the app runs does not open the MWA', async () => {
    const root = await renderHome([valid]);
    await select(root, 'ext-1-rmwabrand');
    jest.spyOn(Date, 'now').mockReturnValue((nowSeconds() + 3601) * 1000);

    await press(root, 'Workouts MWA');

    expect(openMock).not.toHaveBeenCalled();
    expect(texts(root)).toContainEqual(
      expect.stringContaining('Run scripts/rmwa-profile.sh --refresh'),
    );
  });
});
