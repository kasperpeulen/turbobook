import { StrictMode, version } from 'react';
import { createRoot } from 'react-dom/client';

import { Page } from '../../../host/src/stories/Page';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
    <p style={{ font: '14px system-ui', padding: 20 }}>
      This is the user's app, on React <span data-testid="host-react">{version}</span>. Turbobook
      lives at <a href="/__turbobook/">/__turbobook/</a>.
    </p>
  </StrictMode>,
);
