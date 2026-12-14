import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from '../data/repo';
import { DEFAULT_SETTINGS, type Settings } from '../model/types';

export function useSettings(): Settings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS);
}
