import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The project's own Vite config: what an app has before Storybook is added to it.
export default defineConfig({ plugins: [react()] });
