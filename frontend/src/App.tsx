import { ConnectivityBanner } from './components/ui/ConnectivityBanner';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { AppRouter } from './routes/AppRouter';

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ConnectivityBanner />
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
