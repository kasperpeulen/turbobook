import { createContext, useContext } from 'react';

export type Panel = { id: string; path: string; title: string };
export type ManagerContextValue = { panels: Panel[]; basename: string };

export const ManagerContext = createContext<ManagerContextValue>({ panels: [], basename: '' });
export const useManager = () => useContext(ManagerContext);
