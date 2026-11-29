import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MwaHome } from '../MwaHome';
import { createMwas, type Mwa } from '../mwas';
import {
  isExpired,
  rmwaMember,
  type RmwaProfile,
  type RmwaProfiles,
} from './profiles';

type RmwaHomeProps = {
  rmwaProfiles: RmwaProfiles;
};

const pad = (value: number) => String(value).padStart(2, '0');

const clockTime = (milliseconds: number) => {
  const date = new Date(milliseconds);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const profileStatus = (profile: RmwaProfile, now: number) => {
  const { clientId, gymLocation } = profile.context;
  const member = `${profile.environment}: ${clientId}, gym ${gymLocation}, channel ${profile.channel}.`;
  if (isExpired(profile, now)) {
    return `${member} The token expired at ${clockTime(
      profile.expiresAt,
    )}. Run scripts/rmwa-profile.sh --refresh, then reload the app.`;
  }
  const minutes = Math.ceil((profile.expiresAt - now) / 60_000);
  return `${member} The token expires at ${clockTime(
    profile.expiresAt,
  )}, in ${minutes} min.`;
};

/** The MWA buttons with a profile picker: the sample context, or a local RMWA profile for Workouts and Bioage. */
export function RmwaHome({ rmwaProfiles }: RmwaHomeProps) {
  const { profiles, invalid } = rmwaProfiles;
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const selected =
    profiles.find(profile => profile.fileName === selectedFile) ?? null;
  const mwas = useMemo(
    () => createMwas(undefined, selected ? rmwaMember(selected) : undefined),
    [selected],
  );

  const select = (fileName: string | null) => {
    setSelectedFile(fileName);
    setNow(Date.now());
  };

  // An expired token never opens the MWA, and the app never falls back to another identity.
  const canOpen = (mwa: Mwa) => {
    if (mwa.expiresAt === undefined) {
      return true;
    }
    const current = Date.now();
    setNow(current);
    return mwa.expiresAt > current;
  };

  const options = [
    { fileName: null, label: 'Sample context' },
    ...profiles.map(profile => ({
      fileName: profile.fileName,
      label: profile.profileId,
    })),
  ];

  return (
    <MwaHome mwas={mwas} canOpen={canOpen}>
      <View style={styles.picker} accessibilityRole="radiogroup">
        <Text style={styles.heading}>Profile</Text>
        {options.map(option => {
          const checked = option.fileName === selectedFile;
          return (
            <Pressable
              key={option.fileName ?? 'sample'}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              style={[styles.option, checked && styles.checked]}
              onPress={() => select(option.fileName)}
            >
              <Text style={styles.text}>{`${checked ? '●' : '○'} ${
                option.label
              }`}</Text>
            </Pressable>
          );
        })}
        {selected && (
          <Text style={styles.status}>{profileStatus(selected, now)}</Text>
        )}
        {invalid.map(file => (
          <Text key={file.fileName} style={styles.error}>
            {`${file.fileName} is not used: ${file.reason}`}
          </Text>
        ))}
        {profiles.length === 0 && invalid.length === 0 && (
          <Text style={styles.status}>
            No RMWA profile. To add one, see "RMWA mode" in the README.
          </Text>
        )}
      </View>
    </MwaHome>
  );
}

const styles = StyleSheet.create({
  picker: {
    alignSelf: 'stretch',
    marginTop: 24,
    marginHorizontal: 24,
    gap: 8,
  },
  heading: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
  },
  option: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#cccccc',
    borderRadius: 8,
  },
  checked: {
    borderColor: '#007aff',
    backgroundColor: '#e6f0ff',
  },
  text: {
    color: '#000000',
  },
  status: {
    color: '#333333',
  },
  error: {
    color: '#c00000',
  },
});
