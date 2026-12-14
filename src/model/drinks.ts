import type { DrinkEntry, VolumeUnit } from './types';

export const ETHANOL_DENSITY_G_PER_ML = 0.789;
export const ML_PER_OZ = 29.5735;

export interface DrinkPreset {
  id: string;
  label: string;
  volumeMl: number;
  abvPct: number;
}

export const DRINK_PRESETS: DrinkPreset[] = [
  { id: 'beer', label: 'Beer', volumeMl: 355, abvPct: 5 },
  { id: 'light-beer', label: 'Light beer', volumeMl: 355, abvPct: 4.2 },
  { id: 'ipa', label: 'IPA / craft', volumeMl: 355, abvPct: 7 },
  { id: 'pint', label: 'Pint', volumeMl: 473, abvPct: 5 },
  { id: 'seltzer', label: 'Hard seltzer', volumeMl: 355, abvPct: 5 },
  { id: 'wine', label: 'Wine', volumeMl: 148, abvPct: 12 },
  { id: 'spirit', label: 'Shot / mixed drink', volumeMl: 44, abvPct: 40 },
];

export const STANDARD_DRINK_OPTIONS = [
  { grams: 14, label: 'US (14 g)' },
  { grams: 10, label: 'Australia (10 g)' },
  { grams: 8, label: 'UK unit (8 g)' },
];

export function ethanolGrams(volumeMl: number, abvPct: number): number {
  return volumeMl * (abvPct / 100) * ETHANOL_DENSITY_G_PER_ML;
}

export function entryStandardDrinks(entry: DrinkEntry, gramsPerStandard: number): number {
  return (ethanolGrams(entry.volumeMl, entry.abvPct) * entry.count) / gramsPerStandard;
}

/** Total standard drinks, rounded to one decimal. */
export function totalStandardDrinks(drinks: DrinkEntry[], gramsPerStandard: number): number {
  const total = drinks.reduce((sum, d) => sum + entryStandardDrinks(d, gramsPerStandard), 0);
  return Math.round(total * 10) / 10;
}

export function toMl(value: number, unit: VolumeUnit): number {
  return unit === 'oz' ? value * ML_PER_OZ : value;
}

export function fromMl(ml: number, unit: VolumeUnit): number {
  return unit === 'oz' ? ml / ML_PER_OZ : ml;
}

export function formatVolume(ml: number, unit: VolumeUnit): string {
  const v = fromMl(ml, unit);
  return unit === 'oz' ? `${Math.round(v * 10) / 10} oz` : `${Math.round(v)} ml`;
}

export function describeDrink(d: { volumeMl: number; abvPct: number }, unit: VolumeUnit): string {
  return `${formatVolume(d.volumeMl, unit)}, ${d.abvPct}%`;
}

let counter = 0;
export function newId(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function entryFromPreset(preset: DrinkPreset, count = 1): DrinkEntry {
  return {
    id: newId('drink'),
    presetId: preset.id,
    label: preset.label,
    volumeMl: preset.volumeMl,
    abvPct: preset.abvPct,
    count,
  };
}
