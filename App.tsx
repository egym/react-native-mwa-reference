import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BmaLogin } from './src/bmaLogin/BmaLogin';
import { loadBmaLoginConfig } from './src/bmaLogin/config';
import { loadRmwaProfiles } from './src/rmwa/profiles';
import { RmwaHome } from './src/rmwa/RmwaHome';

// Read at start, so a broken bma-login.json stops the app before the first render.
const bmaLoginConfig = loadBmaLoginConfig();
const rmwaProfiles = loadRmwaProfiles();

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {bmaLoginConfig ? (
        <BmaLogin config={bmaLoginConfig} />
      ) : (
        <RmwaHome rmwaProfiles={rmwaProfiles} />
      )}
    </SafeAreaProvider>
  );
}

export default App;
