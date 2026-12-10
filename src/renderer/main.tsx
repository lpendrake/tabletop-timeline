import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
// Bundled app font (Inter, variable weight); its licence ships at src/assets/fonts/inter-license.txt.
import '@fontsource-variable/inter';
import { ThemeProvider } from './theme';
import App from './app.tsx';
import { ConfirmDialogProvider } from './shared/confirm-dialog/confirm-provider';
import { startLanguage } from './i18n/language-data';

ThemeProvider.init();

void startLanguage().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ConfirmDialogProvider>
        <App />
      </ConfirmDialogProvider>
    </StrictMode>,
  );
});
