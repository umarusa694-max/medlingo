import { en } from './en';
import { te } from './te';
import { hi } from './hi';
import { ta } from './ta';
import { kn } from './kn';
import { ml } from './ml';
import { mr } from './mr';
import { bn } from './bn';
import { gu } from './gu';
import { ur } from './ur';

export const translations = {
  en,
  te,
  hi,
  ta,
  kn,
  ml,
  mr,
  bn,
  gu,
  ur,
};

export type UILanguage = 'en' | 'te' | 'hi' | 'ta' | 'kn' | 'ml' | 'mr' | 'bn' | 'gu' | 'ur';
export type TranslationKeys = keyof typeof en;
